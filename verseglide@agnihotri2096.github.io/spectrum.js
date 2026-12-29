// SPDX-License-Identifier: GPL-3.0-or-later
// Worker only. 64 ms Hann windows with a 16 ms hop. Nothing is recorded.
export const rate=16000;
const size=1024,hop=256,step=hop/rate;
const clamp=x=>Math.max(0,Math.min(1,x));
const window=Float64Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(size-1)));
const cos=Float64Array.from({length:size/2},(_,i)=>Math.cos(2*Math.PI*i/size));
const sin=Float64Array.from({length:size/2},(_,i)=>-Math.sin(2*Math.PI*i/size));
const reverse=Uint16Array.from({length:size},(_,i)=>{
    let j=0;
    for(let n=size;n>1;n>>=1) {j=(j<<1)|(i&1);i>>=1;}
    return j;
});

export class Spectrum {
    constructor() {
        this.real=new Float64Array(size);
        this.imag=new Float64Array(size);
        this.previous=new Float64Array(size/2);
        this.magnitude=new Float64Array(size/2);
    }
    measure(samples) {
        const {real,imag,previous,magnitude}=this;
        imag.fill(0);
        let sum=0;
        for(let i=0;i<size;i++) {
            real[reverse[i]]=samples[i]*window[i];
            sum+=samples[i]**2;
        }
        for(let span=2;span<=size;span*=2) {
            const half=span/2;
            for(let start=0;start<size;start+=span) {
                for(let i=start,k=0;i<start+half;i++,k+=size/span) {
                    const j=i+half;
                    const x=real[j]*cos[k]-imag[j]*sin[k];
                    const y=real[j]*sin[k]+imag[j]*cos[k];
                    real[j]=real[i]-x;imag[j]=imag[i]-y;
                    real[i]+=x;imag[i]+=y;
                }
            }
        }
        let low=0,mid=0,high=0,flux=0;
        for(let i=2;i<size/2;i++) {
            const power=(real[i]**2+imag[i]**2)*16/(size*size);
            const hz=i*rate/size;
            if(hz<200) low+=power;
            else if(hz<2500) mid+=power;
            else high+=power;
            const m=magnitude[i]=Math.sqrt(power);
            flux+=Math.max(0,m-previous[i])*(hz<200?2:hz<2500?1:.45);
            previous[i]=m;
        }
        // A pitched fundamental with several upper harmonics and energy
        // in the speech band is suggestive of a voice, never conclusive.
        let harmonic=0;
        for(let i=5;i<=25;i++) {
            if(magnitude[i]<.003 || magnitude[i]<magnitude[i-1] || magnitude[i]<magnitude[i+1]) continue;
            let hits=0;
            for(let h=2;h<=6;h++) {
                const k=h*i;
                if(Math.max(magnitude[k-1],magnitude[k],magnitude[k+1])>Math.max(.0015,.065*magnitude[i])) hits++;
            }
            harmonic=Math.max(harmonic,hits/5);
        }
        const fraction=mid/(low+mid+high+1e-10);
        const voice=clamp((.62*harmonic+.38*fraction)*Math.min(1,Math.sqrt(mid)*90));
        return {db:10*Math.log10(1e-10+sum/size),low:Math.sqrt(low),mid:Math.sqrt(mid),high:Math.sqrt(high),flux,voice};
    }
}

