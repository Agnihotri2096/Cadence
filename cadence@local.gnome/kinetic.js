// SPDX-License-Identifier: GPL-3.0-or-later
import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import St from 'gi://St';
import {compose,cues,trackThemes} from './composition.js';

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
function glyph(parent,shape,colour,outline,glow) {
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
function makePoster(parent,ctx,words,style,theme,w,h,opt) {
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
        const g=glyph(root,shapes[i],col,false,style===0||style===3);
        placeGlyph(g,item,scale);
        return {...g,item,echo,when:words[i][0]};
    });
    const fit=Math.min(w*.73/plan.width,h*(opt.raise?.51:.59)/plan.height);
    return {root,items,plan,fit,style};
}
function perform(block,time,age,w,h,opt,energy) {
    const {root,items,plan,fit,style}=block;
    const still=opt.camera==='Off',quiet=opt.camera==='Subtle';
    const motion=still||quiet?0:1;
    const enter=still?0:1-ease(age/.48);
    const pulse=opt.accents?energy*motion:0;
    let focus=0;
    for(const [i,o] of items.entries()){
        const {a,item,when,scale,echo}=o;
        const dt=time-when;
        if(i>0 && dt>-.06) focus=Math.max(focus,(i-1)+ease((dt+.06)/.36));
        const p=still?1:clamp((dt+.07)/.32);
        const q=1-ease(p);
        const bump=Math.sin(p*Math.PI)*motion;
        const k=scale*(1+.065*bump+q*motion*[.58,-.45,.25,-.64][style]);
        a.opacity=Math.round(255*(1-q));
        a.set_scale(k,k);
        a.translation_x=q*motion*(i%2?1:-1)*135;
        a.translation_y=q*motion*(style===1?-110:70);
        a.rotation_angle_z=(item.angle??0)+motion*q*(item.angle?90:style===1?30:-10);
        echo.forEach((ghost,j)=>{
            const dir=1;
            ghost.translation_y=dir*item.h*(j+1)*(1.05+.1*pulse)*ease(p);
            ghost.translation_x=dir*item.h*(j+1)*.29;
            ghost.opacity=Math.round(255*(1-q)*(j?.15:.39));
        });
    }
    const i=Math.floor(focus),f=focus-i;
    const a=items[i].item,b=items[Math.min(i+1,items.length-1)].item;
    const follow=motion*(a.angle?.94:opt.camera==='Stream'?.72:.48)*(1-ease((time-items.at(-1).when)/.66));
    const x=(a.x+(b.x-a.x)*f-plan.width/2)*follow;
    const y=(a.y+(b.y-a.y)*f-plan.height/2)*follow;
    const angle=motion*([ -8,5,-4,8 ][style]+(a.angle??0)*-.75*(1-f)+enter*[27,-70,8,55][style]);
    const z=fit*(1+follow*.31+motion*enter*.55+pulse*.028);
    root.rotation_angle_z=angle;root.set_scale(z,z);
    const r=angle*Math.PI/180;
    root.translation_x=-(x*Math.cos(r)-y*Math.sin(r))*z+motion*enter*w*.32;
    root.translation_y=-(x*Math.sin(r)+y*Math.cos(r))*z+motion*enter*h*.31-(opt.raise&&opt.showSong?.05:0)*h;
    root.opacity=Math.round(255*(1-enter));
}
export class Kinetic {
    constructor(parent,w,h,opt,album,key) {
        const source=album?.length?album:fallbackThemes;
        this.themes=key==='demo'?source:trackThemes(source,key);
        this.w=w;this.h=h;this.opt=opt;
        this.ctx=PangoCairo.FontMap.get_default().create_context();
        this.root=group(parent,0,0,w,h);
        this.paper=group(this.root,0,0,w,h);
        this.type=group(this.root,0,0,w,h);
    }
    frame(sec,rows,i,title,words,now,bass,kick) {
        if(this.rows!==rows) {
            this.rows=rows;this.cues=cues(rows);this.key=null;
        }
        const {w,h,opt,themes}=this;
        const still=opt.camera==='Off';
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
            const style=title?0:Math.abs(i)%4;
            this.block=words.length?makePoster(this.type,this.ctx,words,style,palette,w,h,opt):null;
            this.key=key;this.changed=now;
        }
        const age=now-this.changed;
        if(this.previous){
            const old=this.previous;
            const p=still?1:ease(age/.57);
            if(p===1){old.root.destroy();this.previous=null;}
            else {
                old.root.opacity=Math.round(255*(1-p));
                if(opt.camera!=='Subtle'){
                    old.root.rotation_angle_z=old.angle-78*p;
                    old.root.translation_x=-w*.55*p;
                    old.root.translation_y=-h*.42*p;
                    old.root.set_scale(old.fit*(1-.55*p),old.fit*(1-.55*p));
                }
            }
        }
        if(this.block)perform(this.block,title?age:sec-rows[i][0],age,w,h,opt,Math.min(1,bass*.6+kick*.6));
    }
}
