# SPDX-License-Identifier: GPL-3.0-or-later
"""Prepare small, immutable textures off the compositor thread."""
import colorsys
import io
import math
import time
from urllib.parse import urlsplit,unquote
from urllib.request import Request,urlopen

import numpy as np
from PIL import Image,ImageDraw,ImageFilter,ImageOps
from lyrics import CACHE,CLIENT,digest,Path

def cover_image(uri):
    parsed=urlsplit(uri)
    if parsed.scheme=='https':
        with urlopen(Request(uri,headers={'User-Agent':CLIENT}),timeout=6) as f:
            data=f.read(8000000)
    elif parsed.scheme=='file' and parsed.hostname in (None,'localhost'):
        path=Path(unquote(parsed.path))
        if not path.is_file() or path.stat().st_size>8000000: return
        data=path.read_bytes()
    else: return
    pic=Image.open(io.BytesIO(data),formats=['JPEG','PNG','WEBP','AVIF'])
    if pic.width*pic.height>16000000: return
    pic.thumbnail((720,720))
    return ImageOps.fit(pic.convert('RGB'),(512,512))

def palette(pic):
    if pic is None: return .725,.028
    bins=pic.resize((64,64)).quantize(colors=12).convert('RGB').getcolors()
    colors=[]
    for count,rgb in bins:
        h,s,v=colorsys.rgb_to_hsv(*(i/255 for i in rgb))
        colors.append((math.sqrt(count)*s*v,h))
    weight,h=max(colors)
    if weight<1.1: return .64,.92
    alt=max((w,k) for w,k in colors if abs(h-k)>.12 and abs(h-k)<.88) if any(.12<abs(h-k)<.88 for w,k in colors) else (0,0)
    return (h,alt[1] if alt[0]>weight*.23 else (h+.16)%1)

def rgb(h,s,v):
    return np.array(colorsys.hsv_to_rgb(h,s,v))*255

def luminance(col):
    def linear(c):
        v=c/255
        return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
    return sum(w*linear(c) for w,c in zip((.2126,.7152,.0722),col))

def tone(col, target, lighter):
    """Adjust only brightness toward white or black, keeping the original hue."""
    if (luminance(col)>=target)==lighter:
        return col
    lo,hi=0.,1.
    end=255 if lighter else 0
    for _ in range(10):
        mid=(lo+hi)/2
        trial=tuple(round(c+(end-c)*mid) for c in col)
        if (luminance(trial)>=target)==lighter:
            hi=mid
        else:
            lo=mid
    return tuple(round(c+(end-c)*hi) for c in col)

def shade(col, level):
    return tone(col,level,luminance(col)<level)

