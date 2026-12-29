// SPDX-License-Identifier: GPL-3.0-or-later
import Cairo from 'cairo';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import St from 'gi://St';
import {compose,cues,trackThemes,compositions,entrances,strength} from './composition.js';

// Edge, centre, body, emphasis, secondary.
const fallbackThemes=[
    ['08060f','30112f','fff7fe','ff399f','ffe359'],
    ['e8e2d8','fffaf2','16141d','ce102e','16141d'],
    ['060d2a','122e77','fff9eb','61f6fb','ff613e'],
    ['270520','7e123f','fff1dc','ffd35a','ff7eb5'],
    ['0b0818','281653','fff8f5','c59bff','ff498e'],
    ['08231f','095046','fff7dc','d2ff50','73e8fb'],
    ['160d08','53220a','fff0d4','ffa667','ffe2a8'],
    ['101424','1b3d49','f4fdff','74f2d3','ffe49e'],
    ['e3e2fc','fff8ff','151433','6025a2','004572'],
    ['110b13','432439','ffefde','fc8b9c','e7baff'],
    ['191309','47410b','ffffdb','ffe342','adffb3'],
    ['020e1c','0b395f','e6f4ff','92cdff','ffaab8'],
    ['edcfa8','fff6dc','361b11','98240e','185449'],
    ['030306','28292e','ffffff','cbccd4','e9e9ea'],
    ['210b18','531024','ffe6f1','ff8893','ffd566'],
    ['080a20','343169','f8f4ff','a6e7ff','ffb5ec'],
];
const rgb=hex=>[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255);
const clamp=v=>Math.min(1,Math.max(0,v));
const ease=v=>1-(1-clamp(v))**3;
function add(parent,a,x,y,w,h) {
    parent.add_child(a);
    a.set_position(x,y);a.set_size(w,h);a.set_pivot_point(.5,.5);
    return a;
}
function group(parent,x,y,w,h) {
    return add(parent,new Clutter.Actor({layout_manager:new Clutter.FixedLayout()}),x,y,w,h);
}
function layer(parent,x,y,w,h,paint) {
    const a=add(parent,new St.DrawingArea(),x,y,w,h);
    a.connect('repaint',area=>{
        const cr=area.get_context();
        try {
            const [sw,sh]=area.get_surface_size();
            cr.scale(sw/w,sh/h);
            paint(cr);
        } finally {cr.$dispose();}
    });
    return a;
}
function backdrop(parent,w,h,theme,opt) {
    // A small texture scales up smoothly. Only two backgrounds exist during a cut.
    const a=layer(parent,w/2-240,h/2-135,480,270,c=>{
        const g=new Cairo.RadialGradient(240,124,6,240,124,267);
        g.addColorStopRGB(0,...rgb(theme[1]));g.addColorStopRGB(1,...rgb(theme[0]));
        c.setSource(g);c.paint();
        if (opt.showSong||opt.showPlayback) {
            const shade=new Cairo.LinearGradient(0,opt.raise?184:210,0,270);
            const col=opt.invert?[1,1,1]:[0,0,0];
            shade.addColorStopRGBA(0,...col,0);shade.addColorStopRGBA(.65,...col,.85);
            c.setSource(shade);c.paint();
        }
    });
    a.set_scale(w/480+.01,h/270+.01);
    return a;
}
function shape(ctx,word,i,style,last) {
    const font=Pango.FontDescription.from_string(
        (style===2 && last)?'Liberation Sans Bold Italic':
        (style===0 && !last)?'IBM Plex Sans Bold':
        (style===3 && i%2)?'Nimbus Sans Narrow Bold':'Noto Sans Black');
    font.set_absolute_size(150*Pango.SCALE);
    const layout=Pango.Layout.new(ctx);
    layout.set_font_description(font);
    layout.set_text(style===0&&!last?word:word.toUpperCase(),-1);
    const [box]=layout.get_pixel_extents();
    return {layout,x:box.x,y:box.y,w:Math.max(1,box.width),h:Math.max(1,box.height)};
}
// Reuse a single worker-normalized 512px PNG across monitors and lines.
// The player-provided URL is never opened in GNOME Shell.
export function coverSurface(art) {
    if(!art?.cover) return null;
    if(art.surface!==undefined) return art.surface;
    try {
        const [path]=GLib.filename_from_uri(art.cover);
        art.surface=Cairo.ImageSurface.createFromPNG(path);
    } catch (_) {art.surface=null;}
    return art.surface;
}

