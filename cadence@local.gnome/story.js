// SPDX-License-Identifier: GPL-3.0-or-later
// Build the shot list once. Time-based cuts keep the same scene after seeking.
const themes = [
    ['clock', /\b(hours?|time|late|minute|wait|waiting|yesterday|tomorrow|midnight|tonight|morning|years?)\b/i],
    ['message', /\b(call|phone|letter|say|tell|told|text|message|love|heart|miss|talk|hello|goodbye)\b/i],
    ['tide', /\b(sun|sea|ocean|sail|wave|waves|water|river|drift|tide|float|rain|summer|blue|spill)\b/i],
    ['drive', /\b(fast|go|run|ride|road|street|drive|car|city|town|highway|speed|chase|wheels|lights?)\b/i],
    ['record', /\b(song|sing|music|hear|listen|rhythm|sound|dance|again|beat|spin|play|radio|loud)\b/i],
    ['orbit', /\b(dream|dreams|moon|sky|fly|space|far|high|rise|fall|star|stars|galaxy|gravity|world)\b/i],
];
const demo = ['clock','drive','message','orbit','tide','record','drive','orbit'];

export function planShots(rows,key) {
    let hash=7;
    for (const ch of key) hash=Math.imul(hash^ch.charCodeAt(0),16777619)>>>0;
    const shots=[];
    let last=-Infinity, previous='', before='';
    for (let i=0;i<rows.length;i++) {
        const [start,text,,section]=rows[i];
        if (i && (!text || start-last<2.65)) {
            shots.push(shots[i-1]);
            continue;
        }
        const candidates=themes.filter(([name])=>name!==previous && name!==before);
        const cue=candidates.find(([,pattern])=>pattern.test(text));
        const preferred=section==='chorus'?'drive':section==='bridge'?'tide':section==='drop'?'record':'';
        const pick=cue ?? candidates.find(([name])=>name===preferred) ?? candidates[(hash+i)%candidates.length];
        const name=key==='demo'?demo[i%demo.length]:pick[0];
        shots.push({name,start});
        before=previous;
        previous=name;
        last=start;
    }
    return shots;
}
