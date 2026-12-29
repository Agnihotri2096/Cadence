// SPDX-License-Identifier: GPL-3.0-or-later
import Cairo from 'cairo';
import St from 'gi://St';

export const modes=['Original','Instrumental'];

const tau=2*Math.PI;
const {sin,cos}=Math;
const rgb=hex=>[0,2,4].map(i=>parseInt(hex.replace('#','').slice(i,i+2),16)/255);
function mix(a,b,t) {return a.map((v,i)=>v+(b[i]-v)*t);}
function dot(c,x,y,r,col,alpha=1) {
    c.setSourceRGBA(...col,alpha);c.arc(x,y,r,0,tau);c.fill();
}
function bloom(c,x,y,r,col,alpha) {
    const g=new Cairo.RadialGradient(x,y,0,x,y,r);
    g.addColorStopRGBA(0,...col,alpha);
    g.addColorStopRGBA(.5,...col,alpha*.38);
    g.addColorStopRGBA(1,...col,0);
    c.setSource(g);c.rectangle(x-r,y-r,2*r,2*r);c.fill();
}
function stroke(c,col,width,alpha) {
    c.setSourceRGBA(...col,alpha);c.setLineWidth(width);c.stroke();
}
function sky(c,top,bottom) {
    const g=new Cairo.LinearGradient(0,0,0,540);
    g.addColorStopRGB(0,...top);g.addColorStopRGB(1,...bottom);c.setSource(g);c.paint();
}
function plane(parent,w,h,sw,sh,draw) {
    const a=new St.DrawingArea();
    parent.add_child(a);
    a.set_size(sw,sh);a.set_scale(w/sw,h/sh);
    a.connect('repaint',area=>{
        const c=area.get_context();
        try {
            const [width,height]=area.get_surface_size();
            c.scale(width/960,height/540);
            draw(c);
        } finally {c.$dispose();}
    });
    return a;
}
const white=[1,1,1],black=[0,0,0],ice=rgb('4ddfff'),
    pink=rgb('ff229e'),purple=rgb('9960ff');
export class Instrumental {
    constructor(parent,w,h,opt,art) {
        this.w=w;this.h=h;this.opt=opt;
        this.a=art?.accent?rgb(art.accent):pink;
        this.b=art?.themes?.[0]?.[4]?rgb(art.themes[0][4]):ice;
        this.t=this.bass=this.mids=this.beat=0;
        this.values=[];
        this.last=-Infinity;
        this.base=plane(parent,w,h,960,540,c=>this.paint(c));
    }
    frame(pos,now,cue,bass,features) {
        if(now-this.last<1/30-.001) return;
        this.last=now;
        const fixed=this.opt.camera==='Off';
        this.t=fixed?0:pos;
        this.beat=fixed?0:cue.beat;
        this.bass=bass;
        this.mids=cue.mids;
        this.values=features?.bins??[];
        this.base.queue_repaint();
    }
    paint(c) {
        this.orbit(c);
        if(this.opt.showSong || this.opt.showPlayback) {
            const g=new Cairo.LinearGradient(0,this.opt.raise?360:410,0,540);
            const paper=this.opt.invert?white:black;
            g.addColorStopRGBA(0,...paper,0);
            g.addColorStopRGBA(1,...paper,this.opt.invert?.98:.81);
            c.setSource(g);c.paint();
        }
    }
    orbit(c) {
        sky(c,rgb('090618'),rgb('051625'));
        const t=this.t;
        const cols=[mix(this.a,ice,.5),mix(this.b,purple,.6)];
        bloom(c,480,255,315,cols[1],.22+.18*this.beat);
        c.save();c.translate(480,252);c.scale(Math.min(1.777,this.h/this.w),Math.min(.5625,this.w/this.h*.3164));
        for(let j=0;j<160;j++) {
            const angle=j*tau/160+t*.1;
            const bin=j%80<40?j%40:39-j%40;
            const v=this.values[bin]??0;
            const r=203+14*sin(5*angle+t)+8*sin(3*angle-t*1.4)+this.bass*17;
            const end=r+12+v*114;
            const col=mix(cols[0],cols[1],.5+.5*sin(angle*2));
            c.moveTo(cos(angle)*r,sin(angle)*r);c.lineTo(cos(angle)*end,sin(angle)*end);
            stroke(c,col,4,.9);
            dot(c,cos(angle)*(end+14),sin(angle)*(end+14),2.4,col,.75);
        }
        for(let j=0;j<12;j++) {
            for(let k=0;k<=150;k++) {
                const a=k*tau/150;
                const r=135+j*3+18*cos(a*3+t*1.5+j*.2)+10*sin(a*6-t)+18*this.mids;
                c.lineTo(r*cos(a),r*sin(a));
            }
            stroke(c,mix(cols[0],cols[1],j/12),2,.65);
        }
        bloom(c,0,0,108+this.beat*23,cols[0],.65);
        c.restore();
    }
}
