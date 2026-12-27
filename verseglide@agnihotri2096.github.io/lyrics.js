// SPDX-License-Identifier: GPL-3.0-or-later
import GLib from 'gi://GLib';
import {cache,command,download,local,save,text} from './io.js';

const norm=s=>s.normalize('NFKC').toLowerCase().replace(/ß/g,'ss').replace(/[^\p{L}\p{N}]/gu,'');
const cleaned=s=>s.replace(/\s*[\[(](?:feat\.?|ft\.?|with |official|lyrics?|audio|visuali[sz]er|video|music video|prod\.).*?[\])]/gi,'').trim();
const primary=s=>s.replace(/ - Topic$/i,'').split(/,| & | feat\.? | ft\.? | x /i)[0].trim();
const seconds=m=>Number(m[1])*60+Number(m[2])+Number('0.'+(m[3]||0));
const round=n=>Math.round(n*1000)/1000;
function arrange(input) {
    const unique=new Map();
    for(const row of input) if(!unique.get(row[0])?.[1]) unique.set(row[0],row);
    const rows=[...unique.values()].sort((a,b)=>a[0]-b[0]).slice(0,1600);
    const counts=new Map();
    for(const [,line] of rows) if(line.length>5) counts.set(norm(line),(counts.get(norm(line))||0)+1);
    let chorus=false;
    rows.forEach((row,i)=>{
        if(['hook','refrain'].includes(row[3])) row[3]='chorus';
        if(!row[3]) row[3]=counts.get(norm(row[1]))>=2?'chorus':
            i && row[0]-rows[i-1][0]>7?'drop':
            chorus && i>rows.length*.65 && i<rows.length*.8?'bridge':'verse';
        if(row[3]==='chorus') chorus=true;
    });
    return rows.filter(r=>r[1]).length>=2?rows:[];
}
function validated(words,line) {
    return words.length<=80 && norm(words.map(w=>w[1]).join(''))===norm(line)?words:[];
}
export function parse(lrc) {
    const shift=-Number(lrc.match(/\[offset:\s*([+-]?\d{1,8})\]/i)?.[1]||0)/1000;
    const tag=/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
    const word=/<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;
    let section='';
    const rows=[];
    for(const line of lrc.split(/\r?\n/,3000)) {
        const tags=[...line.matchAll(tag)].slice(0,20);
        const body=line.replace(tag,'').trim().slice(0,600);
        const header=body.match(/^\[?(chorus|hook|verse|bridge|intro|outro|drop|refrain|pre-chorus)\b.*\]$/i);
        if(header) {section=header[1].toLowerCase();continue;}
        if(!tags.length) continue;
        const marks=[...body.matchAll(word)];
        const phrase=body.replace(word,'').trim();
        for(const stamp of tags) {
            const t=seconds(stamp)+shift;
            const words=marks.map((m,i)=>[round(seconds(m)+t-seconds(tags[0])),
                body.slice(m.index+m[0].length,marks[i+1]?.index).trim()]).filter(w=>w[1]);
            rows.push([round(t),phrase,validated(words,phrase),section]);
        }
    }
    return arrange(rows);
}
export function structured(lines) {
    const rows=[];
    for(const line of lines.slice(0,1600)) {
        if(!Number.isInteger(line?.start_ms)) continue;
        const phrase=String(line.text||'').trim().slice(0,600);
        const words=(line.words||[]).slice(0,80).filter(w=>Number.isInteger(w?.start_ms))
            .map(w=>[w.start_ms/1000,String(w.text||'').trim().slice(0,200)]).filter(w=>w[1]);
        rows.push([line.start_ms/1000,phrase,validated(words,phrase),'']);
    }
    return arrange(rows);
}
// Only decode the lines/words lists, timestamps and text from Lyricsfile YAML.
// Unknown metadata is ignored, never evaluated.
export function lyricsfile(raw) {
    if(!raw || raw.length>700000) return [];
    try {
        if(typeof raw==='object') return structured(raw.lines);
        if(raw.trimStart().startsWith('{')) return structured(JSON.parse(raw).lines);
        const lines=[];
        let indent=null,line=null,entry=null,inside=false;
        for(const s of raw.split(/\r?\n/)) {
            if(/^lines:\s*$/.test(s)) {inside=true;continue;}
            if(!inside || !s.trim() || s.trimStart().startsWith('#')) continue;
            const m=s.match(/^( *)(-\s+)?([\w-]+):\s*(.*)$/);
            if(!m) continue;
            const level=m[1].length;
            if(m[2]) {
                indent??=level;
                if(level===indent) {
                    line={words:[]};lines.push(line);entry=line;
                } else if(line && level>indent) {
                    entry={};line.words.push(entry);
                }
            } else if(indent!==null && level<=indent) break;
            else if(level<=indent+2) entry=line;
            if(!entry) continue;
            if(m[3]==='start_ms') entry.start_ms=Number(m[4]);
            if(m[3]==='text') {
                const v=m[4].trim();
                entry.text=v.startsWith('"')?JSON.parse(v):v.startsWith("'")?v.slice(1,-1).replace(/''/g,"'"):v;
            }
        }
        return structured(lines);
    } catch (_) {return [];}
}

