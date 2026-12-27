# SPDX-License-Identifier: GPL-3.0-or-later
"""Offline checks for metadata, sync and search matching. Run with python3 -B test.py."""
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from tempfile import TemporaryDirectory

sys.path.insert(0,str(Path(__file__).resolve().parent/'cadence@local.gnome'))
import lyrics
import player
from art import album_themes,luminance,Image

class Palette(unittest.TestCase):
    def test_album_colours(self):
        self.assertEqual(album_themes(None),[])
        for colour in ['black','white','red','#123478','#bb8888']:
            pic=Image.new('RGB',(96,96),colour)
            palettes=album_themes(pic)
            self.assertEqual(len(set(tuple(t) for t in palettes)),12)
            for theme in palettes:
                self.assertEqual(len(theme),5)
                values=[luminance(bytes.fromhex(x))+.05 for x in theme]
                for a in values[:2]:
                    for b in values[2:]:
                        self.assertGreaterEqual(max(a,b)/min(a,b),4.5)
                if colour in ['black','white']:
                    self.assertTrue(all(len(set(bytes.fromhex(x)))==1 for x in theme))

    def test_distinct_swatches(self):
        pic=Image.new('RGB',(96,96),'#202020')
        pic.paste('#ff8000',(0,0,32,96))
        pic.paste('#00ffff',(84,0,96,96))
        themes=album_themes(pic)
        colours={c for theme in themes for c in theme[3:]}
        self.assertIn('ff8000',colours)
        self.assertIn('00ffff',colours)
        self.assertEqual(themes,album_themes(pic))


class Sources(unittest.TestCase):
    def test_provider_isolation(self):
        track=dict(key='track',title='Example',artist='Artist',lyra_id='1')
        with TemporaryDirectory() as tmp, patch.object(lyrics,'LOCAL',Path(tmp)), \
                patch.object(lyrics,'CACHE',Path(tmp)), patch.object(lyrics,'apple') as apple, \
                patch.object(lyrics,'lrclib',return_value=[[0,'one']]) as lib, \
                patch.object(lyrics,'netease',return_value=[[0,'two']]) as net:
            self.assertEqual(lyrics.lookup(track,mode='Local only')['rows'],[])
            lib.assert_not_called()
            net.assert_not_called()
            for mode in ['LRCLIB','NetEase','LRCLIB']:
                self.assertEqual(lyrics.lookup(track,mode=mode)['source'],mode)
            apple.assert_not_called()
            lib.assert_called_once()
            net.assert_called_once()
            (Path(tmp)/'Artist - Example.lrc').write_text('[00:01.00]Example\n[00:03.00]Again')
            self.assertEqual(lyrics.lookup(track,mode='NetEase')['source'],'Local LRC')


class Media(unittest.TestCase):
    def setUp(self):
        self.m={'xesam:title':'Afterglow (Official Audio)','xesam:artist':['Cadence - Topic'],
                'xesam:url':'https://music.youtube.com/watch?v=demo','mpris:length':180000000}
        self.props={'Metadata':self.m,'PlaybackStatus':'Playing','Position':14320000}

    def test_browser(self):
        t=player.track_of('chromium.instance2',self.props,'Auto')
        self.assertEqual((t['artist'],t['player'],t['pos'],t['duration']),('Cadence','YouTube Music',14.32,180))
        self.assertGreater(lyrics.score(t,'Afterglow','Cadence',181),0)
        self.assertLess(lyrics.score(t,'Afterglow','Cadence',202),0)
        self.assertLess(lyrics.score(t,'Afterglow','Unrelated',180),0)
        self.m['xesam:url']='https://example.com'
        self.assertIsNone(player.track_of('firefox.instance1',self.props,'Auto'))
        self.assertIsNotNone(player.track_of('firefox.instance1',self.props,'Any MPRIS'))
        self.m.pop('xesam:url')
        self.assertIsNone(player.track_of('firefox.instance1',self.props,'YouTube Music'))
        for host in ('www.youtube.com','m.youtube.com','youtu.be','youtube.com','www.youtube-nocookie.com'):
            self.m['xesam:url']='https://'+host+'/watch?v=test'
            for mode in ('Auto','YouTube Music','Any MPRIS'):
                self.assertIsNone(player.track_of('chromium.instance2',self.props,mode))

    def test_local_override(self):
        t=player.track_of('pear',self.props,'Auto')
        with TemporaryDirectory() as td,patch.object(lyrics,'LOCAL',Path(td)):
            Path(td,'Cadence - Afterglow (Official Audio).lrc').write_text('[00:02.0]Hello\n[00:04.00]World')
            self.assertEqual(lyrics.lookup(t)['source'],'Local LRC')

    def test_lyra(self):
        self.m.pop('xesam:url')
        self.m['mpris:trackid']='/app/lyra/track/123456'
        t=player.track_of('lyra',self.props,'Auto')
        self.assertEqual(t['lyra_id'],'123456')
        text='{"synced":true,"lines":[{"start_ms":1000,"text":"go on","words":[{"start_ms":1000,"text":"go "},{"start_ms":1550,"text":"on"}]},{"start_ms":2900,"text":"slow"}]}'
        with patch.object(lyrics.subprocess,'check_output',return_value=text),patch.object(lyrics.shutil,'which',return_value='lyra-cli'):
            data=lyrics.lookup(t)
        self.assertEqual(data['source'],'Apple Music')
        self.assertEqual(data['rows'][0][2][1],[1.55,'on'])

    def test_lrc(self):
        rows=lyrics.parse('[offset:+50]\n[00:06.000][00:09.50]Once more\n[00:01.00]<00:01.0>Wake <00:01.7>up')
        self.assertEqual([r[0] for r in rows],[.95,5.95,9.45])
        self.assertEqual(rows[0][2],[[.95,'Wake'],[1.65,'up']])
        self.assertEqual(rows[2][3],'chorus')

    def test_fallbacks(self):
        t=player.track_of('pear',self.props,'Auto')
        fixture='[00:03.00]Sundown\n[00:08.00]Sunrise'
        with patch.object(lyrics,'get',return_value=[dict(trackName='Afterglow',artistName='Cadence',duration=180,syncedLyrics=fixture)]):
            self.assertEqual(len(lyrics.lrclib(t)),2)
        songs=dict(result=dict(songs=[dict(name='Afterglow',id=1,duration=180000,artists=[dict(name='Cadence')])]))
        with patch.object(lyrics,'get',side_effect=[songs,dict(lrc=dict(lyric=fixture))]):
            self.assertEqual(len(lyrics.netease(t)),2)

if __name__=='__main__': unittest.main()
