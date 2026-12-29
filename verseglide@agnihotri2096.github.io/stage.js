// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import St from 'gi://St';
import Pango from 'gi://Pango';
import {expression,lyricLevel} from './composition.js';
import {musicCue,landing} from './sync.js';
import {Instrumental} from './modes.js';
import {Kinetic} from './kinetic.js';

export const layouts = ['Mixed','Editorial','Anthem','Float','Cascade','Marquee','Lean','Poem','Poster','Steps','Echo','Headliner','Cutout','Swell','Afterimage'];
export const moves = ['Mixed','Lift','Slide','Spring','Slam','Spin','Fall','Glide','Expand','Flywheel','Fade','Pendulum','Ricochet','Tumble'];
const clamp = v => Math.max(0, Math.min(1, v));
const ease = p => 1 - Math.pow(1-clamp(p), 3);
const color = str => Cogl.Color.from_string(str)[1];
const pad = n => String(Math.floor(n)).padStart(2,'0');
const duration = s => Math.floor(s/60) + ':' + pad(s%60);

function place(parent,child,x,y,w,h) {
    parent.add_child(child);
    child.set_position(Math.round(x),Math.round(y));
    if (w !== undefined) child.set_size(Math.round(w), Math.round(h));
    child.set_pivot_point(.5,.5);
    return child;
}
function group(parent,x,y,w,h) {
    return place(parent,new Clutter.Actor({layout_manager:new Clutter.FixedLayout()}),x,y,w,h);
}
function rect(parent,x,y,w,h,fill,alpha=255) {
    return place(parent,new Clutter.Actor({background_color:color(fill),opacity:alpha}),x,y,w,h);
}
function type(parent,text,font,px,fill,feel=null) {
    const a=place(parent,new Clutter.Text({text,font_name:font+' '+Math.round(px)+'px',
        color:color(fill),single_line_mode:true}),0,0);
    if(feel?.weight) {
        const attrs=new Pango.AttrList();
        attrs.insert(Pango.attr_weight_new(feel.weight));
        attrs.insert(Pango.attr_letter_spacing_new(Math.round(px*feel.tracking*Pango.SCALE)));
        a.set_attributes(attrs);
    }
    const [,,w,h]=a.get_preferred_size();
    a.set_size(w,h);
    return a;
}
function caption(parent,str,x,y,size,fill,face='IBM Plex Sans SemiBold',align=0,limit=Infinity) {
    const a=type(parent,str,face,size,fill);
    a.set_pivot_point(align,.5);
    const scale=Math.min(1,limit/Math.max(a.width,1));
    a.set_scale(scale,scale);
    a.set_position(Math.round(x-align*a.width),Math.round(y-a.height/2));
    return a;
}
function image(parent,uri,x,y,w,h,r=0) {
    return place(parent,new St.Widget({style:'background-image: url("'+uri+'"); background-size: cover; border-radius: '+r+'px;'}),x,y,w,h);
}
function random(key,n) {
    let s=123;
    for (let c of key+':'+n) s=Math.imul(s^c.charCodeAt(0),0x45d9f3b);
    s=Math.imul(s^s>>>16,0x45d9f3b);
    return ((s^s>>>16)>>>0)/4294967296;
}
function wordsFor(row,len) {
    if (row[2].length) return row[2].map(([t,s])=>[t-row[0],s]);
    const words=row[1].trim().split(/\s+/).slice(0,70);
    const weights=words.map(w=>Math.pow(w.length,.55)*(/[,.!?]$/.test(w)?1.32:1));
    const scale=Math.max(.15,Math.min(7,len-.2))/weights.reduce((a,b)=>a+b,0);
    let start=0;
    return words.map((s,i)=>{const t=start; start+=weights[i]*scale; return [t,s];});
}
function motion(style,a,progress,unit,i) {
    const q=1-ease(progress);
    let x=0,y=0,s=1,r=0;
    switch(style) {
    case 'Pendulum': r=32*q*Math.cos(progress*7); x=-100*q; y=36*q;break;
    case 'Ricochet': y=-90*(1-progress)*Math.abs(Math.cos(progress*5));s=1-.22*q;break;
    case 'Tumble': r=(i%2?1:-1)*65*q; x=80*q; y=-65*q; s=1-.45*q;break;
    case 'Lift': y=52*q; break;
    case 'Slide': x=-95*q;break;
    case 'Spring': s=1-.42*q+.125*Math.sin(progress*Math.PI); y=24*q;break;
    case 'Slam': s=1+1.7*q; r=7*q;break;
    case 'Spin': r=(i%2?28:-28)*q; y=60*q;break;
    case 'Fall': y=-85*q;break;
    case 'Glide': x=115*q; y=26*q;break;
    case 'Expand': s=1-.64*q;break;
    case 'Flywheel': x=120*Math.sin(q*2); y=130*q; r=48*q;break;
    }
    a.translation_x=x*unit; a.translation_y=y*unit; a.rotation_angle_z=r;
    a.set_scale(s,s);
    a.opacity=Math.round(255*(.14+.86*ease(progress)));
}

