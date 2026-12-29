// SPDX-License-Identifier: GPL-3.0-or-later
import {Analyzer,Spectrum,rate,BeatClock} from './verseglide@agnihotri2096.github.io/spectrum.js';
import {landing,musicCue,genres,genreOf,profile} from './verseglide@agnihotri2096.github.io/sync.js';
function check(ok,message) {
    if(!ok) throw Error(message);
    print('PASS',message);
}
const tone=(hz,n=1024)=>Float64Array.from({length:n},(_,i)=>.4*Math.sin(2*Math.PI*hz*i/rate));
const spec=new Spectrum();
for(const [key,hz] of [['low',94],['mid',875],['high',5000]]) {
    const result=spec.measure(tone(hz));
    check(result[key]>.45 && ['low','mid','high'].filter(k=>k!==key).every(k=>result[k]<.01),key+' FFT isolation');
}
const vowel=tone(187.5);
for(let h=2;h<=6;h++) {
    const harmonic=tone(187.5*h);
    for(let i=0;i<vowel.length;i++) vowel[i]+=harmonic[i]/h;
}
check(spec.measure(vowel).voice>spec.measure(tone(5000)).voice+.6,'Voice likelihood');
for(const bpm of [72,90,105,120,128,150,174]) {
    const a=new Analyzer();
    const buffer=new Uint8Array(512);
    const view=new DataView(buffer.buffer);
    let last;
    for(let j=0;j<625;j++) {
        for(let k=0;k<256;k++) {
            const t=(j*256+k)/rate;
            const phase=t%(60/bpm);
            const v=phase<.07?25000*Math.exp(-phase*50)*Math.sin(2*Math.PI*94*t):0;
            view.setInt16(2*k,v,true);
        }
        a.feed(buffer,(j+1)*.016,event=>{last=event;});
    }
    const estimate=60/last.period;
    check(Math.abs(estimate-bpm)<2,'tempo '+bpm+' → '+estimate.toFixed(1));
    check(a.clock.snapshot(15).period===0,'tempo expiry');
}
const clock=new BeatClock();
for(const t of [0,.50,1.01,1.5,2,3.01,3.5,4]) clock.hit(t);
check(Math.abs(clock.period-.5)<.015,'Missing beat and jitter');
const opt={genre:'Auto',beats:true,bands:true,voice:true,predict:true};
const data={beatAt:0,period:.5,style:'EDM',mids:.6,treble:.4,vocal:.8};
const cue=(t,options=opt)=>musicCue(options,{genre:'Jazz'},data,t,t,[[0,'Test',[]],[1,'Line',[]]],0,false);
check(cue(.5).beat===1 && cue(.45).lead>0 && cue(.87).lead>0,'Beat and lyric anticipation');
check(cue(.5).name==='Jazz' && cue(.5,{...opt,genre:'Rock'}).name==='Rock','Genre priority');
check(cue(.5,{...opt,beats:false}).beat===0 && cue(.45,{...opt,predict:false}).lead===0,'Switches');
check(genres.slice(2).every(name=>profile(name,0).arrival) && genreOf('Hip Hop')==='Hip-hop','Genre profiles');

check(Math.abs(landing(cue(.1),.45,1)-.4)<.001,'Entrance lands on next beat');
check(landing(cue(.1),.45,.12)===.12,'Rapid line timing wins');
check(!musicCue(opt,{},data,3,1,[],0,true).period,'No stale predictions');

// Verify the live visualizers receive ordered, normalized frequency levels.
function bars(hz) {
    const analyzer=new Analyzer();
    const bytes=new Uint8Array(8192),view=new DataView(bytes.buffer);
    tone(hz,4096).forEach((v,i)=>view.setInt16(i*2,Math.round(v*32767),true));
    let result;
    analyzer.feed(bytes,1,data=>{result=data.bins;});
    check(result.length===40 && result.every(v=>v>=0 && v<=1),'40 bounded bands at '+hz+' Hz');
    return result.indexOf(Math.max(...result));
}
const low=bars(94),middle=bars(875),high=bars(5000);
check(low<middle && middle<high,'Spectrum runs from bass to treble');
