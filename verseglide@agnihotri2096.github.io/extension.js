// SPDX-License-Identifier: GPL-3.0-or-later
import {modes} from './modes.js';
import {genres,genreOf} from './sync.js';
import {launch} from './player.js';
import {compositions,entrances} from './composition.js';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Stage,layouts,moves} from './stage.js';

const now=()=>GLib.get_monotonic_time()/1e6;
const defaults={live:true,mode:'Original',genre:'Auto',beats:true,bands:true,voice:true,predict:true,emotional:true,preset:'Balanced',poster:'Auto',arrival:'Mixed',provider:'Auto',
    chorusGlow:true,carry:false,clock24:true,clockFallback:false,kinetic:true,player:'Auto',camera:'Auto',background:'Album drift',layout:'Mixed',move:'Mixed',
    accents:true,sleepIdle:true,showSong:true,showPlayback:true,audio:true,clock:true,raise:false,invert:false,primary:false,offsets:{},fps:30};
const file=(app='verseglide')=>Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_config_dir(),app,'settings.json']));

export default class Verseglide extends Extension {
    enable() {
        this._enabled=true;
        this._views=[];
        const pending=this._pending=new Gio.Cancellable();
        const load=legacy=>file(legacy?'cadence':'verseglide').load_contents_async(pending,(target,result)=>{
            let saved={};
            try {
                const [,bytes]=target.load_contents_finish(result);
                const data=JSON.parse(new TextDecoder().decode(bytes));
                if(data && typeof data==='object' && !Array.isArray(data)) saved=data;
            } catch (error) {
                if (pending.is_cancelled()) return;
                const missing=error.matches?.(Gio.IOErrorEnum,Gio.IOErrorEnum.NOT_FOUND);
                if (missing && !legacy) {
                    load(true);
                    return;
                }
                if (!missing)
                    console.warn('Verseglide could not load settings',error.message);
            }
            if (pending.is_cancelled() || this._pending!==pending) return;
            this._pending=null;
            this._initialize(saved);
            if (legacy && Object.keys(saved).length) this._save();
        });
        load(false);
    }
    _initialize(saved) {
        if(!modes.includes(saved.mode)) saved.mode='Original';
        delete saved.film;
        delete saved.albumInk;
        if (!('sleepIdle' in saved) && saved.player==='Any MPRIS') saved.player='Auto';
        this.settings={...defaults,offsets:{},...saved,demo:false};
        this._track=null; this._rows=[]; this._art=null;
        this._bass=this._kick=this._soundTime=0;
        this._source='Waiting for music';
        this._visibility=0;
        this._panel();
        this._setLive();
    }
    _setLive() {
        this._source=this.settings.live?'Waiting for music':'Wallpaper off';
        this._statusText();
        if(!this.settings.live) {
            this._suspend();
            this._statusText();
            return;
        }
        this._rebuild();
        this._monitors=Main.layoutManager.connect('monitors-changed',()=>this._rebuild());
        this._start();
    }
    _save() {
        const target=file();
        this._queuedSettings=JSON.stringify({...this.settings,demo:false},null,2);
        if(this._saving) return;
        this._saving=true;
        // Serialize rapid menu changes so an older write cannot win.
        const write=()=>{
            const bytes=new GLib.Bytes(new TextEncoder().encode(this._queuedSettings));
            this._queuedSettings=null;
            target.replace_contents_bytes_async(bytes,null,false,Gio.FileCreateFlags.PRIVATE,null,(f,result)=>{
                try {f.replace_contents_finish(result);}
                catch(e) {console.warn('Verseglide could not save settings',e.message);}
                if(this._queuedSettings) write();
                else this._saving=false;
            });
        };
        target.get_parent().make_directory_async(GLib.PRIORITY_DEFAULT,null,(dir,result)=>{
            try {dir.make_directory_finish(result);}
            catch(e) {
                if(!e.matches(Gio.IOErrorEnum,Gio.IOErrorEnum.EXISTS)) {
                    this._saving=false;
                    console.warn('Verseglide could not create its settings directory',e.message);
                    return;
                }
            }
            write();
        });
    }
    _panel() {
        this._button=new PanelMenu.Button(0,'Verseglide');
        this._button.add_child(new St.Icon({gicon:Gio.icon_new_for_string(this.path+'/verseglide-symbolic.svg'),style_class:'system-status-icon'}));
        Main.panel.addToStatusArea(this.uuid,this._button);
        const menu=this._button.menu;
        const live=new PopupMenu.PopupSwitchMenuItem('Live wallpaper',this.settings.live);
        menu.addMenuItem(live);
        live.connect('toggled',(_item,on)=>{
            this.settings.live=on;
            this._save();
            this._setLive();
        });
        this._status=new PopupMenu.PopupMenuItem('Verseglide',{reactive:false});
        menu.addMenuItem(this._status);
        this._detail=new PopupMenu.PopupMenuItem('Waiting for music',{reactive:false});
        menu.addMenuItem(this._detail);
        const timing=new PopupMenu.PopupSubMenuMenuItem('Lyric timing');
        this._timing=timing;
        menu.addMenuItem(timing);
        for (const [text,step] of [['Earlier  ·  0.2 s',200],['Later  ·  0.2 s',-200],['Reset for this song',0]]) {
            timing.menu.addAction(text,()=>{
                const k=this._track?.key;
                if (!k) return;
                const o=this.settings.offsets;
                o[k]=step?Math.max(-30000,Math.min(30000,(o[k]??0)+step)):0;
                this._save(); this._statusText();
            });
        }
        timing.menu.addAction('Reload lyrics',()=>this._command('reload'));
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const choice=(key,label,options,container=menu)=>{
            const sub=new PopupMenu.PopupSubMenuMenuItem(label+'   ·   '+this.settings[key]);
            container.addMenuItem(sub);
            if (['layout','move','background'].includes(key)) {
                traditional.push(sub);
                sub.visible=!this.settings.kinetic;
            }
            if (['preset','poster','arrival'].includes(key)) {
                posters.push(sub);
                sub.visible=this.settings.kinetic;
            }
            const buttons=[];
            for (const value of options) {
                const b=sub.menu.addAction(String(value),()=>{
                    const old=this.settings[key];
                    this.settings[key]=value;
                    if(key==='mode') refreshControls();
                    sub.label.text=label+'   ·   '+value;
                    buttons.forEach(([item,v])=>item.setOrnament(v===value?PopupMenu.Ornament.CHECK:PopupMenu.Ornament.NONE));
                    this._changed(key,old);
                });
                if (value===this.settings[key]) b.setOrnament(PopupMenu.Ornament.CHECK);
                buttons.push([b,value]);
            }
        };
        const kinetic=new PopupMenu.PopupSwitchMenuItem('Kinetic type',this.settings.kinetic);
        menu.addMenuItem(kinetic);
        const emotional=new PopupMenu.PopupSwitchMenuItem('Emotional typography',this.settings.emotional);
        menu.addMenuItem(emotional);
        emotional.connect('toggled',(_item,on)=>{
            this.settings.emotional=on;
            this._changed('emotional');
        });
        const traditional=[],posters=[];
        const refreshControls=()=>{
            const standard=this.settings.mode==='Original';
            kinetic.visible=standard;
            emotional.visible=standard;
            for(const item of posters) item.visible=standard && this.settings.kinetic;
            for(const item of traditional) item.visible=standard && !this.settings.kinetic;
            this._timing.visible=this.settings.mode!=='Instrumental' && Boolean(this._track?.key);
        };
        choice('mode','Visual mode',modes);
        kinetic.connect('toggled',(_item,enabled)=>{
            this.settings.kinetic=enabled;
            refreshControls();
            this._changed('kinetic');
        });
        choice('player','Player',['Auto','Lyra','YouTube Music','Any MPRIS']);
        const sync=new PopupMenu.PopupSubMenuMenuItem('Music sync');
        menu.addMenuItem(sync);
        this._sync=sync;
        choice('genre','Genre style',genres,sync.menu);
        for(const [key,label] of [['bands','Frequency effects'],['beats','Beat and tempo sync'],
            ['voice','Vocal focus'],['predict','Anticipate transitions']]) {
            const item=new PopupMenu.PopupSwitchMenuItem(label,this.settings[key]);
            sync.menu.addMenuItem(item);
            item.connect('toggled',(_item,on)=>{
                this.settings[key]=on;
                this._save();
                this._syncLabel();
            });
        }
        choice('camera','Camera',['Auto','Follow','Stream','Subtle','Off']);
        choice('preset','Motion',['Minimal','Calm','Balanced','Hype','Chaos']);
        choice('poster','Composition',['Auto',...compositions]);
        choice('arrival','Word entrance',['Mixed',...entrances]);
        choice('provider','Lyrics',['Auto','LRCLIB','NetEase','Local only']);
        choice('layout','Layout',layouts);
        choice('move','Transition',moves);
        choice('background','Background',['Album drift','Blurred art','Flow','Gradient','Solid']);
        refreshControls();
        choice('fps','Frame limit',[20,30,45,60]);
        const more=new PopupMenu.PopupSubMenuMenuItem('Display');
        menu.addMenuItem(more);
        for (const [key,label] of [['accents','Word accents'],['showSong','Show song info'],['showPlayback','Show playback progress'],
            ['chorusGlow','Kinetic chorus glow'],['carry','Keep previous kinetic line'],
            ['clock24','24-hour clock'],['clockFallback','Clock without synced lyrics'],
            ['primary','Primary display only'],['raise','Raise song info'],['invert','Invert palette'],
            ['sleepIdle','Sleep when idle'],['clock','Idle clock'],['audio','React to output audio'],['demo','Demo lyrics']]) {
            const b=new PopupMenu.PopupSwitchMenuItem(label,this.settings[key]);
            b.connect('toggled',(_obj,value)=>{
                this.settings[key]=value;
                this._changed(key);
            });
            (['demo'].includes(key)?menu:more.menu).addMenuItem(b);
        }
    }
    _syncLabel() {
        const t=this._track;
        const active=t?.playing && this.settings.audio && now()-this._soundTime<.5;
        const a=active?this._features:null;
        const genre=this.settings.genre==='Auto'?(genreOf(t?.genre)||a?.style):this.settings.genre;
        const parts=['Music sync'];
        if(t?.playing && genre && genre!=='Neutral') parts.push(genre);
        if(a?.period && this.settings.beats) parts.push(Math.round(60/a.period)+' BPM');
        this._sync.label.text=parts.join(' · ');
    }
    _statusText() {
        this._syncLabel();
        const t=this._track;
        this._status.label.text=t?.key?(t.player+'   ·   '+t.title.slice(0,28)):'Verseglide';
        this._detail.label.text=t?.key && !t.playing?'Paused':this._source;
        const offset=this.settings.offsets[t?.key]??0;
        this._timing.label.text='Lyric timing   ·   '+(offset?Math.abs(offset/1000)+' s '+(offset>0?'earlier':'later'):'On time');
        this._timing.visible=this.settings.mode!=='Instrumental' && !!t?.key;
    }
    _changed(key,old) {
        this._save();
        this._syncLabel();
        if (!this.settings.live) return;
        const lyricsChanged=key==='mode' && old!==this.settings.mode;
        if (lyricsChanged || ['provider','demo','player','background','audio','invert','sleepIdle'].includes(key)) this._start();
        this._rebuild();
        this._checkVisibility();
    }
    _rebuild() {
        this._views.forEach(s=>s.destroy());
        const lm=Main.layoutManager;
        this._views=lm.monitors.filter(m=>!this.settings.primary||m.index===lm.primaryIndex).map(m=>{
            const v=new Stage(lm._backgroundGroup,m,this.settings);
            v.monitor=m.index;
            v.load(this._track,this._art);
            return v;
        });
        this._checkVisibility();
        this._draw();
    }
    _command(message) {
        if (!this._process) return;
        try {this._process.get_stdin_pipe().write_all(new TextEncoder().encode(message+'\n'),null);}
        catch (_) {}
    }
    _stop() {
        if (this._restart) { GLib.Source.remove(this._restart); this._restart=0; }
        const p=this._process;
        this._process=null;
        if (p) {
            try { p.get_stdin_pipe().close(null); } catch (_) {}
        }
    }
    _start() {
        this._stop();
        const proc=launch(this.settings);
        this._process=proc;
        if (this._covered) this._command('hide');
        const input=new Gio.DataInputStream({base_stream:proc.get_stdout_pipe()});
        const read=()=>input.read_line_async(GLib.PRIORITY_DEFAULT,null,(obj,res)=>{
            if (proc!==this._process) return;
            let str;
            try {
                [str]=obj.read_line_finish_utf8(res);
                if (str!==null) this._receive(JSON.parse(str));
            } catch (e) { console.error('Verseglide worker',e); }
            if (str!=null) read();
            else {
                this._track=null; this._checkVisibility();
                this._source='Reconnecting…'; this._statusText();
                this._restart=GLib.timeout_add(GLib.PRIORITY_DEFAULT,4000,()=>{
                    this._restart=0;
                    if (this._enabled) this._start();
                    return GLib.SOURCE_REMOVE;
                });
            }
        });
        read();
    }
    _receive(msg) {
        if (msg.track) {
            const same=this._track?.key===msg.track.key;
            this._features=null;
            this._intensity=null;
            this._soundTime=this._bass=this._kick=0;
            this._track=msg.track;
            this._track.seed=Math.random();
            this._source=this._track.key?(this._track.playing?'Finding lyrics…':'Paused'):'Waiting for music';
            this._rows=[];
            if (!same) this._art=null;
            this._views.forEach(s=>s.load(this._track,this._art));
            this._checkVisibility();
        } else if (msg.clock) {
            const t=this._track;
            const changed=t.playing!==msg.clock.playing;
            const expected=t.pos+(msg.clock.stamp-t.stamp)*t.rate;
            if (!changed && t.playing && Math.abs(msg.clock.pos-expected)<.16)
                msg.clock.pos=expected*.82+msg.clock.pos*.18;
            if(changed || Math.abs(msg.clock.pos-expected)>.85 || t.rate!==msg.clock.rate) {
                this._features=null;
                this._soundTime=0;
            }
            Object.assign(t,msg.clock);
            this._syncLabel();
            if (!changed) return;
            if (t.playing && this._source==='Paused') this._source='Finding lyrics…';
            this._checkVisibility();
        } else if (msg.rows) {
            this._rows=msg.rows;
            this._source=msg.source+(msg.rows.length?'   ·   '+(msg.rows.some(r=>r[2].length)?'Word sync':'Line sync'):'');
            this._views.forEach(s=>s.last=null);
        } else if (msg.art) {
            this._art=msg.art;
            this._views.forEach(s=>s.load(this._track,msg.art));
        } else if ('bass' in msg) {
            this._features=msg;
            this._intensity=msg.intensity??null;
            this._bass=msg.bass;
            this._kick=msg.kick;
            this._soundTime=now();
            return;
        }
        this._statusText();
        this._draw();
    }
    _checkVisibility() {
        const sleep=this.settings.sleepIdle && !this._track?.playing;
        for (const v of this._views) v.root.visible=!sleep;
        if (sleep) {
            if (this._visibility) GLib.Source.remove(this._visibility);
            if (this._timer) GLib.Source.remove(this._timer);
            this._timer=this._visibility=this._ms=0;
            return;
        }
        if (!this._visibility) this._visibility=GLib.timeout_add(GLib.PRIORITY_DEFAULT,800,()=>{
            this._checkVisibility();
            return GLib.SOURCE_CONTINUE;
        });
        const ws=global.workspace_manager.get_active_workspace();
        const windows=ws?.list_windows()??[];
        for (const view of this._views)
            view.covered=windows.some(w=>w.get_monitor()===view.monitor && w.showing_on_its_workspace() &&
                (w.is_fullscreen()||w.is_maximized()));
        const covered=this._views.every(v=>v.covered)||Main.overview.visible;
        if (covered!==this._covered) {
            this._covered=covered;
            this._command(covered?'hide':'show');
        }
        const ms=covered?0:this._track?.playing?Math.round(1000/this.settings.fps):1000;
        if (this._ms===ms) return;
        this._ms=ms;
        if (this._timer) {GLib.Source.remove(this._timer); this._timer=0;}
        if (ms) this._timer=GLib.timeout_add(GLib.PRIORITY_DEFAULT,ms,()=>{
            this._draw();
            return GLib.SOURCE_CONTINUE;
        });
    }
    _draw() {
        const t=this._track;
        if (this.settings.sleepIdle && !t?.playing) return;
        const n=now();
        const pos=t?.playing?t.pos+(n-t.stamp)*t.rate:(t?.pos??0);
        const gain=this.settings.audio?Math.max(0,Math.min(1,1.5-5*(n-this._soundTime))):0;
        this._views.forEach(s=>{
            if (!s.covered) s.frame(pos,this._rows,n,this._bass*gain,this._kick*gain,gain>0?this._intensity:null,gain>0?this._features:null);
        });
    }
    _suspend() {
        this._stop();
        if (this._timer) GLib.Source.remove(this._timer);
        if (this._visibility) GLib.Source.remove(this._visibility);
        this._timer=0;
        this._visibility=0;
        this._ms=null;
        this._covered=null;
        if (this._monitors) Main.layoutManager.disconnect(this._monitors);
        this._monitors=0;
        this._views.forEach(s=>s.destroy());
        this._views=[];
        this._track=null;
        this._art=null;
        this._rows=[];
        this._bass=this._kick=this._soundTime=0;
    }
    disable() {
        this._enabled=false;
        this._pending?.cancel();
        this._pending=null;
        this._suspend();
        this._sync?.destroy();
        this._sync=null;
        this._timing?.destroy();
        this._timing=null;
        this._detail?.destroy();
        this._detail=null;
        this._status?.destroy();
        this._status=null;
        this._button?.destroy();
        this._button=null;
        this._rows=null;
        this.settings=null;
    }
}