// Match the longest shared contiguous blocks, recursively counting both sides.
function similarity(a,b) {
    if(a===b) return 1;
    if(!a || !b || Math.min(a.length,b.length)*2/(a.length+b.length)<.82) return 0;
    function matches(x,y) {
        const lengths=new Uint16Array(y.length+1);
        let best=0,endX=0,endY=0;
        for(let i=1;i<=x.length;i++) for(let j=y.length;j>0;j--) {
            lengths[j]=x[i-1]===y[j-1]?lengths[j-1]+1:0;
            if(lengths[j]>best) {best=lengths[j];endX=i;endY=j;}
        }
        return best?best+matches(x.slice(0,endX-best),y.slice(0,endY-best))+matches(x.slice(endX),y.slice(endY)):0;
    }
    return 2*matches(a,b)/(a.length+b.length);
}
export function score(t,title,artist,duration) {
    if(!title || !artist) return -1;
    const a=norm(primary(t.artist)),b=norm(artist);
    if(!a || !b || (!a.includes(b) && !b.includes(a) && similarity(a,b)<.82)) return -1;
    const sim=similarity(norm(cleaned(t.title)),norm(cleaned(title)));
    const delta=duration && t.duration?Math.abs(duration-t.duration):0;
    if(sim<.84 || delta>Math.max(6,t.duration*.035)) return -1;
    return 100*sim-1.5*delta+5*(a===b)+3*(norm(t.title)===norm(title));
}
async function get(url,params,cancel) {
    const query=Object.entries(params).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
    return JSON.parse(text(await download(url+'?'+query,4000000,cancel)));
}
export async function lrclib(t,cancel,request=get) {
    const records=await request('https://lrclib.net/api/search',
        {track_name:cleaned(t.title)||t.title,artist_name:primary(t.artist)},cancel);
    const choices=[];
    for(const r of records) {
        if(!r.syncedLyrics) continue;
        const rank=score(t,r.trackName,r.artistName,r.duration);
        if(rank>=0) choices.push([rank+(r.hasWordSync?4:0),r]);
    }
    for(const [,r] of choices.sort((a,b)=>b[0]-a[0])) {
        const words=r.hasWordSync?lyricsfile(r.lyricsfile):[];
        const rows=words.length?words:parse(r.syncedLyrics);
        if(rows.length) return rows;
    }
    return [];
}
export async function netease(t,cancel,request=get) {
    const api='https://music.163.com/api/';
    const data=await request(api+'search/get/web',{s:primary(t.artist)+' '+cleaned(t.title),type:1,limit:10,offset:0},cancel);
    const choices=[];
    for(const s of data.result?.songs||[]) {
        const rank=score(t,s.name,s.artists.map(a=>a.name).join(', '),s.duration/1000);
        if(rank>=0) choices.push([rank,s.id]);
    }
    for(const [,id] of choices.sort((a,b)=>b[0]-a[0]).slice(0,2)) {
        const result=await request(api+'song/lyric',{id,lv:-1,kv:-1,tv:-1},cancel);
        const rows=parse(result.lrc?.lyric||'');
        if(rows.length) return rows;
    }
    return [];
}
export async function lookup(t,mode,force,cancel) {
    const name=(t.artist+' - '+t.title).replaceAll('/','_');
    const file=(new TextEncoder().encode(name).length<=240?name:t.key)+'.lrc';
    for(const app of ['verseglide','cadence']) {
        try {
            const path=GLib.build_filenamev([GLib.get_user_data_dir(),app,'lyrics',file]);
            const rows=parse(text(await local(path,500000)));
            if(rows.length) return {rows,source:'Local LRC'};
        } catch (_) {}
    }
    if(mode==='Local only') return {rows:[],source:'No local LRC'};
    if(mode==='Auto' && /^\d{1,24}$/.test(t.lyra_id)) {
        try {
            const cli=GLib.get_home_dir()+'/.local/bin/lyra-cli';
            const data=JSON.parse(await command([GLib.file_test(cli,GLib.FileTest.IS_EXECUTABLE)?cli:'lyra-cli','--json','lyrics',t.lyra_id],9000));
            const rows=data.synced?structured(data.lines):[];
            if(rows.length) return {rows,source:'Apple Music'};
        } catch (_) {}
    }
    const suffix=mode==='LRCLIB'?'.lrclib':mode==='NetEase'?'.netease':'';
    const path=cache+'/'+t.key+suffix+'.json';
    if(!force) {
        try {
            const result=JSON.parse(text(await local(path,4000000,30)));
            if(result.rows?.length) return result;
        } catch (_) {}
    }
    let failed=false;
    if(t.artist) for(const [source,provider] of [['LRCLIB',lrclib],['NetEase',netease]]) {
        if(mode!=='Auto' && mode!==source) continue;
        if(cancel.is_cancelled()) break;
        try {
            const rows=await provider(t,cancel);
            if(rows.length) {
                const result={rows,source};
                try {save(path,result);} catch (_) {}
                return result;
            }
        } catch (_) {failed=true;}
    }
    return {rows:[],source:failed?'Lookup unavailable':'No synced lyrics'};
}
