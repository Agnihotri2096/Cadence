// SPDX-License-Identifier: GPL-3.0-or-later
import {compose,cues} from './cadence@local.gnome/composition.js';
function check(condition,message) {
    if(!condition) throw new Error(message);
}
for(const style of [0,1,2,3]) for(const count of [1,2,3,6,12,70]) {
    const input=Array.from({length:count},(_,i)=>[20+(i*113)%820,110]);
    const {width,height,items}=compose(input,style);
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
print('Composition tests passed');
