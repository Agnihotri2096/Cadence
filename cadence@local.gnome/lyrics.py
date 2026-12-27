# SPDX-License-Identifier: GPL-3.0-or-later
"""Fetch, match and normalize synchronized lyrics. Times are in seconds."""
import hashlib
import json
import subprocess
import shutil
import os
import re
import time
import unicodedata
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

CACHE = Path(os.getenv("XDG_CACHE_HOME") or Path.home()/".cache")/"cadence"
LOCAL = Path(os.getenv("XDG_DATA_HOME") or Path.home()/".local/share")/"cadence"/"lyrics"
STAMP = r"(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?"
TAG = re.compile(r"\[" + STAMP + r"\]")
WORD = re.compile("<" + STAMP + ">")
HEAD = re.compile(r"^\[?(chorus|hook|verse|bridge|intro|outro|drop|refrain|pre-chorus)(?:\b.*)?\]$", re.I)
CLIENT = "CadenceGNOME/1.0 (Linux desktop lyrics)"

def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()[:32]

def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    tmp = path.with_suffix(f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False))
    tmp.replace(path)

def cleaned(s):
    return re.sub(r"\s*[\[(](?:feat\.?|ft\.?|with |official|lyrics?|audio|visuali[sz]er|video|music video|prod\.).*?[\])]", "", s, flags=re.I).strip()

def norm(s):
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC",s).casefold())

def primary(s):
    return re.split(r"\s*(?:,| & | feat\.? | ft\.? | x )\s*",re.sub(" - Topic$", "", s, flags=re.I),maxsplit=1,flags=re.I)[0]

def seconds(m):
    a,b,c = m.groups()
    return int(a)*60+int(b)+float("0."+(c or '0'))

def parse(lrc):
    offset = re.search(r'\[offset:\s*([+-]?\d{1,8})\]',lrc,re.I)
    shift = -int(offset[1])/1000 if offset else 0
    rows, section = [], ""
    for line in lrc.splitlines()[:3000]:
        tags = list(TAG.finditer(line))
        body = TAG.sub("",line).strip()[:600]
        header = HEAD.match(body)
        if header:
            section = header[1].lower()
            continue
        if not tags:
            continue
        for tag in tags[:20]:
            t = seconds(tag)+shift
            marks = list(WORD.finditer(body))
            words = []
            if marks:
                for k,m in enumerate(marks):
                    part = body[m.end():marks[k+1].start() if k+1<len(marks) else None].strip()
                    if part:
                        words.append([round(seconds(m)+shift+seconds(tag)-seconds(tags[0]),3),part])
            phrase = WORD.sub("",body).strip()
            if not phrase or len(words)>80 or norm(''.join(w[1] for w in words))!=norm(phrase):
                words = []
            rows.append([round(t,3),phrase,words,section])
    return arrange(rows)

def arrange(rows):
    rows.sort(key=lambda r:r[0])
    unique = {}
    for row in rows:
        if row[0] not in unique or not unique[row[0]][1]:
            unique[row[0]]=row
    rows = list(unique.values())[:1600]
    counts = Counter(norm(r[1]) for r in rows if len(r[1])>5)
    for i,row in enumerate(rows):
        if row[3] in ('hook','refrain'):
            row[3]='chorus'
        if not row[3]:
            if counts[norm(row[1])]>=2:
                row[3]='chorus'
            elif i and row[0]-rows[i-1][0]>7:
                row[3]='drop'
            elif len(rows)*.65<i<len(rows)*.8 and any(r[3]=='chorus' for r in rows[:i]):
                row[3]='bridge'
            else:
                row[3]='verse'
    return rows if sum(bool(r[1]) for r in rows)>=2 else []

def structured(lines):
    """Lyra JSON and Lyricsfile use absolute milliseconds for lines and words."""
    rows=[]
    for line in lines[:1600]:
        if not isinstance(line,dict) or not isinstance(line.get("start_ms"),int): continue
        t=line["start_ms"]/1000
        text=str(line.get("text") or "").strip()[:600]
        words=[]
        for w in (line.get("words") or [])[:80]:
            if not isinstance(w,dict) or not isinstance(w.get("start_ms"),int): continue
            word=str(w.get("text") or "").strip()[:200]
            if word: words.append([w["start_ms"]/1000,word])
        if norm(''.join(w[1] for w in words))!=norm(text): words=[]
        rows.append([t,text,words,''])
    return arrange(rows)

def apple(track):
    ident=track.get('lyra_id','')
    if not re.fullmatch(r'[0-9]{1,24}',ident): return []
    cli=Path.home()/'.local/bin/lyra-cli'
    if not cli.is_file(): cli=shutil.which('lyra-cli')
    if not cli: return []
    data=json.loads(subprocess.check_output([str(cli),'--json','lyrics',ident],
                    stdin=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=9))
    return structured(data['lines']) if data.get('synced') else []