// Estimate a period by voting over recent onset pairs, including skipped
// beats. Anchor phase to an observed onset and coast only briefly in gaps.
export class BeatClock {
    constructor() {
        this.events=[];
        this.period=0;
        this.anchor=null;
    }
    hit(time) {
        if(time-(this.events.at(-1)??-Infinity)<.16) return;
        this.events=this.events.filter(t=>time-t<7).slice(-19);
        this.events.push(time);
        if(this.period && time-this.anchor>2.5*this.period) this.period=0;
        if(!this.period || this.aligned(time)) this.anchor=time;
        if(this.events.length<4) return;
        let best=0,winner=0;
        for(let bpm=65;bpm<=180;bpm++) {
            const p=60/bpm;
            let score=0,matched=0;
            for(let i=0;i<this.events.length-1;i++) {
                const delta=time-this.events[i],beats=Math.round(delta/p);
                if(!beats) continue;
                const error=Math.abs(delta-beats*p);
                if(error>.052) continue;
                matched++;
                score+=(1-error/.052)*Math.exp(-delta/5)*(beats===1?1.5:1);
            }
            if(matched<3 || matched<(this.events.length-1)*.48) continue;
            if(Math.abs(p-this.period)<.025) score*=1.15;
            if(score>best) {best=score;winner=p;}
        }
        if(winner && best>1.5) {
            if(this.period && Math.abs(this.period-winner)<.025) {
                if(!this.aligned(time)) return;
                this.period=.72*this.period+.28*winner;
            } else this.period=winner;
            this.anchor=time;
        }
    }
    aligned(time) {
        const delta=time-this.anchor;
        return Math.abs(delta-Math.round(delta/this.period)*this.period)<.08;
    }
    snapshot(time) {
        const age=this.anchor===null?Infinity:time-this.anchor;
        if(age>2.5*this.period) this.period=0;
        if(this.events.length && age>2) this.events=[];
        return {beatAt:age<2?this.anchor:null,period:this.period};
    }
}

// Forty logarithmically spaced buckets from the first usable FFT bin to
// Nyquist. Keep at least one distinct FFT bin for each low frequency bar.
const edges=Array.from({length:41},(_,i)=>Math.max(2+i,Math.round(2*256**(i/40))));
export class Analyzer {
    constructor() {
        this.spectrum=new Spectrum();
        this.clock=new BeatClock();
        this.samples=new Float64Array(size);
        this.used=0;
        this.peaks=[.04,.04,.02];
        this.bands=[0,0,0];
        this.bins=new Array(40).fill(0);
        this.flux=.02;
        this.avg=.015;
        this.vocal=0;
        this.frames=0;
        this.profile=[0,0,0];
    }
    // Use sample time rather than the arrival time of individual pipe reads.
    feed(bytes,stamp,emit) {
        const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        for(let i=0;i<bytes.length;i+=2) {
            this.samples[this.used++]=view.getInt16(i,true)/32768;
            if(this.used!==size) continue;
            const time=stamp-(bytes.length-i-2)/(2*rate);
            const data=this.analyze(time);
            if(this.frames%2===0 || data.onset) emit(data);
            this.samples.copyWithin(0,hop);
            this.used=size-hop;
        }
    }
    analyze(time) {
        const {db,low,mid,high,flux,voice}=this.spectrum.measure(this.samples);
        const onset=flux>Math.max(.025,this.flux*2.2) && time-(this.last??-Infinity)>.16;
        this.flux=.94*this.flux+.06*flux;
        if(onset) {
            this.last=time;
            this.clock.hit(time-size/(2*rate));
        }
        this.avg=.98*this.avg+.02*low;
        const kick=clamp((low-1.22*this.avg)/(.016+this.avg));
        this.vocal+=.055*(voice-this.vocal);
        const raw=[low,mid,high];
        for(let i=0;i<3;i++) {
            this.peaks[i]=Math.max(.012,raw[i],this.peaks[i]*.997);
            const target=clamp(raw[i]/this.peaks[i]);
            this.bands[i]+=(target-this.bands[i])*(target>this.bands[i]?.45:.11);
            this.profile[i]+=.008*(raw[i]-this.profile[i]);
        }
        for(let i=0;i<40;i++) {
            let sum=0;
            for(let k=edges[i];k<edges[i+1];k++) sum+=this.spectrum.magnitude[k]**2;
            const target=clamp((10*Math.log10(sum+1e-10)+64)/60);
            this.bins[i]+=(target-this.bins[i])*(target>this.bins[i]?.64:.1);
        }
        this.frames++;
        const [bass,mids,treble]=this.bands;
        const clock=this.clock.snapshot(time);
        const [l,m,h]=this.profile;
        let style='';
        if(this.frames>240 && l+m+h>.01) {
            if(clock.period && clock.period<.54 && l>m*1.15) style='EDM';
            else if(h>m*.44 && m>l) style='Rock';
            else if(clock.period && clock.period>.65 && l>m) style='Hip-hop';
            else if(clock.period && m>l) style='Pop';
            else if(m>l*1.6 && h<m*.14) style='Acoustic';
        }
        return {db,bass,kick,mids,treble,bins:this.bins.map(v=>Math.round(v*255)/255),vocal:this.vocal,onset,style,...clock};
    }
}
