#!/usr/bin/python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Cadence bridge. Only JSON events go to stdout. No microphone or audio files."""
import json
import os
import queue
import re
import select
import subprocess
import sys
import threading
import time
from urllib.parse import urlsplit

from gi.repository import Gio, GLib
from lyrics import digest, lookup, parse
from art import prepare, np

PREFIX='org.mpris.MediaPlayer2.'
PLAYER='org.mpris.MediaPlayer2.Player'
DEMO=parse("""[00:00.00]In the quiet hours
[00:04.00]We chase the light
[00:08.00]Tell me a secret
[00:12.00]Turn up the sky
[00:16.00]Let the colour spill
[00:20.00]Play it again
[00:24.00]Again and again
[00:28.00]Turn up the sky""")

def send(**payload):
    try: print(json.dumps(payload,ensure_ascii=False,separators=(',',':')),flush=True)
    except BrokenPipeError: os._exit(0)

def track_of(name,props,mode):
    m=props.get('Metadata',{})
    title=str(m.get('xesam:title','')).strip()[:240]
    artist=', '.join(m.get('xesam:artist',[]))[:200].strip()
    host=(urlsplit(m.get('xesam:url','')).hostname or '').rstrip('.')
    p=name.lower()
    lyra=p.startswith('lyra')
    yt=host=='music.youtube.com' or p.startswith(('pear','youtube_music','youtube-music','youtubemusic','ytmusic'))
    if host!='music.youtube.com' and (host in ('youtu.be','youtube.com','youtube-nocookie.com') or
            host.endswith(('.youtube.com','.youtu.be','.youtube-nocookie.com'))):
        return
    if not title or (mode=='Lyra' and not lyra) or (mode=='YouTube Music' and not yt): return
    if mode=='Auto' and not (lyra or yt or p.startswith(('spotify','rhythmbox','lollypop','amberol','cider','strawberry'))): return
    if yt:
        artist=re.sub(' - Topic$','',artist,flags=re.I)
        if ' - ' in title and (not artist or title.split(' - ')[0].casefold()==artist.casefold()):
            artist,title=title.split(' - ',1)
    length=max(0,int(m.get('mpris:length') or 0)/1e6)
    key=digest('\n'.join((artist,title,str(round(length)))))
    lyra_id=m.get('mpris:trackid','').split('/')[-1] if lyra else ''
    return dict(key=key,title=title,artist=artist,duration=length,lyra_id=lyra_id,art=str(m.get('mpris:artUrl',''))[:4096],
                player='Lyra' if lyra else 'YouTube Music' if yt else name.split('.')[0],
                playing=props.get('PlaybackStatus')=='Playing',pos=props.get('Position',0)/1e6,
                rate=float(props.get('Rate',1)),stamp=time.monotonic())

class Players:
    def __init__(self):
        self.bus=Gio.bus_get_sync(Gio.BusType.SESSION,None)
        self.recent={}
        self.prev={}
    def watch(self):
        # Wake select on media events even if the desktop has no active player.
        read,write=os.pipe2(os.O_NONBLOCK|os.O_CLOEXEC)
        def wake(bus,sender,path,interface,signal,params,*unused):
            if signal=='NameOwnerChanged' and not params.unpack()[0].startswith(PREFIX): return
            if signal=='PropertiesChanged':
                _,changed,invalid=params.unpack()
                if not {'PlaybackStatus','Metadata'}.intersection(changed.keys() | set(invalid)): return
            try: os.write(write,b'x')
            except BlockingIOError: pass
        self.bus.signal_subscribe(None,'org.freedesktop.DBus.Properties','PropertiesChanged',
            '/org/mpris/MediaPlayer2',PLAYER,Gio.DBusSignalFlags.NONE,wake)
        self.bus.signal_subscribe('org.freedesktop.DBus','org.freedesktop.DBus','NameOwnerChanged',
            '/org/freedesktop/DBus',None,Gio.DBusSignalFlags.NONE,wake)
        self.loop=GLib.MainLoop()
        threading.Thread(target=self.loop.run,daemon=True).start()
        return read
    def current(self,mode):
        names=self.bus.call_sync('org.freedesktop.DBus','/org/freedesktop/DBus','org.freedesktop.DBus','ListNames',None,None,0,800,None).unpack()[0]
        seen={}
        for name in names:
            if not name.startswith(PREFIX) or name.endswith('playerctld'): continue
            try:
                props=self.bus.call_sync(name,'/org/mpris/MediaPlayer2','org.freedesktop.DBus.Properties',
                       'GetAll',GLib.Variant('(s)',(PLAYER,)),None,Gio.DBusCallFlags.NO_AUTO_START,450,None).unpack()[0]
                if props.get('PlaybackStatus')=='Stopped': continue
                t=track_of(name[len(PREFIX):],props,mode)
                if not t: continue
                old=self.prev.get(name,{})
                if t['playing'] and (not old.get('playing') or t['key']!=old.get('key')):
                    self.recent[name]=int(t['stamp']*2)
                if 'Position' not in props and old.get('key')==t['key']:
                    t['pos']=old['pos']+((t['stamp']-old['stamp'])*old['rate'] if old['playing'] else 0)
                seen[name]=t
            except (GLib.Error,TypeError,ValueError,AttributeError): pass
        self.prev=seen
        if seen:
            winner=max(seen,key=lambda n:(seen[n]['playing'],self.recent.get(n,0),seen[n]['player']=='Lyra'))
            return seen[winner]

