// SPDX-License-Identifier: GPL-3.0-or-later
// Auto and Mixed use these sequences. Explicit layout and move locks win.
const styles={
    Pop:       [[0,2,6,3],['Rubber','Rise','Split'],['Poster','Headliner'],['Spring','Lift']],
    Rock:      [[5,1,3,6],['Slam','Drop','Split'],['Anthem','Cutout'],['Slam','Ricochet']],
    Jazz:      [[4,2,7,0],['Rise','Fade','Orbit'],['Poem','Swell'],['Glide','Pendulum']],
    EDM:       [[8,3,4,5],['Orbit','Stretch','Slam'],['Afterimage','Swell'],['Flywheel','Expand']],
    'Hip-hop': [[6,0,1,5],['Split','Slam','Drop'],['Steps','Poster'],['Slam','Slide']],
    Acoustic:  [[0,7,2,4],['Fade','Rise'],['Poem','Editorial'],['Fade','Glide']],
};
export const genres=['Auto','Neutral',...Object.keys(styles)];
export function genreOf(tag='') {
    if(/jazz|swing|bebop|bossa nova/i.test(tag)) return 'Jazz';
    if(/metal|rock|punk|grunge/i.test(tag)) return 'Rock';
    if(/edm|dance|house|techno|trance|electro|dubstep|drum and bass/i.test(tag)) return 'EDM';
    if(/hip[ -]?hop|\brap\b|trap/i.test(tag)) return 'Hip-hop';
    if(/acoustic|folk|classical|ambient|country/i.test(tag)) return 'Acoustic';
    if(/pop|r&b|soul|disco/i.test(tag)) return 'Pop';
    return '';
}
export function profile(name,index) {
    const choices=styles[name];
    if(!choices || index<0) return {};
    const [poster,arrival,layout,move]=choices.map(values=>values[index%values.length]);
    return {poster,arrival,layout,move};
}
const clamp=x=>Math.max(0,Math.min(1,x));
export function musicCue(opt,t,a,now,sec,rows,i,title) {
    const name=opt.genre==='Auto'?(genreOf(t.genre)||a?.style||''):opt.genre;
    const style=profile(name,title?-1:i);
    const age=a?.beatAt==null?Infinity:Math.max(0,now-a.beatAt);
    const period=opt.beats && a?.period>0 && age<2.5*a.period?a.period:0;
    const phase=period?age%period:age;
    const beat=opt.beats?Math.exp(-phase/.115):0;
    const next=rows[i+1];
    const until=next?.[1]?next[0]-sec:Infinity;
    const lead=opt.predict?Math.max(clamp(1-until/.18),
        period && phase<period?clamp(1-(period-phase)/.105)*.55:0):0;
    // Time-coded words are stronger evidence than a sustained synthesizer.
    const row=rows[i],words=row?.[2];
    const last=words?.length?words.at(-1)[0]+1.25:(row?.[0]??0)+5.5;
    const sung=!title && sec<=last;
    const vocal=opt.voice && a?clamp(.62*a.vocal+(sung?.38:0)):.5;
    return {name,style,period,phase,beat,lead,vocal,
        mids:opt.bands?a?.mids??0:0,treble:opt.bands?a?.treble??0:0};
}

// Land the line animation on a nearby beat without moving any lyric times.
// For tight lines keep the original deadline even if that means skipping sync.
export function landing(cue,duration,deadline) {
    const span=Math.min(duration,deadline);
    if(!cue.period) return span;
    const next=cue.period-cue.phase;
    const end=next+Math.max(0,Math.round((span-next)/cue.period))*cue.period;
    return end>=.13 && end<=deadline && Math.abs(end-span)<.22?end:span;
}
