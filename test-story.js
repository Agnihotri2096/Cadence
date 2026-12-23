// SPDX-License-Identifier: GPL-3.0-or-later
// Run with gjs -m test-story.js. No music player, network or Shell session needed.
import {planShots} from './cadence@local.gnome/story.js';

function check(test,label) {
    if (!test) throw new Error(label);
}
function lines(texts) {
    return texts.map((text,i)=>[i*4,text,[],'verse']);
}
const input=lines(['hours','phone','waves','highway','song','sky']);
const byWord=planShots(input,'test');
check(byWord.map(s=>s.name).join(',')==='clock,message,tide,drive,record,orbit','word cues');
const fast=planShots([[0,'time'],[.8,'rain'],[2.4,'new'],[2.8,'stars'],[8,'']],'fast');
check(fast[0]===fast[1] && fast[0]===fast[2],'keep rapid lines together');
check(fast[2]!==fast[3] && fast[3]===fast[4],'respect lyric gaps');
const multilingual=lines(Array(50).fill('सपने'));
const shots=planShots(multilingual,'example');
for(let i=2;i<shots.length;i++)
    check(shots[i].name!==shots[i-1].name && shots[i].name!==shots[i-2].name,'variety');
check(JSON.stringify(shots)===JSON.stringify(planShots(multilingual,'example')),'seek consistency');
check(!planShots([],'a').length,'empty lyrics');
check(new Set(planShots(input,'demo').map(s=>s.name)).size===6,'demo coverage');
print('Story tests passed');