class Pulse:
    """Read only the default *output monitor*, converting chunks to low-band energy."""
    def __init__(self):
        self.proc=None
        self.retry=self.check=0
        self.samples=b''
        self.avg=.015
    def stop(self):
        if self.proc:
            self.proc.terminate()
            try: self.proc.wait(.3)
            except subprocess.TimeoutExpired: self.proc.kill(); self.proc.wait()
            self.proc.stdout.close()
            self.proc=None
        self.samples=b''
    def tick(self,enabled,now):
        if not enabled:
            self.stop()
            return
        if self.proc and (self.proc.poll()!=None or now-self.last>3): self.stop()
        if now>=self.check or (not self.proc and now>=self.retry):
            self.check=now+5
            self.retry=now+2
            try:
                sink=subprocess.check_output(['pactl','get-default-sink'],text=True,stderr=subprocess.DEVNULL,timeout=.6).strip()
                if not sink: return
                if self.proc and sink!=self.sink: self.stop()
                if not self.proc:
                    self.sink=sink
                    self.proc=subprocess.Popen(['parec','--device='+sink+'.monitor','--raw','--channels=1','--rate=8000',
                        '--format=s16le','--latency-msec=45','--client-name=Cadence'],stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
                    os.set_blocking(self.proc.stdout.fileno(),False)
                    self.last=now
            except (OSError,subprocess.SubprocessError): return
        if not self.proc: return
        data=self.proc.stdout.read(8192)
        if not data: return
        self.last=now
        self.samples+=data
        if len(self.samples)<768: return
        signal=np.frombuffer(self.samples[-768:],dtype='<i2').astype('float32')/32768
        self.samples=b''
        bands=abs(np.fft.rfft(signal*np.hanning(384)))/96
        low=float(np.linalg.norm(bands[2:9]))
        self.avg=.94*self.avg+.06*low
        bass=min(1,low/(.012+1.95*self.avg))
        kick=min(1,max(0,(low-self.avg*1.22)/(.016+self.avg)))
        send(bass=round(bass,3),kick=round(kick,3))

def main():
    options=json.loads(sys.argv[1]) if len(sys.argv)>1 else {}
    demo=options.get('demo',False)
    players=None if demo else Players()
    sleep_idle=options.get('sleepIdle',True)
    events=players.watch() if players else None
    inputs=[sys.stdin,events] if players else [sys.stdin]
    pulse=Pulse()
    inbox=queue.Queue()
    active=True
    state=None
    started=time.monotonic()
    next_poll=0
    jobs={}
    def start(kind,fn,*args):
        job=object()
        jobs[kind]=job
        def run():
            try: inbox.put((kind,job,fn(*args)))
            except Exception: inbox.put((kind,job,None))
        threading.Thread(target=run,daemon=True).start()
    def artwork(t):
        start('art',prepare,t.get('art',''),options.get('background','Album drift'),options.get('invert',False))
    def find(t,force=False):
        if demo: send(rows=DEMO,source="Demo")
        else: start('lyrics',lookup,t,force,options.get('provider','Auto'))
    retry=art_retry=float('inf')
    failures=0
    try:
        while True:
            idle=sleep_idle and state is not None and not state['playing']
            delay=max(0,next_poll-time.monotonic()) if idle else (.025 if state and state.get('playing') and active else .18)
            ready=select.select(inputs,[],[],delay)[0]
            if events in ready:
                os.read(events,65536)
                if idle or not active: next_poll=0
            if sys.stdin in ready:
                command=sys.stdin.readline()
                if not command: break
                if command.strip()=='reload' and state and state.get('key'): find(state,True)
                if command.strip() in ('show','hide'):
                    active=command.strip()=='show'
                    if active: next_poll=0
            now=time.monotonic()
            if now>=next_poll:
                next_poll=now+(.55 if active else 2)
                if demo:
                    t=dict(key='demo',player='Cadence',title='Afterglow',artist='Cadence • Motion study',duration=32,
                           pos=(now-started)%32,stamp=now,playing=True,rate=1,art='')
                else: t=players.current(options.get('player','Auto'))
                if sleep_idle and (not t or not t['playing']):
                    t=None
                    next_poll=now+15
                t=t or dict(key='',player='',title='',artist='',duration=0,pos=0,stamp=now,playing=False,rate=1,art='')
                if state is None or state['key']!=t['key'] or state['player']!=t['player']:
                    jobs.clear()
                    failures=0
                    retry=art_retry=float('inf')
                    send(track=t)
                    if t['playing'] or not sleep_idle: artwork(t)
                    if t['key'] and t['playing']: find(t)
                else:
                    if state['art']!=t['art']: artwork(t)
                    if t['playing'] and not state['playing'] and 'lyrics' not in jobs: find(t)
                    if t['key']: send(clock={k:t[k] for k in ('stamp','pos','playing','rate','player','duration')})
                state=t
            while not inbox.empty():
                kind,job,result=inbox.get()
                if jobs.get(kind)!=job: continue
                if kind=='lyrics':
                    result=result or dict(rows=[],source='Lookup unavailable')
                    if not result['rows']:
                        failures+=1
                        retry=now+(min(150,12*2**min(failures-1,4)) if result['source']=='Lookup unavailable' else 300)
                    else: retry=float('inf')
                    send(**result)
                elif result:
                    send(art=result)
                    art_retry=now+60 if result['retry'] else float('inf')
            if state['playing'] and now>=retry:
                retry=float('inf')
                find(state)
            if now>=art_retry:
                art_retry=float('inf')
                artwork(state)
            if demo and active:
                send(bass=round(.85*np.exp(-((now-started)%.5)*6),3),kick=0)
            else: pulse.tick(active and state['playing'] and options.get('audio',True),now)
    finally:
        pulse.stop()
        if players: players.loop.quit()

if __name__=='__main__': main()