def lyricsfile(raw):
    if not raw or len(raw)>700000: return []
    try:
        if isinstance(raw,dict): data=raw
        else:
            try:
                import yaml
                data=yaml.safe_load(raw)
            except ImportError:
                result=subprocess.run(['/usr/bin/ruby','-ryaml','-rjson','-e',
                    'puts JSON.generate(YAML.safe_load(STDIN.read, aliases: false))'],
                    input=raw.encode(),stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                    timeout=2,check=True)
                data=json.loads(result.stdout)
        return structured(data['lines'])
    except Exception:
        return []

def get(url, params):
    req = Request(url+"?"+urlencode(params),headers={"User-Agent":CLIENT,"Lrclib-Client":CLIENT,"Accept":"application/json"})
    with urlopen(req,timeout=5) as f:
        return json.loads(f.read(4_000_000))

def score(track,title,artist,duration):
    if not title or not artist: return -1
    a,b = norm(primary(track["artist"])), norm(artist)
    if not a or not b or (a not in b and b not in a and SequenceMatcher(None,a,b).ratio()<.82): return -1
    sim = SequenceMatcher(None,norm(cleaned(track["title"])),norm(cleaned(title))).ratio()
    delta = abs(duration-track['duration']) if duration and track['duration'] else 0
    if sim<.84 or delta>max(6,track['duration']*.035): return -1
    return 100*sim-delta*1.5+5*(a==b)+3*(norm(track['title'])==norm(title))

def lrclib(track):
    title = cleaned(track['title']) or track['title']
    artist = primary(track['artist'])
    results = get('https://lrclib.net/api/search',dict(track_name=title, artist_name=artist))
    choices = []
    for r in results:
        if not r.get('syncedLyrics'): continue
        rank = score(track,r.get("trackName"),r.get("artistName"),r.get("duration"))
        if rank>=0:
            choices.append((rank+4*bool(r.get('hasWordSync')),r))
    for _,record in sorted(choices,key=lambda r:r[0],reverse=True):
        if record.get("hasWordSync"):
            rows=lyricsfile(record.get("lyricsfile"))
            if rows: return rows
        rows = parse(record["syncedLyrics"])
        if rows:
            return rows
    return []

def netease(track):
    query = primary(track['artist'])+" "+cleaned(track['title'])
    data = get("https://music.163.com/api/search/get/web",dict(s=query,type=1,limit=10,offset=0))
    songs = data.get("result",{}).get("songs",[])
    choices = []
    for song in songs:
        artists = ', '.join(a["name"] for a in song['artists'])
        rank = score(track,song['name'],artists,song.get('duration',0)/1000)
        if rank>=0: choices.append((rank,song['id']))
    for _,ident in sorted(choices,reverse=True)[:2]:
        data = get("https://music.163.com/api/song/lyric",dict(id=ident,lv=-1,kv=-1,tv=-1))
        rows = parse((data.get("lrc") or {}).get("lyric",""))
        if rows: return rows
    return []

def lookup(track,force=False,mode='Auto'):
    key = track['key']
    name = (track['artist']+' - '+track['title']).replace('/','_')
    local = LOCAL/(name+'.lrc' if len(name.encode())<=240 else key+'.lrc')
    if local.is_file():
        rows = parse(local.read_bytes()[:500000].decode('utf-8-sig',errors='replace'))
        if rows: return dict(rows=rows, source='Local LRC')
    if mode=='Local only': return dict(rows=[],source='No local LRC')
    if mode=='Auto' and track.get('lyra_id'):
        try:
            rows=apple(track)
            if rows: return dict(rows=rows,source='Apple Music')
        except (ValueError,TypeError,AttributeError,KeyError,OSError,subprocess.SubprocessError):
            pass
    suffix = {'LRCLIB':'.lrclib','NetEase':'.netease'}.get(mode,'')
    path = CACHE/(key+suffix+'.json')
    if not force and path.exists() and time.time()-path.stat().st_mtime<30*86400:
        try: return json.loads(path.read_text())
        except (ValueError,OSError): pass
    error = False
    if track['artist']:
        for source,provider in (('LRCLIB',lrclib),('NetEase',netease)):
            if mode not in ('Auto',source): continue
            try:
                rows = provider(track)
                if rows:
                    result=dict(rows=rows,source=source)
                    save(path,result)
                    return result
            except Exception:
                error=True
    return dict(rows=[],source='Lookup unavailable' if error else 'No synced lyrics')
