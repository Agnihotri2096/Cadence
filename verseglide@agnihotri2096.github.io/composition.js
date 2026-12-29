// SPDX-License-Identifier: GPL-3.0-or-later
// One palette per phrase. Limit changes on fast lines and keep seeks deterministic.
export function cues(rows) {
    let start=-Infinity, palette=-1;
    return rows.map(([t,text])=>{
        if (text && t-start>=2.75) {
            start=t;
            palette++;
        }
        return Math.max(0,palette);
    });
}

// Pack measured ink rectangles, independently scaling rows to a common edge.
export function compose(metrics,style,gap=1) {
    if(style>=4 && metrics.length>1 && metrics.length<=8) return path(metrics,style,gap);
    const items=metrics.map(([w,h],index)=>({index,ratio:w/h}));
    const side=style===1 && items.length>=3 ? items.shift() : null;
    const rows=[];
    let line=[];
    for(const o of items) {
        const last=o.index===metrics.length-1;
        if (line.length && (line.length>=3 || (last && style!==3) ||
            (style===2 && line.length===1 && rows.length===0) ||
            line.reduce((v,a)=>v+a.ratio,0)+o.ratio>10)) {
            rows.push(line);
            line=[];
        }
        line.push(o);
    }
    rows.push(line);
    let height=0;
    for (const row of rows) {
        const h=Math.min(440,1000/row.reduce((v,o)=>v+o.ratio,0));
        const span=1000-(row.length-1)*h*.22*gap;
        const k=Math.min(h,span/row.reduce((v,o)=>v+o.ratio,0));
        let x=0;
        for (const o of row) {
            o.w=o.ratio*k;o.h=k;
            o.x=x+o.w/2;o.y=height+k/2;
            x+=o.w+k*.22*gap;
        }
        for(const o of row) o.x+=(1000-x+k*.22*gap)/2;
        height+=k+31*gap;
    }
    height-=31*gap;
    const offset=side?Math.min(310,height/side.ratio)+34:0;
    for (const o of items) o.x+=offset;
    if(side){
        side.h=offset-34;side.w=side.ratio*side.h;
        side.x=side.h/2;side.y=height/2;side.angle=-90;
        items.unshift(side);
    }
    return {width:1000+offset,height,items};
}

// Order the same album's colours differently for each song. A seek or replay
// must land on the same palette on every monitor.
export function trackThemes(themes,key) {
    const result=themes.slice();
    let seed=2166136261;
    for (const c of key) seed=Math.imul(seed^c.charCodeAt(0),16777619)>>>0;
    for(let n=result.length-1;n>0;n--) {
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const j=Math.floor(seed/4294967296*(n+1));
        [result[n],result[j]]=[result[j],result[n]];
    }
    return result;
}

// Alternate geometry uses measured ink, so the same paths work across scripts.
export const compositions=['Stack','Spine','Headline','Echo','Wave','Steps','Crescendo','Diamond','Pillars'];
export const entrances=['Rise','Drop','Split','Slam','Orbit','Stretch','Rubber','Fade'];
export const strength={Minimal:0,Calm:.4,Balanced:1,Hype:1.25,Chaos:1.55};

function path(metrics,style,gap) {
    const count=metrics.length;
    const items=[];
    let cursor=0;
    for (const [index,[width,height]] of metrics.entries()) {
        const t=count===1?.5:index/(count-1);
        const ratio=width/height;
        const size=style===6?.42+.58*t:style===7?1-.48*Math.abs(2*t-1):1;
        const h=Math.min(220,850/ratio)*size,w=h*ratio;
        let x=0,y=0,angle=0;
        if(style===4) {
            x=cursor+w/2;
            y=105*Math.sin(t*2*Math.PI);
            cursor+=w+46*gap;
        } else if(style===8) {
            x=cursor+h/2;
            y=0;angle=-90;
            cursor+=h+32*gap;
        } else {
            x=style===5?t*540+w/2:0;
            y=cursor+h/2;
            cursor+=h+28*gap;
        }
        items.push({index,w,h,x,y,angle});
    }
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
    for(const o of items) {
        const dx=(o.angle?o.h:o.w)/2,dy=(o.angle?o.w:o.h)/2;
        left=Math.min(left,o.x-dx);right=Math.max(right,o.x+dx);
        top=Math.min(top,o.y-dy);bottom=Math.max(bottom,o.y+dy);
    }
    for(const o of items) {o.x-=left;o.y-=top;}
    return {width:right-left,height:bottom-top,items};
}

// Hold metrics for a whole line so the text never rewraps on a beat.
export function expression(level) {
    if(level===null) return {weight:0,tracking:0,gap:1,size:1,motion:1,tempo:1};
    const x=Math.max(0,Math.min(1,level));
    return {
        weight:[300,400,500,600,700,800,900][Math.round(6*x)],
        tracking:.078*(1-x)**2,
        gap:1.65-.87*x,
        size:.78+.27*x,
        motion:.28+.85*x,
        tempo:1.25-.55*x,
    };
}

export function lyricLevel(enabled,level,section) {
    if(!enabled) return null;
    const cue=({intro:.18,bridge:.24,outro:.2,verse:.44,'pre-chorus':.63,
        chorus:.85,drop:.98})[section]??.45;
    return level===null?cue:Math.min(1,.9*level+.1*cue);
}