// The caller provides the letter outlines. Crop to fill the ink bounds
// without stretching the cover, keeping a palette-coloured rim for contrast.
function fillLetters(c,surface,col,amount) {
    const [x,y,right,bottom]=c.pathExtents();
    const w=right-x,h=bottom-y;
    if(w<=0 || h<=0) {c.fill();return;}
    const zoom=Math.max(w/surface.getWidth(),h/surface.getHeight());
    c.setLineJoin(Cairo.LineJoin.ROUND);
    c.setSourceRGB(...col);
    c.fillPreserve();
    c.setLineWidth(Math.max(1,h*.033));
    c.strokePreserve();
    c.clip();
    c.translate(x+w/2,y+h/2);
    c.scale(zoom,zoom);
    c.setSourceSurface(surface,-surface.getWidth()/2,-surface.getHeight()/2);
    c.paintWithAlpha(amount);
}
export function classicInk(parent,label,surface,colour,strong) {
    const layout=label.get_layout().copy();
    const {width,height}=label;
    const actor=layer(parent,0,0,width,height,c=>{
        c.moveTo(0,0);
        PangoCairo.layout_path(c,layout);
        fillLetters(c,surface,rgb(colour.slice(1)),strong?.92:.54);
    });
    label.destroy();
    return actor;
}
function glyph(parent,shape,colour,outline,glow,surface=null,strong=false) {
    const {layout,x,y,w,h}=shape;
    const pad=24;
    const width=w+pad*2,height=h+pad*2;
    // Limit the source texture for very long words.
    const raster=Math.min(1,1800/width);
    const a=layer(parent,0,0,Math.ceil(width*raster),Math.ceil(height*raster),c=>{
        c.scale(raster,raster);
        c.moveTo(pad-x,pad-y);
        PangoCairo.layout_path(c,layout);
        c.setLineJoin(Cairo.LineJoin.ROUND);
        const col=rgb(colour);
        if(glow){
            for (const size of [40,33,26,19,12,6]) {
                c.setSourceRGBA(...col,.024);
                c.setLineWidth(size);c.strokePreserve();
            }
        }
        c.setSourceRGB(...col);
        if(outline) {c.setLineWidth(2.3);c.stroke();}
        else if(surface) fillLetters(c,surface,col,strong?.94:.55);
        else c.fill();
    });
    return {a,raster};
}
function placeGlyph(g,item,scale=1) {
    const {a}=g;
    a.set_position(item.x-a.width/2,item.y-a.height/2);
    a.rotation_angle_z=item.angle??0;
    g.scale=scale/g.raster;
    a.set_scale(g.scale,g.scale);
}
function makePoster(parent,ctx,words,style,theme,w,h,opt,surface) {
    const shapes=words.map(([,word],i)=>shape(ctx,word,i,style,i===words.length-1));
    const plan=compose(shapes.map(o=>[o.w,o.h]),style);
    const root=group(parent,(w-plan.width)/2,(h-plan.height)/2,plan.width,plan.height);
    const items=plan.items.map((item,i)=>{
        const last=i===words.length-1;
        const col=theme[last?3:item.angle||i===1&&words.length>3?4:2];
        const scale=item.h/shapes[i].h;
        const echo=[];
        if(last && (style===2||style===3) && item.w>420) {
            const ghost=glyph(root,shapes[i],col,true,false);
            placeGlyph(ghost,item,scale);
            echo.push(ghost.a);
            const copy=add(root,new Clutter.Clone({source:ghost.a}),ghost.a.x,ghost.a.y,ghost.a.width,ghost.a.height);
            copy.set_scale(ghost.scale,ghost.scale);echo.push(copy);
        }
        const g=glyph(root,shapes[i],col,false,style===0||style===3,surface,last);
        placeGlyph(g,item,scale);
        return {...g,item,echo,when:words[i][0]};
    });
    const fit=Math.min(w*.73/plan.width,h*(opt.raise?.51:.59)/plan.height);
    return {root,items,plan,fit,style};
}
function entrance(name,q,i) {
    const side=i%2?1:-1;
    switch(name) {
    case 'Rise': return [0,155*q,0,1,1];
    case 'Drop': return [0,-230*q,side*14*q,1,1];
    case 'Split': return [side*360*q,0,0,1,1];
    case 'Slam': return [0,0,0,1+1.4*q,1+1.4*q];
    case 'Orbit': return [side*180*Math.sin(q*Math.PI),150*q,side*85*q,1,1];
    case 'Stretch': return [0,0,0,1+q,1-.85*q];
    case 'Rubber': return [0,0,0,1-.6*q,1+.6*q];
    default: return [0,0,0,1,1];
    }
}
function perform(block,time,age,w,h,opt,energy) {
    const {root,items,plan,fit,style}=block;
    const still=opt.camera==='Off',quiet=block.camera==='Subtle';
    const motion=still||quiet?0:strength[opt.preset]??1;
    const enter=still?0:1-ease(age/block.duration);
    const pulse=opt.accents?energy*motion:0;
    let focus=0;
    for(const [i,o] of items.entries()){
        const {a,item,when,scale,echo}=o;
        const dt=time-when;
        if(i>0 && dt>-.06) focus=Math.max(focus,(i-1)+ease((dt+.06)/.36));
        const p=still?1:clamp((dt+.07)/Math.min(.34,block.duration*.75));
        const q=1-ease(p);
        const [dx,dy,spin,sx,sy]=entrance(block.arrival,q,i);
        const bounce=block.arrival==='Rubber'?Math.sin(p*Math.PI*3)*(1-p)*.35:0;
        const k=scale*(1+bounce*motion);
        a.opacity=Math.round(255*(1-q));
        a.set_scale(k*(1+(sx-1)*Math.min(1,motion)),k*(1+(sy-1)*Math.min(1,motion)));
        a.translation_x=dx*motion;
        a.translation_y=dy*motion;
        a.rotation_angle_z=(item.angle??0)+motion*spin;
        echo.forEach((ghost,j)=>{
            const dir=1;
            ghost.translation_y=dir*item.h*(j+1)*(1.05+.1*pulse)*ease(p);
            ghost.translation_x=dir*item.h*(j+1)*.29;
            ghost.opacity=Math.round(255*(1-q)*(j?.15:.39));
        });
    }
    const i=Math.floor(focus),f=focus-i;
    const a=items[i].item,b=items[Math.min(i+1,items.length-1)].item;
    const follow=Math.min(1,motion*(block.camera==='Stream'?.84:.48))*(1-ease((time-items.at(-1).when)/.66));
    const x=(a.x+(b.x-a.x)*f-plan.width/2)*follow;
    const y=(a.y+(b.y-a.y)*f-plan.height/2)*follow;
    const tilt=(a.angle??0)*(1-f)+(b.angle??0)*f;
    const angle=motion*([-8,5,-4,8][style%4]+enter*[27,-70,8,55][style%4])
        -Math.min(1,motion)*tilt*.78*follow;
    const z=fit*(1+follow*.31+motion*enter*.55+pulse*.028);
    root.rotation_angle_z=angle;root.set_scale(z,z);
    const r=angle*Math.PI/180;
    root.translation_x=-(x*Math.cos(r)-y*Math.sin(r))*z+motion*enter*w*.32;
    root.translation_y=-(x*Math.sin(r)+y*Math.cos(r))*z+motion*enter*h*.31-(opt.raise&&opt.showSong?.05:0)*h;
    root.opacity=Math.round(255*(1-enter));
}
export class Kinetic {
    constructor(parent,w,h,opt,album,key,surface) {
        this.surface=surface;
        const source=album?.length?album:fallbackThemes;
        this.themes=key==='demo'?source:trackThemes(source,key);
        const ids=compositions.map((_,i)=>i);
        this.order=key==='demo'?[0,4,5,6,1,7,8,3,2]:trackThemes(ids,key);
        this.w=w;this.h=h;this.opt=opt;
        this.ctx=PangoCairo.FontMap.get_default().create_context();
        this.root=group(parent,0,0,w,h);
        this.paper=group(this.root,0,0,w,h);
        this.glow=group(this.root,0,0,w,h);
        this.type=group(this.root,0,0,w,h);
    }
    frame(sec,rows,i,title,words,now,bass,kick) {
        if(this.rows!==rows) {
            this.rows=rows;this.cues=cues(rows);this.key=null;
        }
        const {w,h,opt,themes}=this;
        const still=opt.camera==='Off';
        const section=title?'intro':rows[i]?.[3];
        const peak=['chorus','hook','refrain','drop'].includes(section);
        const camera=opt.camera==='Auto'?(peak?'Stream':section==='bridge'?'Subtle':'Follow'):opt.camera;
        const fallback=title && !still?Math.floor(Math.max(0,sec-(rows[i]?.[0]??0))/8):0;
        const index=((this.cues[i]??0)+fallback)%themes.length;
        const key=title?'title'+index:i;
        const palette=themes[index];
        if(this.palette!==palette){
            this.back?.destroy();
            this.back=this.bg;
            this.bg=backdrop(this.paper,w,h,palette,opt);
            this.palette=palette;
            this.colourAt=now;
            this.glow.destroy_all_children();
            if(opt.chorusGlow) {
                const halo=layer(this.glow,w/2-160,h/2-90,320,180,c=>{
                    const g=new Cairo.RadialGradient(160,90,0,160,90,89);
                    g.addColorStopRGBA(0,...rgb(palette[3]),.85);
                    g.addColorStopRGBA(1,...rgb(palette[4]),0);
                    c.setSource(g);c.paint();
                });
                halo.set_scale(w/185,h/180);
            }
        }
        const power=still||camera==='Subtle'?0:strength[opt.preset]??1;
        const pulse=Math.min(1,bass*.6+kick*.6);
        this.glow.opacity=peak && opt.chorusGlow?Math.round(power*(38+48*pulse)*ease((now-this.colourAt)/.55)):0;
        if(this.glow.opacity) {
            this.glow.translation_x=w*.31*Math.sin(sec*.77);
            this.glow.translation_y=h*.23*Math.cos(sec*.63);
        }
        if(this.back){
            const p=still?1:clamp((now-this.colourAt)/.52);
            this.bg.opacity=Math.round(255*p*p*(3-2*p));
            if(p===1){this.back.destroy();this.back=null;}
        }
        if(this.key!==key){
            this.previous?.root.destroy();
            this.previous=this.block;
            if(this.previous) this.previous.angle=this.previous.root.rotation_angle_z;
            const locked=compositions.indexOf(opt.poster);
            const style=title?0:locked>=0?locked:this.order[i%this.order.length];
            this.keep=opt.carry && !title && this.key===i-1 && power>0;
            this.block=words.length?makePoster(this.type,this.ctx,words,style,palette,w,h,opt,this.surface):null;
            if(this.block){
                this.block.camera=camera;
                this.block.duration=Math.max(.12,Math.min(.65-.17*power,((rows[i+1]?.[0]??sec+3)-sec)*.45));
                this.block.arrival=entrances.includes(opt.arrival)?opt.arrival:
                    peak?(i%2?'Slam':'Orbit'):entrances[(style+i*2)%entrances.length];
            }
            this.key=key;this.changed=now;
        }
        const age=now-this.changed;
        if(this.previous){
            const old=this.previous;
            const p=still?1:ease(age/.57);
            if(p===1 && !this.keep){old.root.destroy();this.previous=null;}
            else {
                old.root.opacity=Math.round(255*(1-p)+(this.keep?40*p:0));
                if(power){
                    old.root.rotation_angle_z=this.keep?old.angle*(1-p):old.angle-65*p*power;
                    old.root.translation_x=this.keep?0:-w*.55*p*power;
                    old.root.translation_y=-h*.37*p;
                    const z=old.fit*(1-.76*p);
                    old.root.set_scale(z,z);
                }
            }
        }
        if(this.block)perform(this.block,title?age:sec-rows[i][0],age,w,h,opt,pulse);
    }
}
