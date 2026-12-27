// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {command,digest,now,read,spawn} from './io.js';

const prefix='org.mpris.MediaPlayer2.';
const player=prefix+'Player';
const path='/org/mpris/MediaPlayer2';
const dbus='org.freedesktop.DBus';
const props=dbus+'.Properties';
const busPath='/org/freedesktop/DBus';

export function trackOf(name,data,mode) {
    const meta=data.Metadata||{};
    let title=String(meta['xesam:title']||'').trim().slice(0,240);
    let artist=(meta['xesam:artist']||[]).join(', ').trim().slice(0,200);
    let host='';
    try {host=GLib.Uri.parse(meta['xesam:url'],GLib.UriFlags.PARSE_RELAXED).get_host()?.toLowerCase().replace(/\.+$/,'')||'';} catch (_) {}
    const lyra=/^lyra/i.test(name);
    const yt=host==='music.youtube.com'||/^(pear|youtube[_-]?music|ytmusic)/i.test(name);
    if(host!=='music.youtube.com' && /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(host)) return null;
    if(!title || (mode==='Lyra' && !lyra) || (mode==='YouTube Music' && !yt)) return null;
    if(mode==='Auto' && !lyra && !yt && !/^(spotify|rhythmbox|lollypop|amberol|cider|strawberry)/i.test(name)) return null;
    if(yt) {
        artist=artist.replace(/ - Topic$/i,'');
        const split=title.indexOf(' - ');
        if(split>0 && (!artist || title.slice(0,split).toLowerCase()===artist.toLowerCase())) {
            artist=title.slice(0,split);
            title=title.slice(split+3);
        }
    }
    const duration=Math.max(0,Number(meta['mpris:length']||0)/1e6);
    // Preserve pre-migration timing offset keys, including ties-to-even rounding.
    const rounded=duration%2===.5?Math.floor(duration):Math.round(duration);
    const key=digest([artist,title,rounded].join('\n'));
    return {key,title,artist,duration,art:String(meta['mpris:artUrl']||'').slice(0,4096),
        lyra_id:lyra?(meta['mpris:trackid']||'').split('/').at(-1):'',
        player:lyra?'Lyra':yt?'YouTube Music':name.split('.')[0],
        pos:(data.Position||0)/1e6,rate:data.Rate??1,stamp:now(),playing:data.PlaybackStatus==='Playing'};
}
function call(bus,name,object,iface,method,args,timeout) {
    return new Promise((resolve,reject)=>{
        bus.call(name,object,iface,method,args,null,Gio.DBusCallFlags.NO_AUTO_START,timeout,null,(b,result)=>{
            try {resolve(b.call_finish(result).recursiveUnpack()[0]);} catch(e) {reject(e);}
        });
    });
}
export class Players {
    constructor(wake) {
        this.bus=Gio.DBus.session;
        this.prev=new Map();
        this.ids=[
            this.bus.signal_subscribe(null,props,'PropertiesChanged',path,player,0,(_b,_s,_p,_i,_n,args)=>{
                const [,changed,invalid]=args.deepUnpack();
                if(['PlaybackStatus','Metadata','Rate'].some(k=>k in changed || invalid.includes(k))) wake();
            }),
            this.bus.signal_subscribe(null,player,'Seeked',path,null,0,wake),
            this.bus.signal_subscribe(dbus,dbus,'NameOwnerChanged',busPath,null,0,(_b,_s,_p,_i,_n,args)=>{
                if(args.deepUnpack()[0].startsWith(prefix)) wake();
            }),
        ];
    }
    destroy() {
        for(const id of this.ids) this.bus.signal_unsubscribe(id);
    }
    async current(mode) {
        const names=await call(this.bus,dbus,busPath,dbus,'ListNames',null,800);
        const seen=new Map();
        await Promise.all(names.filter(n=>n.startsWith(prefix) && !n.endsWith('playerctld')).map(async name=>{
            try {
                const data=await call(this.bus,name,path,props,'GetAll',new GLib.Variant('(s)',[player]),450);
                if(data.PlaybackStatus==='Stopped') return;
                const t=trackOf(name.slice(prefix.length),data,mode);
                if(!t) return;
                const old=this.prev.get(name);
                t.recent=t.playing && (!old?.playing || old.key!==t.key)?Math.floor(t.stamp*2):old?.recent||0;
                if(!('Position' in data) && old?.key===t.key)
                    t.pos=old.pos+(old.playing?(t.stamp-old.stamp)*old.rate:0);
                seen.set(name,t);
            } catch (_) {}
        }));
        this.prev=seen;
        return [...seen.values()].sort((a,b)=>b.playing-a.playing || b.recent-a.recent ||
            (b.player==='Lyra')-(a.player==='Lyra'))[0];
    }
}

// Hann-windowed DFT for just the seven original low-frequency bins.
export function lowBand(bytes) {
    const data=new DataView(bytes.buffer,bytes.byteOffset+bytes.length-768,768);
    const signal=new Float64Array(384);
    for(let j=0;j<384;j++)
        signal[j]=data.getInt16(2*j,true)/32768*(.5-.5*Math.cos(2*Math.PI*j/383));
    let energy=0;
    for(let bin=2;bin<=8;bin++) {
        const step=bin*2*Math.PI/384;
        let x=0,y=0;
        for(let j=0;j<384;j++) {
            x+=signal[j]*Math.cos(step*j);
            y+=signal[j]*Math.sin(step*j);
        }
        energy+=x*x+y*y;
    }
    return Math.sqrt(energy)/96;
}
export class Pulse {
    constructor(send) {
        this.send=send;
        this.avg=.015;
        this.check=0;
    }
    stop() {
        this.enabled=false;
        this.proc?.force_exit();
        this.proc=null;
        this.check=0;
    }
    async tick(enabled) {
        if(!enabled) {this.stop();return;}
        this.enabled=true;
        if(this.proc && now()-this.last>3) {this.stop();this.enabled=true;}
        if(this.pending || now()<this.check) return;
        this.pending=true;
        this.check=now()+2;
        try {
            const sink=await command(['pactl','get-default-sink'],650);
            if(!this.enabled || !sink) return;
            if(this.proc && sink!==this.sink) {this.stop();this.enabled=true;}
            if(!this.proc) {
                this.sink=sink;
                this.proc=spawn(['parec','--device='+sink+'.monitor','--raw','--channels=1','--rate=8000',
                    '--format=s16le','--latency-msec=45','--client-name=Verseglide']);
                this.last=now();
                this.listen(this.proc);
            }
            this.check=now()+5;
        } catch (_) {
            // A missing audio server or optional utility should not interrupt lyrics.
        } finally {this.pending=false;}
    }
    async listen(child) {
        try {
            const stream=child.get_stdout_pipe();
            let rest=new Uint8Array();
            while(child===this.proc) {
                const chunk=await read(stream,8192);
                if(!chunk?.length || child!==this.proc) break;
                this.last=now();
                const data=new Uint8Array(rest.length+chunk.length);
                data.set(rest);data.set(chunk,rest.length);
                if(data.length<768) {rest=data;continue;}
                const end=data.length-data.length%2;
                const low=lowBand(data.subarray(0,end));
                rest=data.slice(end);
                this.avg=.94*this.avg+.06*low;
                this.send({bass:Math.min(1,low/(.012+1.95*this.avg)),
                    kick:Math.min(1,Math.max(0,(low-this.avg*1.22)/(.016+this.avg)))});
            }
        } catch (_) {
            // Retry when the default sink is replaced.
        } finally {
            if(child===this.proc) this.stop();
        }
    }
}