def album_themes(pic):
    """Return twelve coordinated sets of edge, centre, text and two accents."""
    if pic is None:
        return []
    sample=pic.convert('RGB').resize((96,96))
    colors=sample.quantize(colors=24).convert('RGB').getcolors()
    colors=sorted(colors,reverse=True)
    dominant=colors[0][1]
    candidates=[(n,c) for n,c in colors if n>=46]
    swatches=[dominant]
    # Keep small but vivid details such as type or a coloured stripe.
    while len(swatches)<6:
        scores=[]
        for n,c in candidates:
            distance=min(math.dist(c,s) for s in swatches)
            if distance>48:
                scores.append((distance*n**.30*(1+(max(c)-min(c))/200),c))
        if not scores: break
        swatches.append(max(scores)[1])
    def chroma(c):
        return max(c)-min(c)
    accents=sorted(swatches,key=chroma,reverse=True)
    vivid=[c for c in accents if chroma(c)>=max(16,chroma(accents[0])*.32)] or accents
    bright=max(swatches,key=luminance)
    dark=min(swatches,key=luminance)
    def at(seq,i):
        return seq[i%len(seq)]
    result=[]
    levels=[.034,.086,.06,.091,.025,.07,.046,.097,.054,.082,.019,.075]
    for i in range(12):
        # Trade ink and paper more often for light covers.
        light=(i%4==0 if luminance(dominant)>.54 else i%6==3)
        base=at(swatches,i) if i%2==0 else at(vivid,i//2)
        edge=at(swatches,i//3) if i%3 else dominant
        if light:
            bg=[shade(edge,.57+.012*i),shade(base,.77+.013*i)]
            ink=dark
            limit=(min(map(luminance,bg))+.05)/4.6-.05
        else:
            bg=[shade(edge,.003+.0014*i),shade(base,levels[i])]
            ink=bright
            limit=4.6*(max(map(luminance,bg))+.05)-.05
        # Preserve true cover colours whenever they already have enough contrast.
        primary=at(vivid,i)
        secondary=at(vivid,i+1)
        text=tone(ink,.014 if light else .86,not light)
        emphasis=tone(primary,limit,not light)
        detail=tone(secondary,limit,not light)
        if math.dist(text,emphasis)<45:
            emphasis=shade(primary,limit+(-.004 if light else .018))
        if math.dist(detail,emphasis)<45:
            detail=tone(secondary,(limit+(.014 if light else .86))/2,not light)
            if math.dist(detail,emphasis)<35:
                detail=text
        result.append(['%02x%02x%02x'%c for c in [*bg,text,emphasis,detail]])
    return result

def prepare(uri,mode,invert):
    directory=CACHE/'art'
    directory.mkdir(mode=0o700,parents=True,exist_ok=True)
    key=digest(str((uri,mode,invert,4)))
    base=directory/(key+'.jpg')
    cover=directory/(key+'-cover.jpg')
    glow=directory/(key+'-light.png')
    meta=directory/(key+'.txt')
    def result():
        themes=[]
        if cover.exists():
            with Image.open(cover) as cached:
                themes=album_themes(cached)
        return dict(themes=themes,bg=base.as_uri(),glow=glow.as_uri(),cover=cover.as_uri() if cover.exists() else '',accent=meta.read_text(),retry=bool(uri and not cover.exists()))
    if meta.exists() and base.exists() and glow.exists() and (not uri or cover.exists()): return result()
    pic=None
    if uri:
        try: pic=cover_image(uri)
        except Exception: pass
    if pic: pic.save(cover,quality=91)
    h,k=palette(pic)
    accent=rgb(k,.48,1) if not invert else rgb(h,.72,.42)
    w,H=720,450
    y,x=np.mgrid[0:H,0:w].astype('float32')
    x/=w; y/=H
    def pool(a,b,c,d,t=0):
        return np.exp(-(((x-a)/c)**2+((y-b+t*(x-a))/d)**2))[:,:,None]
    arr=np.full((H,w,3),[12.,12.,21.])
    arr+=pool(.78,.02,.62,.46,.42)*rgb(h,.69,.52)
    arr+=pool(.95,.73,.42,.26,.68)*rgb(k,.77,.55)
    arr+=pool(.01,.63,.49,.38,-.36)*rgb(h,.78,.31)
    if mode in ('Album drift','Blurred art') and pic:
        blur=ImageOps.fit(pic,(w,H)).filter(ImageFilter.GaussianBlur(45))
        arr=arr*.65+np.asarray(blur)*.34
    arr*=1-.37*pool(.47,.48,.42,.36)-.45*pool(.5,1,1,.24)
    grain=np.random.default_rng(42).normal(0,2.1,(H,w,1))
    bg=Image.fromarray(np.clip(arr+grain,0,255).astype('uint8')).resize((1440,900),Image.Resampling.BICUBIC)
    pen=ImageDraw.Draw(bg,'RGBA')
    for i in range(18):
        r=330+i*8+i*i*.34
        pen.ellipse((1300-r,65-r,1300+r,65+r),outline=(255,255,255,10),width=1)
    if invert: bg=ImageOps.invert(bg)
    bg.save(base,quality=92)
    a=np.zeros((H,w,4),dtype=np.uint8)
    a[:,:,:3]=rgb(k,.69,.93 if not invert else .3)
    a[:,:,3]=(pool(.5,.5,.196,.23)*200).astype('uint8')[:,:,0]
    Image.fromarray(a).save(glow)
    meta.write_text('#%02x%02x%02x'%tuple(int(v) for v in accent))
    for file in directory.iterdir():
        if file.suffix in ('.txt','.jpg','.png') and time.time()-file.stat().st_mtime>14*86400:
            file.unlink(missing_ok=True)
    return result()
