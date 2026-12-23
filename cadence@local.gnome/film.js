// SPDX-License-Identifier: GPL-3.0-or-later
// Original animated sets. Cairo paints reusable textures and Clutter moves them.
import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import St from 'gi://St';
import {planShots} from './story.js';

const tau=2*Math.PI, ink='#100f39', gold='#ffcd39', cream='#fff1c9', pink='#ff3167';
const clamp=v=>Math.max(0,Math.min(1,v));
const ease=v=>1-(1-clamp(v))**3;
const rgb=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)/255);
function paint(c,f,a=1) {
    if (typeof f==='string') c.setSourceRGBA(...rgb(f),a);
    else c.setSource(f);
}
function gradient(y1,y2,...colors) {
    const g=new Cairo.LinearGradient(0,y1,0,y2);
    colors.forEach((s,i)=>g.addColorStopRGBA(i/(colors.length-1),...rgb(s),1));
    return g;
}
function box(c,x,y,w,h,f,a=1) {
    paint(c,f,a);c.rectangle(x,y,w,h);c.fill();
}
function disc(c,x,y,r,f,a=1) {
    paint(c,f,a);c.arc(x,y,r,0,tau);c.fill();
}
function halo(c,x,y,r,f,a=.6) {
    const g=new Cairo.RadialGradient(x,y,0,x,y,r);
    g.addColorStopRGBA(0,...rgb(f),a);
    g.addColorStopRGBA(1,...rgb(f),0);
    disc(c,x,y,r,g);
}
function ring(c,x,y,r,l,f,a=1,start=0,end=tau) {
    paint(c,f,a);c.arc(x,y,r,start,end);c.setLineWidth(l);c.stroke();
}
function path(c,points,f,l=0,a=1) {
    c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    paint(c,f,a);
    if(l) {c.setLineWidth(l);c.stroke();}
    else {c.closePath();c.fill();}
}
function rounded(c,x,y,w,h,r,f) {
    c.newPath();
    c.arc(x+w-r,y+r,r,-tau/4,0);c.arc(x+w-r,y+h-r,r,0,tau/4);
    c.arc(x+r,y+h-r,r,tau/4,tau/2);c.arc(x+r,y+r,r,tau/2,tau*.75);
    c.closePath();paint(c,f);c.fill();
}
function star(c,x,y,r,f=cream) {
    path(c,[x,y-r,x+r*.22,y-r*.21,x+r*.8,y,x+r*.22,y+r*.21,x,y+r,x-r*.22,y+r*.21,x-r*.8,y,x-r*.22,y-r*.21],f);
}
function random(seed) {
    return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
function stars(c,count=150) {
    const rand=random(34);
    for(let i=0;i<count;i++) {
        const x=rand()*1600,y=rand()*810;
        if(i%14===0) star(c,x,y,5+rand()*12);
        else disc(c,x,y,rand()*2+.5,cream,.18+rand()*.64);
    }
}
function add(parent,a,x,y,w,h) {
    parent.add_child(a);a.set_position(x,y);a.set_size(w,h);a.set_pivot_point(.5,.5);
    return a;
}
function group(parent,x=0,y=0,w=1600,h=900) {
    return add(parent,new Clutter.Actor({layout_manager:new Clutter.FixedLayout()}),x,y,w,h);
}
function layer(parent,x,y,w,h,draw) {
    const a=add(parent,new St.DrawingArea(),x,y,w,h);
    a.connect('repaint',area=>{
        const c=area.get_context();
        try {
            const [sw,sh]=area.get_surface_size();
            c.scale(sw/w,sh/h);
            draw(c);
        } finally {c.$dispose();}
    });
    return a;
}
function city(c,ground,seed,far,near) {
    const rand=random(seed);
    for(let pass=0;pass<2;pass++) {
        for(let x=-100;x<1600;) {
            const w=30+rand()*103;
            const h=(.28+Math.abs(x-800)/770)*(45+rand()*225)*(pass?.83:1);
            const y=ground-h, fill=pass?near:far;
            box(c,x,y,w,h+3,fill);
            if(rand()>.5) {
                box(c,x+w*.21,y-18,w*.53,19,fill);
                box(c,x+w*.55,y-58,3,49,fill);
                disc(c,x+w*.55+1,y-58,2.7,pink);
            }
            box(c,x,y,w,3,pass?pink:gold,.75);
            for(let j=10;j<h;j+=16) {
                if(rand()<.36)continue;
                for(let k=7;k<w-9;k+=13) if(rand()>.35)
                    box(c,x+k,y+j,6,6,rand()>.45?gold:'#40eeff',rand()*.65+.2);
            }
            x+=w+rand()*12;
        }
    }
}

function clock(s) {
    s.sky(c=>{
        box(c,0,0,1600,900,gradient(0,900,'#0c1049','#183a89','#ed4269'));
        halo(c,1200,360,790,'#178dfb',.95);stars(c);
        for (let i=0;i<6;i++)ring(c,1230,407,390+i*37,2,cream,.16);
        city(c,850,7,'#492470',ink);box(c,0,850,1600,60,ink);
    });
    const dial=group(s.root,869,65,720,720);
    layer(dial,0,0,720,720,c=>{
        disc(c,360,360,357,ink);disc(c,360,360,343,gradient(0,720,cream,gold,'#ff6139'));
        ring(c,360,360,315,3,ink);
        for(let i=0;i<60;i++) {
            const a=i*tau/60, r=i%5?283:251;
            path(c,[360+r*Math.sin(a),360+r*Math.cos(a),360+302*Math.sin(a),360+302*Math.cos(a)],ink,i%5?5:15);
        }
        ring(c,360,360,212,2,ink,.3);
        star(c,348,507,22,ink);star(c,400,534,9,ink);
    });
    const hands=[0,1,2].map(i=>{
        const hand=layer(dial,329,61,62,380,c=>{
            const w=[19,11,4][i],f=i===2?'#f42552':ink;
            rounded(c,31-w,299-[163,234,285][i],w*2,[189,254,354][i],w,f);
            disc(c,31,299,26-i*7,f);
        });
        hand.set_pivot_point(.5,299/380);
        return hand;
    });
    s.animate=(t,b)=>{
        dial.rotation_angle_z=-11+Math.sin(t*.7)*4;
        hands[0].rotation_angle_z=307+2*t;
        hands[1].rotation_angle_z=52+18*t;
        hands[2].rotation_angle_z=164+Math.floor(t*2)*12+ease(t*2%1*4)*12;
        dial.set_scale(1+b*.024,1+b*.024);
    };
    return {x:450,y:398,w:754,h:450,angle:-5,fg:cream,accent:gold,align:'left',style:'poster'};
}

function drive(s) {
    s.sky(c=>{
        box(c,0,0,1600,900,gradient(0,600,'#0e0a39','#311565','#d72b97'));
        stars(c,100);halo(c,800,552,560,'#ff3c67',.85);
        disc(c,800,549,168,gradient(395,610,gold,pink));
        for(let i=0;i<7;i++)box(c,628,446+i*19,344,3+i,'#d92b77');
        city(c,557,138,'#89155d','#170d46');
        box(c,0,557,1600,343,gradient(557,900,'#4d1248','#120e39','#080928'));
        for (const d of [-1,1]) {
            for(let i=0;i<5;i++)path(c,[800+d*40,558,800+d*(250+i*235),900],'#be2fc9',2,.31);
            path(c,[800+d*70,556,800+d*888,900,800+d*1560,900,800+d*123,556],ink);
            // Two dark walls leave room for moving neon lyrics below the skyline.
            const edge=800+d*1040;
            path(c,[800+d*95,555,edge,569,edge,844,800+d*95,563],ink);
            for (const [y,f] of [[570,'#ff2768'],[849,'#ff2275'],[863,'#8e37ec']])
                path(c,[800+d*95,557,edge,y],f,5);

            for(let j=0;j<8;j++){
                const z=(j/8)**2;
                const x=800+d*(122+850*z),y=551+z*18;
                path(c,[x,y,x,y-34-320*z,x-d*(12+80*z),y-34-320*z],'#0c1233',3+13*z);
                box(c,x-(d>0?12+80*z:0),y-33-320*z,12+80*z,2+9*z,gold);
                halo(c,x-d*30*z,y-34-320*z,13+93*z,gold,.5);
            }
        }
    });
    const lanes=[];
    for(const d of [-1,1]) for(let i=0;i<8;i++){
        const dash=layer(s.root,0,0,132,102,c=>path(c,d===1?[0,0,10,0,132,102,102,102]:[122,0,132,0,30,102,0,102],cream));
        dash.set_pivot_point(d===1?0:1,0);
        lanes.push({dash,d,i});
    }
    const car=layer(s.root,651,533,298,183,c=>{
        halo(c,149,107,126,pink,.84);
        for (const x of [41,218])rounded(c,x,74,38,52,6,'#090822');
        path(c,[17,69,36,52,79,12,216,12,261,52,281,69,273,112,25,112],ink);
        path(c,[48,53,84,17,211,17,248,53],gradient(15,53,'#ed3181','#451060'));
        path(c,[20,67,38,53,260,53,279,67],pink,4);
        path(c,[16,65,282,65,276,90,22,90],'#340d40');
        for(const x of [30,184]) {
            box(c,x,70,84,13,'#ff154b');box(c,x+3,72,78,5,'#ffb06d');
            halo(c,x+42,76,55,pink,.6);
        }
        box(c,128,89,42,13,cream);box(c,128,93,42,5,gold);
        path(c,[30,113,269,113],pink,3);
    });
    s.animate=(t,b)=>{
        car.translation_x=53*Math.sin(t*.91);
        car.translation_y=3*Math.sin(t*6)-b*4;
        for (const {dash,d,i} of lanes) {
            const z=((t*.52+i/8)%1)**3;
            dash.set_position(800+d*(28+448*z)-(d===1?0:132),557+367*z);
            dash.set_scale(.04+z,.04+z);
        }
    };
    return {x:800,y:235,w:1170,h:295,angle:-2,fg:cream,accent:gold,style:'speed'};
}

function message(s) {
    s.sky(c=>{
        box(c,0,0,1600,900,gradient(0,900,'#230d54','#5725a4','#131140'));
        halo(c,1124,548,700,'#ff2696',.66);stars(c);
        for(let i=0;i<5;i++)ring(c,830,560,623+i*33,3,'#b586ff',.3);
        for(let j=0;j<4;j++)star(c,155+j*432,205+(j%2)*410,32+j*5,gold);
    });
    const phone=group(s.root,278,56,1044,1050);
    layer(phone,0,0,1044,1050,c=>{
        rounded(c,6,7,1032,1128,128,'#090d37');
        rounded(c,23,25,998,1107,116,gradient(25,940,'#3558bd','#117ce4','#002976'));
        rounded(c,365,38,314,51,26,'#090d37');
        disc(c,635,64,10,'#2d3067');
        for(let i=0;i<4;i++)rounded(c,118+i*14,80-6*i,9,10+6*i,4,cream);
        rounded(c,854,60,60,26,7,ink);rounded(c,858,64,43,18,5,cream);
        box(c,916,67,5,12,cream);
        rounded(c,75,686,233,109,53,ink);
    });
    const dots=[0,1,2].map(i=>layer(phone,120+i*53,727,32,32,c=>disc(c,16,16,15,cream)));
    const bubble=group(phone,67,159,906,480);
    layer(bubble,0,0,906,480,c=>{
        path(c,[757,400,884,474,854,342],gold);
        rounded(c,0,0,906,441,72,gradient(0,440,'#ffec80',gold));
    });
    const heart=layer(phone,807,505,171,164,c=>{
        paint(c,pink);c.moveTo(85,154);
        c.curveTo(-100,28,67,-43,85,39);c.curveTo(125,-38,253,41,85,154);c.fill();
        star(c,125,42,17,cream);
    });
    s.animate=(t,b)=>{
        phone.rotation_angle_z=6+Math.sin(t*1.2)*2;
        phone.translation_y=Math.cos(t*1.4)*10;
        heart.set_scale(1+b*.21,1+b*.21);heart.rotation_angle_z=-20+Math.sin(t*2)*8;
        dots.forEach((dot,i)=>dot.translation_y=-12*Math.sin(t*5-i));
    };
    return {parent:bubble,x:453,y:219,w:787,h:329,fg:ink,accent:'#af1345',style:'chat'};
}

function tide(s) {
    s.sky(c=>{
        box(c,0,0,1600,900,gradient(0,710,'#2c1651','#d63969','#ff8050','#ffc469'));
        halo(c,1223,385,458,gold,.84);
        disc(c,1223,385,273,gradient(109,669,'#fff5ac','#ffb530'));
        for(let i=0;i<6;i++)box(c,924,419+i*33,588,4+i*3,'#ff8852',.94);
        for(const [x,y,k] of [[1017,202,1],[1370,333,1.5],[1423,292,.84],[1267,299,.59]]) {
            paint(c,ink);
            c.moveTo(x-38*k,y-14*k);c.curveTo(x-24*k,y-18*k,x-11*k,y-16*k,x,y);
            c.curveTo(x+5*k,y-15*k,x+22*k,y-21*k,x+38*k,y-19*k);c.setLineWidth(5*k);c.stroke();
        }
        path(c,[0,481,138,507,207,474,344,540,573,552,644,611,1600,590,1600,900,0,900],'#742057');
        path(c,[0,564,490,592,1050,577,1190,560,1280,568,1490,487,1600,467,1600,900,0,900],'#372161');
        box(c,0,607,1600,300,'#007ea4');
    });
    const waves=[];
    let boat;
    for(let i=0;i<4;i++){
        if(i===2)boat=layer(s.root,1040,389,310,307,c=>{
            path(c,[0,245,310,245,259,305,53,305],ink);
            path(c,[148,1,148,234,10,234],cream);
            path(c,[162,60,162,234,288,234],'#fc2358');
            path(c,[162,60,162,191,213,191],gold);
            path(c,[149,0,85,12,149,26],pink);
            box(c,32,260,252,6,gold);
        });
        const width=s.width+220;
        waves.push(layer(s.root,800-width/2,582+i*57,width,353,c=>{
            const rand=random(i+3);
            const tops=[];
            for(let x=0;x<=width+10;x+=10)tops.push(x,34+24*Math.sin(x/67+i*7)+6*Math.sin(x/29));
            path(c,[...tops,width+10,353,0,353],['#009daf','#116490','#123568','#0d1941'][i]);
            path(c,tops,['#caffe6','#41d0ce','#189aaa','#196385'][i],4);
            for(let j=0;j<38;j++){
                const x=rand()*1800;
                box(c,x,73+rand()*46,rand()*67+6,3,x>1090&&x<1520?gold:cream,.36);
            }
        }));
    }
    s.animate=(t,b)=>{
        boat.translation_y=11*Math.sin(t*2);boat.rotation_angle_z=4*Math.cos(t*2);
        boat.translation_x=49*Math.sin(t*.5);
        waves.forEach((a,i)=>{
            a.translation_x=93*Math.sin(t*(.65+i*.2)+i*2);
            a.translation_y=8*Math.sin(t*2+i)+b*i*2;
        });
    };
    return {x:518,y:289,w:854,h:343,angle:-5,fg:cream,accent:'#1b123d',style:'wave'};
}

function record(s) {
    s.sky(c=>{
        box(c,0,0,1600,900,gradient(0,900,'#ff794e','#ed3c45','#a20c49'));
        for(let i=0;i<11;i++){
            const y=279+i*52;
            path(c,[0,y,927,y,1600,y-640],gold,14,.22);
        }
        path(c,[0,0,1114,0,528,900,0,900],'#ef3e45',0,.82);
        for(let i=0;i<4;i++)star(c,104+i*49,161,18,ink);
        path(c,[92,694,758,694],ink,5);
        for(let i=0;i<27;i++)box(c,93+i*25,711,4,10+(i%4===0?14:0),ink);
    });
    const lp=layer(s.root,829,-61,1036,1036,c=>{
        const x=518;
        disc(c,x,x,516,'#0b0929');
        for(let i=0;i<47;i++)ring(c,x,x,204+i*6.45,i%9?1.5:5,i%3?'#363166':'#5d4789',.7);
        for (let i=0;i<2;i++) {
            ring(c,x,x,352,293,'#867fe9',.17,i*Math.PI+.4,i*Math.PI+.81);
            ring(c,x,x,352,293,'#9187de',.14,i*Math.PI+.82,i*Math.PI+.9);
        }
        disc(c,x,x,188,gold);
        ring(c,x,x,136,98,'#ff7943',1,0,Math.PI);
        for(let i=0;i<3;i++)ring(c,x,x,158+i*11,3,ink);
        star(c,x,x-98,32,ink);disc(c,x,x,28,ink);disc(c,x,x,12,cream);
    });
    const arm=layer(s.root,884,10,486,438,c=>{
        path(c,[45,54,121,270,336,371],ink,29);
        path(c,[45,54,121,270,336,371],cream,15);
        disc(c,45,54,44,ink);disc(c,45,54,28,gold);disc(c,45,54,14,ink);
        path(c,[289,319,404,371,377,427,264,372],pink);
        path(c,[295,345,379,384],cream,7);
    });
    arm.set_pivot_point(45/486,54/438);
    s.animate=(t,b)=>{
        lp.rotation_angle_z=t*92;
        arm.rotation_angle_z=-5+Math.sin(t*.58)*3+b*2;
    };
    return {x:453,y:427,w:724,h:403,fg:ink,accent:cream,align:'left',style:'poster'};
}

function orbit(s) {
    s.sky(c=>{
        box(c,0,0,1600,900,gradient(0,900,'#0b113c','#27136e','#65249e'));
        halo(c,487,539,689,'#6336ff',.7);stars(c,234);
        halo(c,241,173,143,pink,.53);
        disc(c,241,173,64,gradient(109,237,'#fff492','#ff5e42','#db1149'));
        disc(c,1374,200,26,'#67e8d9');
        ring(c,800,2500,1846,41,'#f92f8c',.37);
        disc(c,800,2500,1842,gradient(657,865,'#f56086','#6a226e',ink));
        ring(c,800,2500,1842,7,cream);
        for(let j=0;j<5;j++)ring(c,800,2500,1815-j*39,7,ink,.16);
    });
    const planet=layer(s.root,-100,371,789,517,c=>{
        c.translate(399,263);c.rotate(-.32);
        c.save();c.scale(1,.193);ring(c,0,0,368,36,gold);c.restore();
        disc(c,0,0,235,gradient(-235,235,'#ffdf54','#fe7356','#d50e76','#581064'));
        c.save();c.arc(0,0,235,0,tau);c.clip();
        for(let j=0;j<7;j++)box(c,-250,-159+j*36,500,j%2?4:17,cream,.2);
        c.restore();
        c.scale(1,.193);ring(c,0,0,368,38,gold,1,0,Math.PI);
        ring(c,0,0,322,13,cream,1,0,Math.PI);
    });
    const comet=layer(s.root,0,0,400,62,c=>{
        path(c,[38,31,399,24,38,41],'#81dfee',0,.65);star(c,37,31,28,cream);
    });
    s.animate=(t,b)=>{
        planet.translation_y=Math.sin(t*.8)*23;planet.rotation_angle_z=Math.cos(t*.6)*6;
        comet.set_position(1620-(t*.235%1)*2140,54+(t*.235%1)*350);
        comet.rotation_angle_z=-10;
        comet.opacity=163+Math.round(b*90);
    };
    return {x:1003,y:403,w:943,h:412,angle:-7,fg:cream,accent:'#63f3e4',style:'space'};
}

const sets={drive,message,orbit,record,tide,clock};
const poster='Noto Sans Black';
const tall='Nimbus Sans Narrow Bold';
// Project echoes of each sung word outward along the highway walls.
// The text stays upright and follows playback time, including backward seeks.
function roadEchoes(parent) {
    const root=group(parent);
    const pairs=Array.from({length:3},()=>[-1,1].map(direction=>{
        const a=new Clutter.Text({font_name:'Noto Sans Black 88px',
            color:Cogl.Color.from_string(gold)[1],single_line_mode:true});
        add(root,a,0,0,1,1);
        a.rotation_angle_z=direction*9;
        return a;
    }));
    return {root,pairs};
}
function project(line,current,time,energy) {
    line.echoes.pairs.forEach((pair,i)=>{
        const o=line.items[current-i];
        const age=o?time-o.when:2;
        const p=clamp(age/1.65);
        const z=140+930*p*p;
        const opacity=255*ease(age/.24)*clamp((1-p)*6);
        for(let j=0;j<2;j++){
            const a=pair[j];
            a.visible=age>=0 && age<1.65;
            if (!a.visible) continue;
            if (a.text!==o.a.text) {
                a.text=o.a.text;
                a.set_size(o.a.width,o.a.height);
                a.font_name=o.a.font_name;
            }
            const size=Math.min(z*.16/o.px,z*.69/Math.max(1,a.width))*(1+energy*.08);
            a.opacity=Math.round(opacity);
            a.set_scale(size,size);
            a.set_position(800+(j?1:-1)*z-a.width/2,549+z*.153-a.height/2);
        }
    });
}
function buildWords(config,parent,words) {
    const {x,y,w,h,style,fg,accent,align,angle}=config;
    const block=group(parent,x-w/2,y-h/2,w,h);
    const items=[];
    const lines=[[]];
    const large=words.length<10 && words.length>1 && !['chat','speed'].includes(style);
    const base=words.length>12?74:words.length>6?90:114;
    const gap=base*.2;
    let cursor=0;
    words.forEach(([when,word],i)=>{
        const last=i===words.length-1;
        const italic=last && ['wave','space','chat'].includes(style);
        const face=italic?'Liberation Serif Bold Italic':style==='chat'?'IBM Plex Sans Bold':
            last || style==='speed'?poster:tall;
        const px=Math.round(base*(large && last?1.65:last?1.09:1));
        const text=italic || style==='chat' || (large && !last)?word:word.toUpperCase();
        const a=new Clutter.Text({text,font_name:face+' '+px+'px',single_line_mode:true,
            color:Cogl.Color.from_string(last?accent:fg)[1]});
        const [,,width,height]=a.get_preferred_size();
        add(block,a,0,0,width,height);
        if(i && ((large && last) || cursor+width>w*1.1)) {
            lines.push([]);cursor=0;
        }
        const item={a,when,px,left:cursor};
        lines.at(-1).push(item);items.push(item);
        cursor+=width+gap;
    });
    const widths=lines.map(l=>l.at(-1).left+l.at(-1).a.width);
    const heights=lines.map(l=>Math.max(...l.map(o=>o.px))*1.06);
    const height=heights.reduce((a,b)=>a+b,0);
    const scale=Math.min(1.48,w/Math.max(1,...widths),h/height);
    block.set_scale(scale,scale);
    block.rotation_angle_z=angle??0;
    let top=(h-height)/2;
    lines.forEach((l,i)=>{
        const start=(w-(align==='left'?Math.max(...widths):widths[i]))/2;
        for (const {a,left} of l)
            a.set_position(start+left,top+heights[i]/2-a.height/2);
        top+=heights[i];
    });
    return {block,items,echoes:style==='speed'?roadEchoes(parent):null};
}

function animateWords(line,time,style,still,quiet,energy,accents) {
    const {items}=line;
    const current=items.findLastIndex(o=>time>=o.when);
    if (line.echoes && !still && !quiet) project(line,current,time,energy);
    else if (line.echoes) line.echoes.root.hide();
    for(const [j,{a,when}] of items.entries()) {
        const p=still?1:clamp((time-when+.085)/.31);
        const q=1-ease(p);
        const pulse=j===current && accents && !still && !quiet?energy*.036+.045*Math.sin(Math.PI*p):0;
        let x=0,y=0,angle=0,scale=1;
        if (!quiet && !still) {
            switch(style) {
            case 'chat': scale=1-.62*q; y=28*q;break;
            case 'wave': y=Math.sin(time*1.9+j*1.28)*9+39*q;angle=3*Math.cos(time*1.9+j);break;
            case 'space': y=Math.sin(time*1.4+j*.65)*8-65*q;angle=-17*q;break;
            case 'speed': x=-120*q;scale=1+.85*q;break;
            default: x=-45*q; y=45*q;angle=-9*q;break;
            }
        }
        a.opacity=Math.round(255*(.08+.92*(1-q)));
        a.translation_x=x;a.translation_y=y;a.rotation_angle_z=angle;
        a.set_scale(scale+pulse,scale+pulse);
    }
}

export class Film {
    constructor(parent,w,h,settings) {
        this.opt=settings;
        this.intro={name:'orbit',start:0};
        this.root=group(parent,0,0,w,h);
        this.scale=Math.min(w/1600,h/900);
        this.w=w;this.h=h;
        // A single matte keeps the optional player footer legible on every set.
        if (settings.showSong || settings.showPlayback) {
            const height=Math.min(h,Math.ceil((settings.raise?246:184)*this.scale));
            layer(parent,0,h-height,w,height,c=>{
                const g=new Cairo.LinearGradient(0,0,0,height);
                const col=rgb(settings.invert?'#fff8ee':'#080724');
                g.addColorStopRGBA(0,...col,0);g.addColorStopRGBA(.6,...col,.76);g.addColorStopRGBA(1,...col,.96);
                box(c,0,0,w,height,g);
            });
        }
    }
    cut(shot,now,still) {
        this.old?.root.destroy();
        this.old=this.scene;
        const {w,h,scale}=this;
        const root=group(this.root,(w-1600)/2,(h-900)/2);
        root.set_scale(scale,scale);
        const scene={root,shot,width:w/scale,sky:draw=>{
            const a=layer(root,0,0,1600,900,draw);
            a.set_scale(w/(1600*scale)+.01,h/(900*scale)+.01);
            // Keep the horizon anchored to the car on taller monitors.
            if (shot.name==='drive') {
                a.set_pivot_point(.5,557/900);
                a.scale_y=1.01+Math.max(0,h/scale-900)/680;
            }
        }};
        scene.config=sets[shot.name](scene);
        this.scene=scene;
        this.line=null;
        this.key=null;
        this.cutAt=still||!this.old?now-1:now;
    }
    frame(t,rows,index,title,words,now,bass,kick,trackKey) {
        if (rows!==this.rows) {
            this.rows=rows;
            this.shots=planShots(rows,trackKey);
            this.key=null;
        }
        const shot=this.shots[index]??this.intro;
        const still=this.opt.camera==='Off',quiet=this.opt.camera==='Subtle';
        if (this.scene?.shot!==shot) this.cut(shot,now,still);
        const {config,root,animate}=this.scene;
        const transition=ease((now-this.cutAt)/.46);
        if (this.old) {
            root.opacity=Math.round(transition*255);
            if(!quiet) {
                const k=this.scale*(1+(1-transition)*.25);
                root.set_scale(k,k);
            }
            if(transition===1) {this.old.root.destroy();this.old=null;}
        }
        const energy=quiet||still?0:Math.min(1,bass*.62+kick*.62);
        const age=Math.max(0,t-shot.start);
        if (!this.old && !still && !quiet) {
            const push=this.scale*(1+.028*clamp(age/6)+.006*energy);
            root.set_scale(push,push);
        }
        animate(still?0:age*(quiet?.25:1),energy);
        const key=title?'title':index;
        if (key!==this.key) {
            this.line?.echoes?.root.destroy();
            this.line?.block.destroy();
            this.line=words.length?buildWords(config,config.parent??root,words):null;
            this.key=key;
            this.appear=now;
        }
        if (this.line) animateWords(this.line,title?now-this.appear:t-rows[index][0],
            config.style,still,quiet,energy,this.opt.accents);
    }
}
