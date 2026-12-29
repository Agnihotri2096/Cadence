// SPDX-License-Identifier: GPL-3.0-or-later
// Standalone GJS worker. Its parent owns stdin and closing that pipe ends the worker.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import {children,now,session} from './io.js';
import {lookup,parse} from './lyrics.js';
import {prepare} from './art.js';
import {Players,Pulse} from './media.js';

const demoRows=parse(`[00:00.00]In the quiet hours
[00:04.00]We chase the light
[00:08.00]Tell me a secret
[00:12.00]Turn up the sky
[00:16.00]Let the colour spill
[00:20.00]Play it again
[00:24.00]Again and again
[00:28.00]Turn up the sky`);
export function run(finish) {
    const opt={player:'Auto',provider:'Auto',sleepIdle:true,...JSON.parse(ARGV[0]||'{}')};

    const send=payload=>print(JSON.stringify(payload));
    const input=new Gio.DataInputStream({base_stream:new GioUnix.InputStream({fd:0,close_fd:false})});
    const pulse=new Pulse(send);
    const players=opt.demo?null:new Players(()=>schedule(0));
    const started=now();
    let state=null,active=true,closed=false,pollTimer=0,busy=false,wake=false,demoTimer=0;
    let lyricsJob=null,artJob=null,retry=Infinity,artRetry=Infinity,failures=0;

    async function find(force=false) {
        lyricsJob?.cancel();
        const job=lyricsJob=new Gio.Cancellable();
        retry=Infinity;
        if(opt.instrumental) {send({rows:[],source:'Instrumental'});return;}
        if(opt.demo) {send({rows:demoRows,source:'Demo'});return;}
        let result;
        try {result=await lookup(state,opt.provider,force,job);}
        catch (_) {result={rows:[],source:'Lookup unavailable'};}
        if(job.is_cancelled()) return;
        if(!result.rows.length) {
            retry=now()+(result.source==='Lookup unavailable'?Math.min(150,12*2**Math.min(failures++,4)):300);
        } else failures=0;
        send(result);
    }
    async function artwork() {
        artJob?.cancel();
        const job=artJob=new Gio.Cancellable();
        artRetry=Infinity;
        try {
            const art=await prepare(state.art,opt.background,opt.invert,job,opt.demo);
            if(job.is_cancelled()) return;
            if(art.retry) artRetry=now()+60;
            send({art});
        } catch (_) {if(!job.is_cancelled()) artRetry=now()+60;}
    }
    function schedule(ms) {
        if(closed) return;
        if(busy) {wake=true;return;}
        if(pollTimer) GLib.Source.remove(pollTimer);
        pollTimer=GLib.timeout_add(GLib.PRIORITY_DEFAULT,ms,()=>{
            pollTimer=0;
            poll();
            return GLib.SOURCE_REMOVE;
        });
    }
    function sound() {
        pulse.tick(!opt.demo && active && state?.playing && opt.audio);
        if(opt.demo && active && !demoTimer) {
            demoTimer=GLib.timeout_add(GLib.PRIORITY_DEFAULT,25,()=>{
                const time=(now()-started)%32;
                const intensity=[.09,.36,.65,.98,.22,.52,.76,1][Math.floor(time/4)];
                const beat=Math.exp(-(time%.5)*8);
                const bins=Array.from({length:40},(_,i)=>.08+.84*(.55+.45*Math.sin(time*4+i*.4))*
                    (.5+.5*Math.cos(i*1.7+time*3))+.08*beat);
                send({bins,bass:.85*beat,kick:beat,intensity,period:.5,beatAt:now()-time%.5,
                    mids:.5+.4*Math.sin(time*4),treble:Math.exp(-(time%.25)*14),
                    vocal:.7,style:['Acoustic','Pop','Rock','EDM'][Math.floor(time/8)]});
                return GLib.SOURCE_CONTINUE;
            });
        }
        if(!active && demoTimer) {GLib.Source.remove(demoTimer);demoTimer=0;}
    }
    async function poll() {
        busy=true;
        try {
            let t=opt.demo?{key:'demo',player:'Verseglide',title:'Afterglow',artist:'Verseglide • Motion study',
                duration:32,pos:(now()-started)%32,stamp:now(),playing:true,rate:1,art:''}:await players.current(opt.player);
            if(closed) return;
            if(!t || (opt.sleepIdle && !t.playing))
                t={key:'',player:'',title:'',artist:'',duration:0,pos:0,stamp:now(),playing:false,rate:1,art:''};
            const old=state;
            state=t;
            if(old?.key!==t.key || old?.player!==t.player) {
                lyricsJob?.cancel();artJob?.cancel();
                lyricsJob=artJob=null;
                failures=0;
                retry=artRetry=Infinity;
                pulse.reset();
                send({track:t});
                if(t.playing) find();
                if(t.playing || !opt.sleepIdle) artwork();
            } else {
                const expected=old.pos+(t.stamp-old.stamp)*old.rate;
                if(t.playing!==old.playing || t.rate!==old.rate || Math.abs(t.pos-expected)>.85)
                    pulse.reset();
                if(old.art!==t.art || now()>=artRetry) artwork();
                if(t.playing && (!lyricsJob || now()>=retry)) find();
                const {stamp,pos,playing,rate,player,duration,genre}=t;
                if(t.key) send({clock:{stamp,pos,playing,rate,player,duration,genre}});
            }
            sound();
        } catch (error) {
            console.warn('Verseglide player poll failed',error.message);
        } finally {
            busy=false;
            schedule(wake?0:opt.sleepIdle && state && !state.playing?15000:active?550:2000);
            wake=false;
        }
    }
    function shutdown() {
        closed=true;
        lyricsJob?.cancel();artJob?.cancel();
        if(pollTimer) GLib.Source.remove(pollTimer);
        if(demoTimer) GLib.Source.remove(demoTimer);
        players?.destroy();
        pulse.stop();
        for(const child of children) child.force_exit();
        session.abort();
        finish();
    }
    function listen() {
        input.read_line_async(GLib.PRIORITY_DEFAULT,null,(stream,r)=>{
            let cmd;
            try {[cmd]=stream.read_line_finish_utf8(r);} catch (_) {shutdown();return;}
            if(cmd===null) {shutdown();return;}
            if(cmd==='reload' && state?.key) find(true);
            if(cmd==='show' || cmd==='hide') {
                active=cmd==='show';
                sound();
                schedule(0);
            }
            listen();
        });
    }
    listen();
    schedule(0);

}
