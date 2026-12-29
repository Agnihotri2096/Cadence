// SPDX-License-Identifier: GPL-3.0-or-later
import {compose,cues,trackThemes,expression,lyricLevel} from './verseglide@agnihotri2096.github.io/composition.js';
function check(condition,message) {
    if(!condition) throw new Error(message);
}
for(const gap of [.78,1,1.65]) for(const style of [0,1,2,3,4,5,6,7,8]) for(const count of [1,2,3,6,12,70]) {
    const input=Array.from({length:count},(_,i)=>[20+(i*113)%820,110]);
    const {width,height,items}=compose(input,style,gap);
    check(items.length===count,'Missing words');
    for(const [i,o] of items.entries()){
        const w=o.angle?o.h:o.w,h=o.angle?o.w:o.h;
        check(o.index===i,'Word order');
        check(o.x-w/2>=-.01 && o.x+w/2<=width+.01,'Horizontal bounds');
        check(o.y-h/2>=-.01 && o.y+h/2<=height+.01,'Vertical bounds');
    }
}
const lines=[[0,'a'],[1,'b'],[2,'c'],[3,'d'],[6,''],[7,'e']];
check(cues(lines).join(',')==='0,0,0,1,1,2','Palette timing');
const ids=Array.from({length:12},(_,i)=>i);
const sequence=trackThemes(ids,'song1');
check(cues(ids.map(i=>[i*3,'a']))[11]===11,'all palettes are reachable');
check(new Set(sequence).size===12 && ids[0]===0,'album colours only');
check(sequence.join()===trackThemes(ids,'song1').join(),'repeatable order');
check(sequence.join()!==trackThemes(ids,'song2').join(),'per-song order');
const calm=expression(0),loud=expression(1);
check(calm.weight<loud.weight && calm.size<loud.size,'Weight and size');
check(calm.tracking>loud.tracking && calm.gap>loud.gap,'Letter and word spacing');
check(calm.motion<loud.motion && calm.tempo>loud.tempo,'Movement and entrance speed');
check(lyricLevel(true,null,'bridge')<lyricLevel(true,null,'chorus'),'Section fallback');
check(lyricLevel(true,0,'chorus')<lyricLevel(true,1,'verse'),'Audio takes priority');
check(expression(lyricLevel(false,1,'drop')).size===1,'Original typography');
print('Composition and intensity tests passed');
