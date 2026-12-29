// SPDX-License-Identifier: GPL-3.0-or-later
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GdkPixbuf from 'gi://GdkPixbuf';
import {cache,download,local,digest,save,text} from './io.js';

const {Pixbuf,InterpType}=GdkPixbuf;
const scale=(pic,w,h)=>pic.scale_simple(w,h,InterpType.BILINEAR);
const chroma=c=>Math.max(...c)-Math.min(...c);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const hex=c=>c.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
const at=(seq,i)=>seq[Math.floor(i)%seq.length];
export function luminance(c) {
    return c.reduce((sum,v,i)=>{
        v/=255;
        return sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    },0);
}
function tone(c,target,lighter) {
    if((luminance(c)>=target)===lighter) return c;
    const mix=f=>c.map(v=>Math.round(v+((lighter?255:0)-v)*f));
    let lo=0,hi=1;
    for(let j=0;j<10;j++) {
        const mid=(lo+hi)/2;
        if((luminance(mix(mid))>=target)===lighter) hi=mid;
        else lo=mid;
    }
    return mix(hi);
}
const shade=(c,v)=>tone(c,v,luminance(c)<v);
export function themes(colors) {
    if(!colors.length) return [];
    const dominant=colors[0].rgb;
    const swatches=[dominant];
    while(swatches.length<6) {
        let best=0,next;
        for(const {count,rgb} of colors) {
            if(count<46) continue;
            const d=Math.min(...swatches.map(c=>distance(c,rgb)));
            const score=d*count**.30*(1+chroma(rgb)/200);
            if(d>48 && score>best) {best=score;next=rgb;}
        }
        if(!next) break;
        swatches.push(next);
    }
    const accents=swatches.slice().sort((a,b)=>chroma(b)-chroma(a));
    let vivid=accents.filter(c=>chroma(c)>=Math.max(16,chroma(accents[0])*.32));
    if(!vivid.length) vivid=accents;
    const sorted=swatches.slice().sort((a,b)=>luminance(a)-luminance(b));
    return [.034,.086,.06,.091,.025,.07,.046,.097,.054,.082,.019,.075].map((level,i)=>{
        const light=luminance(dominant)>.54?i%4===0:i%6===3;
        const base=i%2?at(vivid,i/2):at(swatches,i);
        const edge=i%3?at(swatches,i/3):dominant;
        const bg=light?[shade(edge,.57+.012*i),shade(base,.77+.013*i)]:
            [shade(edge,.003+.0014*i),shade(base,level)];
        const limit=light?(Math.min(...bg.map(luminance))+.05)/4.6-.05:
            4.6*(Math.max(...bg.map(luminance))+.05)-.05;
        const primary=at(vivid,i),secondary=at(vivid,i+1);
        const ink=tone(light?sorted[0]:sorted.at(-1),light?.014:.86,!light);
        let emphasis=tone(primary,limit,!light),detail=tone(secondary,limit,!light);
        if(distance(ink,emphasis)<45) emphasis=shade(primary,limit+(light?-.004:.018));
        if(distance(detail,emphasis)<45) {
            detail=tone(secondary,(limit+(light?.014:.86))/2,!light);
            if(distance(detail,emphasis)<35) detail=ink;
        }
        return [...bg,ink,emphasis,detail].map(hex);
    });
}
function histogram(pic) {
    if(!pic) return [];
    const small=scale(pic,96,96),pixels=small.get_pixels(),bins=new Map();
    for(let i=0;i<pixels.length;i+=small.n_channels) {
        const key=(pixels[i]>>5)*64+(pixels[i+1]>>5)*8+(pixels[i+2]>>5);
        if(!bins.has(key)) bins.set(key,{count:0,rgb:[0,0,0]});
        const bin=bins.get(key);
        bin.count++;
        for(let j=0;j<3;j++) bin.rgb[j]+=pixels[i+j];
    }
    for(const bin of bins.values()) bin.rgb=bin.rgb.map(x=>Math.round(x/bin.count));
    return [...bins.values()].sort((a,b)=>b.count-a.count);
}
function palette(colors) {
    if(!colors.length) return [.725,.028];
    const hues=colors.map(({rgb,count})=>{
        const [r,g,b]=rgb,d=chroma(rgb)||1,m=Math.max(...rgb);
        const hue=((m===r?(g-b)/d:m===g?2+(b-r)/d:4+(r-g)/d)+6)%6/6;
        return {hue,weight:Math.sqrt(count)*chroma(rgb)/255};
    }).sort((a,b)=>b.weight-a.weight);
    const {weight,hue}=hues[0];
    if(weight<1.65) return [.64,.92];
    const alt=hues.find(c=>Math.abs(hue-c.hue)>.12 && Math.abs(hue-c.hue)<.88);
    return [hue,alt?.weight>weight*.23?alt.hue:(hue+.16)%1];
}
function rgb(h,s,v) {
    return [5,3,1].map(n=>{
        const k=(n+h*6)%6;
        return 255*v*(1-s*Math.max(0,Math.min(k,4-k,1)));
    });
}
async function cover(uri,cancel) {
    let bytes;
    if(uri.startsWith('https://')) bytes=await download(uri,8000000,cancel);
    else {
        const [path,host]=GLib.filename_from_uri(uri);
        if(host && host!=='localhost') return null;
        bytes=await local(path,8000000);
    }
    const ascii=(i,n)=>String.fromCharCode(...bytes.slice(i,i+n));
    if(!(bytes[0]===255 && bytes[1]===216 || ascii(1,3)==='PNG' ||
        ascii(8,4)==='WEBP' || ascii(4,4)==='ftyp' && /avif|avis/.test(ascii(8,28)))) return null;
    const stream=Gio.MemoryInputStream.new_from_bytes(new GLib.Bytes(bytes));
    const pic=Pixbuf.new_from_stream_at_scale(stream,720,720,true,cancel);
    const size=Math.min(pic.width,pic.height);
    return scale(pic.new_subpixbuf(Math.floor((pic.width-size)/2),Math.floor((pic.height-size)/2),size,size),512,512);
}
function textures(pic,h,k,mode,invert,base,glow) {
    const w=720,H=450;
    const image=new Uint8Array(w*H*3),light=new Uint8Array(w*H*4);
    // Repeated reduction and bilinear enlargement approximate the wide blur.
    const blur=pic && ['Album drift','Blurred art'].includes(mode)?
        scale(scale(pic.new_subpixbuf(0,96,512,320),9,6),w,H):null;
    const pixels=blur?.get_pixels(),channels=blur?.n_channels;
    const a=rgb(h,.69,.52),b=rgb(k,.77,.55),c=rgb(h,.78,.31),lamp=rgb(k,.69,invert?.3:.93);
    const pool=(x,y)=>Math.exp(-x*x-y*y);
    let seed=42;
    for(let i=0;i<w*H;i++) {
        const x=i%w/w,y=Math.floor(i/w)/H;
        const p=pool((x-.78)/.62,(y-.02+.42*(x-.78))/.46);
        const q=pool((x-.95)/.42,(y-.73+.68*(x-.95))/.26);
        const r=pool((x-.01)/.49,(y-.63-.36*(x-.01))/.38);
        const dim=1-.37*pool((x-.47)/.42,(y-.48)/.36)-.45*pool(x-.5,(y-1)/.24);
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const grain=seed/4294967296*7-3.5;
        for(let j=0;j<3;j++) {
            let v=(j===2?21:12)+p*a[j]+q*b[j]+r*c[j];
            if(pixels) v=v*.65+pixels[i*channels+j]*.34;
            v=Math.min(255,Math.max(0,v*dim+grain));
            image[i*3+j]=invert?255-v:v;
            light[i*4+j]=lamp[j];
        }
        light[i*4+3]=200*pool((x-.5)/.196,(y-.5)/.23);
    }
    for(let i=0;i<18;i++) {
        const radius=(330+i*8+i*i*.34)/2;
        for(let x=0;x<w;x++) {
            const dy=Math.sqrt(radius**2-(x-650)**2);
            for(const y of [Math.round(32+dy),Math.round(32-dy)]) if(y>=0 && y<H)
                for(let j=(y*w+x)*3;j<(y*w+x)*3+3;j++) image[j]=image[j]*.96+(invert?0:10);
        }
    }
    const pix=(bytes,alpha)=>Pixbuf.new_from_bytes(new GLib.Bytes(bytes),GdkPixbuf.Colorspace.RGB,alpha,8,w,H,w*(alpha?4:3));
    scale(pix(image,false),1440,900).savev(base,'jpeg',['quality'],['92']);
    pix(light,true).savev(glow,'png',[],[]);
}
function prune(dir) {
    const files=Gio.File.new_for_path(dir).enumerate_children('standard::name,time::modified',Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,null);
    try {
        let info;
        while((info=files.next_file(null))) {
            if(/^[a-f0-9]{32}(-light|-cover)?\.(jpg|png|json|txt)$/.test(info.get_name()) &&
               Date.now()/1000-info.get_modification_date_time().to_unix()>14*86400)
                files.get_child(info).delete(null);
        }
    } finally {files.close(null);}
}
// An original, offline cover for the panel demo.
function demoCover() {
    const colors=[[23,8,66],[90,46,237],[100,235,253],[255,231,174],
        [255,109,54],[233,16,111],[57,6,81],[23,8,66]];
    const pixels=new Uint8Array(512*512*3);
    for(let y=0;y<512;y++) for(let x=0;x<512;x++) {
        const u=x/512,v=y/512;
        const wave=1.45*u+v+.25*Math.sin(7*u-4*v)+.22*Math.sin(6*v+3*u);
        const t=(wave+3)%1*7;
        const n=Math.floor(t),f=t-n;
        for(let c=0;c<3;c++) pixels[3*(512*y+x)+c]=colors[n][c]*(1-f)+colors[n+1][c]*f;
    }
    return Pixbuf.new_from_bytes(new GLib.Bytes(pixels),GdkPixbuf.Colorspace.RGB,false,8,512,512,1536);
}
export async function prepare(uri,mode,invert,cancel,demo=false) {
    if(demo) uri='verseglide:demo-1';
    const dir=cache+'/art';
    GLib.mkdir_with_parents(dir,0o700);
    const path=dir+'/'+digest(JSON.stringify([uri,mode,invert,5]));
    const base=path+'.jpg',glow=path+'-light.png',thumb=path+'-cover.png',meta=path+'.json';
    const exists=p=>GLib.file_test(p,GLib.FileTest.IS_REGULAR);
    const result=data=>({...data,bg:GLib.filename_to_uri(base,null),glow:GLib.filename_to_uri(glow,null),
        cover:uri && exists(thumb)?GLib.filename_to_uri(thumb,null):''});
    if(exists(base) && exists(glow) && (!uri || exists(thumb))) {
        try {return result(JSON.parse(text(await local(meta,20000,14))));} catch (_) {}
    }
    try {prune(dir);} catch (_) {}
    let pic=null;
    if(uri) {
        try {pic=demo?demoCover():await cover(uri,cancel);} catch (_) {}
    }
    if(cancel.is_cancelled()) return null;
    if(pic) pic.savev(thumb,'png',[],[]);
    const colors=histogram(pic),[h,k]=palette(colors);
    textures(pic,h,k,mode,invert,base,glow);
    const data={themes:demo?[]:themes(colors),accent:'#'+hex(invert?rgb(h,.72,.42):rgb(k,.48,1)),retry:Boolean(uri && !pic)};
    save(meta,data);
    return result(data);
}
