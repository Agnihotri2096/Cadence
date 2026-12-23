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
export function compose(metrics,style) {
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
        const span=1000-(row.length-1)*h*.22;
        const k=Math.min(h,span/row.reduce((v,o)=>v+o.ratio,0));
        let x=0;
        for (const o of row) {
            o.w=o.ratio*k;o.h=k;
            o.x=x+o.w/2;o.y=height+k/2;
            x+=o.w+k*.22;
        }
        for(const o of row) o.x+=(1000-x+k*.22)/2;
        height+=k+31;
    }
    height-=31;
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