export class Stage {
    constructor(parent,monitor,settings) {
        this.opt=settings;
        this.w=monitor.width; this.h=monitor.height;
        this.u=Math.min(this.w/1440,this.h/865);
        this.root=group(parent,monitor.x,monitor.y,this.w,this.h);
        this.root.clip_to_allocation=true;
        this.white=settings.invert?'#14131e':'#fffaf4';
        this.normal=settings.invert?'#272335':'#efeaf0';
    }
    destroy() { this.root.destroy(); }
    load(track,art) {
        this.root.destroy_all_children();
        this.t=track; this.last=null; this.prev=null; this.line=null;
        this.bars=[]; this.light=null; this.bg=null; this.fill=null;
        const {w,h,u,opt,white}=this;
        const accent=this.accent=art?.accent ?? (opt.invert?'#5b3298':'#ffac89');
        rect(this.root,0,0,w,h,opt.invert?'#f5f1ef':'#100f19');
        this.scene=opt.mode==='Instrumental' && track?.key?new Instrumental(this.root,w,h,opt,art):null;
        if (!this.scene && !opt.kinetic && art && opt.background!=='Solid') {
            const drift=opt.background==='Album drift';
            this.bg=image(this.root,art.bg,drift?-.055*w:0,drift?-.055*h:0,
                w*(drift?1.11:1),h*(drift?1.11:1));
            if (drift || opt.background==='Flow' || opt.audio)
                this.light=image(this.root,art.glow,0,0,w,h);
        }
        this.kinetic=!this.scene && opt.kinetic && track?.key?new Kinetic(this.root,w,h,opt,art?.themes,track.key):null;
        this.canvas=group(this.root,0,0,w,h);
        this.kineticRow=null;this.clockTime=null;
        if (!track?.key) return;
        const x=.06*w,y=h-(opt.raise?123:74)*u;
        if (opt.showSong) {
            if (art?.cover) image(this.root,art.cover,x,y-29*u,58*u,58*u,Math.round(9*u));
            else {
                rect(this.root,x,y-29*u,58*u,58*u,white,25);
                for(let i=0;i<5;i++) {
                    const bh=[10,24,33,18,9][i]*u;
                    rect(this.root,x+(14+7*i)*u,y-bh/2,3*u,bh,accent);
                }
            }
            caption(this.root,track.title,x+75*u,y-12*u,19*u,white,'IBM Plex Sans Bold',0,.4*w);
            caption(this.root,track.artist||track.player,x+75*u,y+13*u,15*u,this.normal,'IBM Plex Sans Medium',0,.4*w).opacity=185;
        }
        if (!opt.showPlayback) return;
        const end=w-x;
        const width=Math.min(w*.18,235*u);
        if (track.duration>0) {
            rect(this.root,end-width,y+11*u,width,3*u,white,56);
            this.fill=rect(this.root,end-width,y+11*u,width,3*u,accent);
            this.fill.set_pivot_point(0,0);
            this.elapsed=caption(this.root,'0:00',end-width,y-10*u,14*u,white,'Adwaita Mono Medium');
            this.elapsed.set_width(90*u);
            caption(this.root,duration(track.duration),end,y-10*u,14*u,white,'Adwaita Mono Medium',1).opacity=175;
        }
        if (opt.audio && w>h*.82) {
            for (let i=0;i<12;i++) this.bars.push(rect(this.root,end-width-(105-6*i)*u,y-13*u,3*u,26*u,accent));
        }
    }
    makeLine(row,len,index,title,feel,cue) {
        const {w,h,u,opt,white,accent}=this;
        const seed=this.t.key+this.t.seed;
        const section=row[3];
        const pick=arr=>arr[1+Math.floor(random(seed,index+arr[1])*(arr.length-1))];
        let layout=opt.layout==='Mixed'?pick(layouts):opt.layout;
        if (opt.layout==='Mixed' && section==='chorus') layout=['Headliner','Poster','Afterimage','Anthem'][index%4];
        if (opt.layout==='Mixed' && section==='bridge') layout='Poem';
        if (opt.layout==='Mixed' && !title) {
            if (this.t.key==='demo') layout=['Headliner','Cutout','Swell','Afterimage'][index%4];
            else if (/\b(wave|sea|ocean|water|river|float|tide)\b/i.test(row[1])) layout='Swell';
            else if (/\b(echo|again|repeat|remember)\b/i.test(row[1])) layout='Afterimage';
            else if (section==='drop') layout='Cutout';
        }
        if(!title && opt.layout==='Mixed' && cue.style.layout) layout=cue.style.layout;
        if (title) layout='Editorial';
        if (title && row[1].trim().length===0) row=[0,'♪',[],'intro'];
        let move=opt.move==='Mixed'?(section==='drop'?'Slam':pick(moves)):opt.move;
        if(!title && opt.move==='Mixed' && cue.style.move) move=cue.style.move;
        const camera=opt.camera==='Auto'?(section==='chorus'||section==='drop'?'Stream':section==='bridge'?'Subtle':'Follow'):opt.camera;
        const root=group(this.canvas,0,0,w,h);
        const words=wordsFor(row,len);
        const items=[];
        const maxWidth=w*.795;
        const heavy=['Cutout','Afterimage','Poster','Anthem','Lean','Echo'].includes(layout);
        const size=Math.round(u*(heavy?129:109)*(words.length>8?.78:1)*(section==='chorus'?1.09:1));
        const gap=size*.23*feel.gap;
        let lines=[[]],lineWidth=0;
        words.forEach(([when,text],i)=>{
            const final=i===words.length-1;
            const emphasis=final && ['Editorial','Poem','Marquee'].includes(layout);
            const headline=layout==='Headliner';
            const face=headline?(final?'Liberation Serif Bold Italic':'IBM Plex Sans SemiBold'):
                layout==='Cutout' && i%2?'Liberation Serif Bold Italic':emphasis?'Liberation Serif Bold Italic':layout==='Poem'?'Liberation Serif':heavy?'Noto Sans Black':'IBM Plex Sans Bold';
            const a=type(root,(!title && heavy)?text.toUpperCase():text,face,
                size*(headline?(final?2.05:.76):emphasis?1.18:layout==='Cascade'?1-.33*i/words.length:1),final?accent:white,feel);
            const br=(headline && final) || (layout==='Poster' && i===Math.ceil(words.length/2)) ||
                (layout==='Steps' && i%2===0) || (layout==='Editorial' && final && words.length>=3 && words.length<=5);
            if (i && (br || lineWidth+a.width>maxWidth)) {lines.push([]); lineWidth=0;}
            const obj={a,when,x:lineWidth};
            items.push(obj); lines.at(-1).push(obj);
            lineWidth+=a.width+gap;
        });
        const widths=lines.map(l=>l.at(-1).x+l.at(-1).a.width);
        const widest=Math.max(...widths);
        const leading=size*({Poem:1.16,Headliner:1.38,Cutout:1.42,Swell:1.48}[layout]??1.05);
        const factor=Math.min(1,maxWidth/widest,h*.505/(leading*lines.length+(layout==='Headliner'?size*.6:0)));
        const block=group(root,0,0,w,h);
        block.set_scale(factor,factor);
        lines.forEach((line,j)=>{
            let left=(w-widths[j])/2;
            if (layout==='Cascade'||layout==='Marquee') left=(w-widest)/2;
            if (layout==='Steps'||layout==='Poster') left=(w-widest)/2+(j%2?widest-widths[j]:0);
            const cy=h/2+(j-(lines.length-1)/2)*leading;
            for (const item of line) {
                const {a,x}=item;
                root.remove_child(a); block.add_child(a);
                a.set_position(Math.round(left+x),Math.round(cy-a.height/2));
                const k=items.indexOf(item);
                if (layout==='Cutout') {
                    const chip=rect(block,a.x-gap*.4,cy-size*.53,a.width+gap*.8,size*1.06,k%2?accent:white);
                    block.set_child_below_sibling(chip,a);
                    a.color=color(opt.invert?'#fcf9f7':'#181521');
                    item.chip=chip;
                    item.angle=[-5,4,-2,6][k%4];
                }
                if (layout==='Headliner' && k===items.length-1 && a.width<w*.67) {
                    item.stars=[-1,1].map(sign=>{
                        const star=type(block,'✦','Noto Sans Symbols 2',size*(sign<0?.52:.8),accent);
                        star.set_position(a.x+a.width/2+sign*(a.width/2+size*.65)-star.width/2,
                            cy-star.height/2-sign*size*.33);
                        return star;
                    });
                }
            }
        });
        if (layout==='Afterimage') {
            block.rotation_angle_z=-5;
            for (const o of items) {
                o.trail=[1,2,3].map(n=>{
                    const c=place(block,new Clutter.Clone({source:o.a}),o.a.x,o.a.y,o.a.width,o.a.height);
                    block.set_child_below_sibling(c,o.a);
                    return c;
                });
            }
        }
        const mark=opt.accents && !title && camera!=='Off' && layout!=='Cutout'
            ?rect(block,0,0,1,Math.max(2,4*u),accent):null;
        if (mark) mark.set_pivot_point(0,.5);
        if (layout==='Lean') block.rotation_angle_z=-6;
        if (layout==='Echo' && lines.length===1) {
            for (const {a} of items) for (const sign of [-1,1]) {
                const clone=new Clutter.Clone({source:a,opacity:32});
                place(block,clone,a.x,a.y+sign*size,a.width,a.height);
            }
        }
        root.y=-.023*h;
        return {root,items,move,camera,layout,title,index,section,mark,size,feel,span:landing(cue,.48*feel.tempo,len*.36)};
    }
    frame(pos,rows,now,bass,kick,intensity=null,features=null) {
        const {w,h,u,opt,white,t}=this;
        if (this.fill) {
            this.fill.scale_x=clamp(pos/Math.max(.1,t.duration));
            const value=duration(Math.max(0,pos));
            if (this.elapsed.text!==value) this.elapsed.text=value;
        }
        if (!t?.key || !t.playing || (!this.scene && opt.clockFallback && !rows.length)) {
            this.scene?.base.hide();
            if (this.kinetic) this.kinetic.root.hide();
            this.canvas.visible=opt.clock || Boolean(t?.playing && opt.clockFallback);
            if (!this.canvas.visible) return;
            const date=new Date(), hour=date.getHours();
            const time=(opt.clock24?pad(hour):String(hour%12||12))+':'+pad(date.getMinutes())+
                (opt.clock24?'':hour<12?' AM':' PM');
            if (this.clockTime!==time) {
                this.canvas.destroy_all_children();
                this.line=this.prev=null;
                caption(this.canvas,time,w*.5,h*.465,176*u,white,'IBM Plex Sans SemiBold',.5,.78*w);
                const day=date.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
                caption(this.canvas,day,w*.5,h*.465+113*u,26*u,this.accent,'IBM Plex Sans Medium',.5);
                this.clockTime=time;
            }
            if (this.light) this.light.opacity=40;
            this.bars.forEach(b=>b.scale_y=.12);
            return;
        }
        if (this.clockTime) {
            this.clockTime=null;
            this.canvas.destroy_all_children();
            this.last=null;
        }
        if (this.light) {
            const flow=['Flow','Album drift'].includes(opt.background);
            this.light.opacity=Math.round(Math.min(220,(flow?63:0)+bass*86+kick*64));
            this.light.translation_x=w*(flow?.29*Math.sin(now*.19):.22);
            this.light.translation_y=h*(flow?.24*Math.cos(now*.26):.07);
            if (opt.background==='Album drift') {
                this.bg.translation_x=.044*w*Math.sin(now*.095);
                this.bg.translation_y=.04*h*Math.cos(now*.13);
            }
        }
        this.bars.forEach((bar,i)=>bar.scale_y=.14+(bass+kick*.38)*(.57+.43*Math.sin(now*7+i*1.84)));
        const sec=pos+(opt.offsets[t.key]??0)/1000;
        if(this.scene) {
            this.canvas.hide();
            this.scene.base.show();
            const cue=musicCue(opt,t,features,now,pos,[],-1,true);
            this.scene.frame(pos,now,cue,bass,features);
            return;
        }
        let lo=0,hi=rows.length;
        while (lo<hi) {
            const m=(lo+hi)>>1;
            if (rows[m][0]<=sec) lo=m+1; else hi=m;
        }
        const i=lo-1;
        const title=i<0 || !rows[i][1] || sec-rows[i][0]>11;
        const cue=musicCue(opt,t,features,now,sec,rows,i,title);
        if(this.light && opt.camera!=='Off') {
            const accent=cue.treble*38+cue.beat*46+cue.lead*18;
            this.light.opacity=Math.round(Math.min(245,this.light.opacity+accent*(1.4-cue.vocal*.8)));
        }
        const level=lyricLevel(opt.emotional && !title,intensity,rows[i]?.[3]);
        if (this.kinetic) {
            this.canvas.hide();
            this.kinetic.root.show();
            const source=title?t:rows[i];
            if (source!==this.kineticRow) {
                this.kineticRow=source;
                const seconds=title?2.3:Math.max(.25,(rows[i+1]?.[0]??(t.duration||sec+4))-source[0]);
                this.kineticWords=title?(opt.showSong?wordsFor([0,t.title,[]],seconds):[]):wordsFor(source,seconds);
            }
            this.kinetic.frame(sec,rows,i,title,this.kineticWords,now,bass,kick,level,cue);
            return;
        }
        if (title && !opt.showSong) {
            this.canvas.hide();
            this.last=null;
            return;
        }
        this.canvas.show();
        const key=title?'title':i;
        const row=title?[0,t.title,[],'intro']:rows[i];
        const len=title?2.3:Math.max(.25,(rows[i+1]?.[0]??(t.duration||row[0]+4))-row[0]);
        if (key!==this.last) {
            this.prev?.root.destroy();
            if (!this.line) this.canvas.destroy_all_children();
            this.prev=this.line;
            this.line=this.makeLine(row,len,i,title,expression(level),cue);
            this.last=key;
            this.changed=now;
        }
        const {root,items,move,camera,layout,section}=this.line;
        const age=now-this.changed;
        const feel=this.line.feel;
        const live=expression(level);
        const span=this.line.span;
        const q=1-ease(age/span);
        const still=camera==='Off',quiet=camera==='Subtle';
        const direction=(i%2?1:-1);
        const stream=camera==='Stream';
        const dive=camera==='Follow' && i>0 && i%7===0;
        const dx=still||quiet||dive?0:stream?w*.65:w*.19*direction;
        const dy=still||quiet||dive?0:stream?(i%3===0?h*.46:0):h*.38;
        if (this.prev) {
            if (q===0 || still) {this.prev.root.destroy(); this.prev=null;}
            else {
                const old=this.prev.root;
                old.translation_x=-dx*(1-q); old.translation_y=-dy*(1-q);
                old.opacity=Math.round(255*q);
                if (dive) old.set_scale(1+5*(1-q),1+5*(1-q));
            }
        }
        const progress=title?.5:clamp((sec-row[0])/Math.min(len,9));
        const drift=still||title?0:stream?(.5-progress)*w*.125:Math.sin(progress*Math.PI)*w*.009*direction;
        root.translation_x=(dx*q+drift)*live.motion;
        root.translation_y=dy*q*live.motion+(layout==='Float'&&!still?Math.sin(now*1.9)*u*11:0);
        root.rotation_angle_z=stream?(q*9*direction+(progress-.5)*3):0;
        root.opacity=still?255:Math.round(255*(1-q));
        const zoom=still?1:1+(quiet?.007:.021)*bass+(quiet?.009:.036)*kick+(dive?-.55*q:0)+(section==='chorus'?progress*.035:0);
        const rhythm=still||quiet?1:1+cue.beat*.036-cue.lead*.045;
        const scale=rhythm*zoom*(still||quiet?feel.size:feel.size+.35*(live.size-feel.size));
        if(!still && !quiet) {
            root.translation_y+=h*.018*cue.lead;
            root.rotation_angle_z+=(cue.beat-cue.lead)*(1-cue.vocal)*direction*1.8;
        }
        root.set_scale(scale,scale);
        const {mark,size}=this.line;
        const elapsed=title?age:sec-row[0];
        const current=items.findLastIndex(o=>o.when<=elapsed);
        if (mark) {
            mark.visible=current>=0;
            if (current>=0) {
                const {a,when}=items[current];
                const end=items[current+1]?.when??len;
                const ratio=clamp((elapsed-when)/Math.max(.1,end-when));
                mark.scale_y=quiet?1:1+cue.treble*.85;
                mark.scale_x=a.width*(.12+.88*ease(ratio));
                mark.opacity=Math.round(225*(1-ratio**4));
                mark.set_position(a.x,a.y+a.height*.87);
            }
        }
        for(let j=0;j<items.length;j++) {
            const o=items[j];
            const p=still?1:clamp(((title?age:sec-row[0])-o.when+.09)/Math.min(.36*feel.tempo,len*.32));
            if (o.p===p && !o.focused && j!==current && !o.stars && !o.trail && !o.chip && layout!=='Swell') continue;
            o.p=p;
            const a=o.a;
            motion(quiet?'Fade':move,a,p,u*feel.motion,j);
            o.focused=!still && !quiet && j===current;
            if(o.focused) {
                const extra=1+.054*cue.mids*(.5+cue.vocal);
                a.set_scale(a.scale_x*extra,a.scale_y*extra);
            }
            const energy=still||quiet?0:bass*.5+kick*.5;
            if (o.stars) o.stars.forEach((star,n)=>{
                star.opacity=Math.round(255*p);
                star.rotation_angle_z=still||quiet?0:(n?1:-1)*(elapsed*27+70*(1-p));
                const r=.4+.6*p+energy*.32;
                star.set_scale(r,r);
            });
            if (o.chip) {
                a.rotation_angle_z+=o.angle;
                const s=a.scale_x*(j===current&&!still?1.04+energy*.045:1);
                a.set_scale(s,s);
                o.chip.set_scale(s,s);
                o.chip.rotation_angle_z=a.rotation_angle_z;
                o.chip.translation_x=a.translation_x;
                o.chip.translation_y=a.translation_y;
                o.chip.opacity=a.opacity;
            }
            if (layout==='Swell') {
                const phase=j*1.12+(still||quiet?0:elapsed*1.9);
                const shift=Math.sin(phase)*size*(.16+energy*.07);
                a.translation_y+=shift;
                a.rotation_angle_z+=5*Math.cos(phase);
                if (j===current && mark) mark.translation_y=shift;
            }
            o.trail?.forEach((clone,n)=>{
                const distance=(n+1)*size*(.065+energy*.065);
                clone.translation_x=-distance;
                clone.translation_y=distance;
                clone.opacity=Math.round(p*(95-27*n));
            });
        }
    }
}
