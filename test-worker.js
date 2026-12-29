// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import {trackOf,Intensity} from './verseglide@agnihotri2096.github.io/media.js';
import {parse,lyricsfile,score,lrclib,netease,lookup} from './verseglide@agnihotri2096.github.io/lyrics.js';
import {themes,luminance} from './verseglide@agnihotri2096.github.io/art.js';
import GLib from 'gi://GLib';
const check=(s,ok)=>{if(!ok)throw Error(s);print('PASS',s);};
const m={'xesam:title':'Afterglow (Official Audio)','xesam:artist':['Verseglide - Topic'],'xesam:url':'https://music.youtube.com/watch?v=demo','mpris:length':180000000};
const props={Metadata:m,PlaybackStatus:'Playing',Position:14320000};
const t=trackOf('chromium.instance2',props,'Auto');
check('YouTube Music',t.artist==='Verseglide' && t.pos===14.32 && t.duration===180);
check('Matching',score(t,'Afterglow','Verseglide',181)>0 && score(t,'Afterglow','Verseglide',202)<0 && score(t,'Afterglow','Unrelated',180)<0);
for(const host of ['www.youtube.com','m.youtube.com','youtu.be','youtube.com','www.youtube-nocookie.com']){
 m['xesam:url']='https://'+host+'/watch?v=test';
 check(host,['Auto','YouTube Music','Any MPRIS'].every(mode=>!trackOf('chromium',props,mode)));
}
delete m['xesam:url'];
m['mpris:trackid']='/app/lyra/track/123456';
const lyra=trackOf('lyra',props,'Auto');
check('Lyra id',lyra.lyra_id==='123456');
const rows=parse('[offset:+50]\n[00:06.000][00:09.50]Once more\n[00:01.00]<00:01.0>Wake <00:01.7>up');
check('LRC',rows.map(r=>r[0]).join()==='0.95,5.95,9.45' && rows[0][2][1][0]===1.65 && rows[2][3]==='chorus');
const fixture='[00:03.00]Sundown\n[00:08.00]Sunrise';
check('LRCLIB',(await lrclib(t,null,async()=>[{trackName:'Afterglow',artistName:'Verseglide',duration:180,syncedLyrics:fixture}])).length===2);
const songs={result:{songs:[{name:'Afterglow',id:1,duration:180000,artists:[{name:'Verseglide'}]}]}};
check('NetEase',(await netease(t,null,async url=>url.includes('search')?songs:{lrc:{lyric:fixture}})).length===2);
const yaml=`lines:
  - start_ms: 1000
    text: 'go on'
    words:
      - start_ms: 1000
        text: "go "
      - start_ms: 1550
        text: "on"
  - start_ms: 2900
    text: slow`;
check('YAML',lyricsfile(yaml)[0][2][1][0]===1.55);
const token=new Gio.Cancellable();
check('Local only',(await lookup(lyra,'Local only',false,token)).source==='No local LRC');
if(!GLib.getenv('VERSEGLIDE_TEST_FIXTURE')) throw Error('Run bash test-worker.sh with isolated test data');
const result=await lookup(lyra,'Auto',false,token);
check('Lyra CLI',result.source==='Apple Music' && result.rows[0][2][1][0]===1.55);
for(const rgb of [[0,0,0],[255,255,255],[255,0,0],[18,52,120],[187,136,136]]) {
 const colors=themes([{count:9216,rgb}]);
 check('12 palettes '+rgb,new Set(colors.map(c=>c.join())).size===12 && colors.every(c=>{
 const lum=c.map(hex=>luminance(hex.match(/../g).map(v=>parseInt(v,16)))+.05);
 return lum.slice(0,2).every(a=>lum.slice(2).every(b=>Math.max(a,b)/Math.min(a,b)>=4.5));}));
}
const samples=new Uint8Array(768);
const view=new DataView(samples.buffer);
function energy(bin) {
 for(let i=0;i<384;i++) view.setInt16(i*2,Math.round(16384*Math.sin(i*2*Math.PI*bin/384)),true);

}

const meter=new Intensity();
samples.fill(0);
check('Silent output',meter.sample(samples,0,0)===0);
energy(36);
const attack=meter.sample(samples,0,0);
for(let i=0;i<20;i++) meter.sample(samples,0,0);
const sustained=meter.value;
check('Upper frequencies without bass',attack>0 && sustained>attack && sustained>.75);
samples.fill(0);
const release=meter.sample(samples,0,0);
check('Smooth release',release<sustained && release>sustained*.9);
meter.reset();
check('Track change resets intensity',meter.sample(samples,0,0)===0);
energy(4);
meter.reset();
const dry=meter.sample(samples,0,0);
meter.reset();
check('Bass and kick raise intensity',meter.sample(samples,1,1)>dry && meter.value<=1);
