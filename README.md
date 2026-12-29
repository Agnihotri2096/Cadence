# Verseglide

**Turn your GNOME wallpaper into a lyric video.** Verseglide follows your music, animates words in time and builds a colour palette from the album cover. Pause the music and your usual desktop returns.

![A stack of lyrics with bright pink and yellow emphasis](media/verseglide.png)

[Watch Kinetic type](media/kinetic.mp4) · [Classic typography demo](media/verseglide.mp4) · [Download a release](https://github.com/Agnihotri2096/Verseglide/releases/latest)

## Visual mode

Choose one of two modes from the waveform menu. Your choice is saved across sessions.

- **Original** is the default. It restores your saved kinetic or classic typography, layouts, transitions and background preferences.
- **Instrumental** shows a circular 40-band spectrum and animated waves. It skips lyric lookups and keeps the visualizer visible without synced lyrics. Enable **Display → React to output audio** for live frequency data. The song card and playback progress can be hidden separately.

If you previously selected a discontinued mode, Verseglide opens in Original.

## Live wallpaper and emotional typography

Open the **waveform icon** in the GNOME panel. Both switches remember your choice across sessions.

- **Live wallpaper** starts on. Switch it off to bring back your normal desktop while keeping the panel menu. This stops the playback listener, lyric lookups, audio monitoring and animations. Your music continues playing. Turn it back on to sync with the current song.
- **Emotional typography** starts on in both kinetic and classic layouts. Quiet lines use lighter, smaller letters with more space. Louder passages bring heavier type, tighter spacing and faster entrances. Turn it off to keep the standard typography.

Verseglide measures the loudness of the monitored output, bass and kicks. It sets weight and spacing at the start of each line so the words stay in place, then adjusts scale and motion as the music changes. If **Display → React to output audio** is off or the meter is unavailable, lyric sections guide the effect. **Demo lyrics** uses a simulated change in intensity.

| Quiet passage | Loud passage |
| --- | --- |
| ![Light, widely spaced lyrics](media/quiet.png) | ![Heavy, tightly spaced lyrics](media/loud.png) |

## Music sync

Open **Waveform → Music sync** to see the current visual style and estimated BPM. With **Display → React to output audio** enabled, the GJS worker analyses the default output locally. The meter hears everything on that output, including other apps. The demo uses a simulated 120 BPM pulse.

| Control | What changes |
| --- | --- |
| Frequency effects | A 1,024-point FFT separates bass, mids and treble. Bass drives the existing pulse, mids lift the active word and treble brightens the glow, outline echoes or underline. Switch this off to keep the original bass response without the extra frequency effects. |
| Beat and tempo sync | Detected attacks trigger short accents. Once a steady pulse emerges, nearby line animations land on beats. Lyric timestamps always take priority. |
| Genre style | Auto reads the player's genre tag first and otherwise estimates a style from tempo and frequency balance. Choose Pop, Rock, Jazz, EDM, Hip-hop or Acoustic manually, or Neutral for the regular mix. Locked layouts and transitions take priority. |
| Vocal focus | Harmonic content, midrange energy and timed lyrics help estimate when vocals are present. The camera settles and the current word gains emphasis. Instrumental gaps bring more background motion and light. |
| Anticipate transitions | The camera eases back up to 180 ms before the next lyric and up to 105 ms before an expected beat. No words are advanced. |

Tempo detection looks for a pulse between 65 and 180 BPM. Irregular rhythms may give a half- or double-time estimate. Genre and voice cues are estimates. Pitched instruments can resemble singing. When audio is unavailable, timed lyrics and genre tags still work. **Camera → Off** keeps the lyrics still.

## Album colours in Kinetic type

Verseglide samples the cover locally and builds 12 combinations of background, text and accents. Dominant colours set the backdrop, while smaller vivid details can highlight a word. Verseglide lightens or darkens the sampled colours for contrast. Monochrome covers stay monochrome.

Songs on one album share the same colours in different orders. Seeking and replaying a track restore its colour sequence on all monitors. If artwork is unavailable, Verseglide uses 16 built-in palettes in a track-specific order. You can hide the song card and still use the cover colours.

## Kinetic type

Words land in tight stacks, turn sideways and grow into the next phrase. The camera tracks the active word, then pulls back to show the complete line. Open the waveform menu and try **Motion → Hype**, **Composition → Wave** and **Word entrance → Orbit**. Set Composition back to Auto and Word entrance to Mixed for variety.

| Kinetic control | What it changes |
| --- | --- |
| Motion | Minimal fades words in place. Calm, Balanced (default), Hype and Chaos progressively increase movement. |
| Composition | Auto shuffles layouts per song. Lock Stack, Spine, Headline, Echo, Wave, Steps, Crescendo, Diamond or Pillars. Single words and lines over eight words use compact typesetting for the five new layouts. |
| Word entrance | Choose Mixed, Rise, Drop, Split, Slam, Orbit, Stretch, Rubber or Fade. |
| Display → Kinetic chorus glow | Adds moving light sampled from the palette on choruses and drops. Its intensity follows the output meter. |
| Display → Keep previous kinetic line | Keeps the preceding line faintly above the new one during continuous playback with camera motion. |

Auto camera follows verses, moves closer on choruses and drops, and eases off on bridges. Section detection uses lyric markers, repeats and gaps, so it can miss a chorus.

**Kinetic type** is enabled by default and replaces the illustrated mode. Select **Demo lyrics** from the waveform menu for a silent preview. Switch the demo off to follow your music.

- Background and text palettes blend at lyric boundaries, spacing changes at least 2.75 seconds apart. During playback without timed lyrics, the colours change every eight seconds.
- **Camera → Stream** follows words more closely. **Subtle** fades them in without rotation. **Off** shows complete lines without camera movement.
- **Display → Word accents** enables a beat pulse. Turn off **Show song info** and **Show playback progress** for just the lyrics.
- Turn off **Kinetic type** for the classic layouts, transitions and album backgrounds. Your previous classic settings are preserved.

Already installed? [Update in place](#update-or-remove).

## Install on Arch Linux

Tested with **GNOME Shell 51.2 on Wayland**. The extension targets GNOME 51. No Wallpaper Engine or separate startup service is needed.

1. Check your shell version with `gnome-shell --version`.
2. Install dependencies. The audio meter uses the default output monitor through PulseAudio or PipeWire's PulseAudio compatibility service.

   ```sh
   sudo pacman -S --needed git gjs libsoup3 gdk-pixbuf2 libpulse noto-fonts ttf-liberation
   ```

3. Install for your own account. Run the installer without sudo.

   ```sh
   git clone https://github.com/Agnihotri2096/Verseglide.git
   cd Verseglide
   ./install.sh
   ```

4. Sign out of GNOME and back in once. Open the **waveform icon** in the panel. Start a song, minimize your windows, or switch on **Demo lyrics** for a silent test. Switch the demo off to follow your player again.

For the installer, extract **Verseglide.zip** and run `bash install.sh` from its folder. For the standalone GNOME package, use `gnome-extensions install ./verseglide@agnihotri2096.github.io.shell-extension.zip` without extracting it. Choose one installation method. IBM Plex Sans is optional. If a font is missing, GNOME uses a fallback.

## Classic layouts

Turn off **Kinetic type** and choose **Layout → Mixed** for automatic changes or pick any of 14 layouts and 13 transitions. Mixed uses repeated lines, gaps and some English lyric cues to style sections. It preserves the original lyrics.

| Layout | What it does |
| --- | --- |
| Headliner | Sets the last word in oversized italic type between two rotating stars |
| Cutout | Places the words on tilted paper strips that pop as they are sung |
| Swell | Moves words along a wave that responds to bass |
| Afterimage | Trails layers of type behind each word |

**Display → Word accents** controls the underline that follows the current word. Cutout uses the paper strips for emphasis. For a quieter desktop, choose **Camera → Subtle**.

Verseglide draws above the normal desktop background and behind your windows. It leaves your saved wallpaper intact. GNOME's overview and lock screen keep their own backgrounds. To restore the regular desktop, turn off Verseglide in Extensions or run
```sh
gnome-extensions disable verseglide@agnihotri2096.github.io
```
To turn it back on after GNOME has discovered it, run
```sh
gnome-extensions enable verseglide@agnihotri2096.github.io
```

## Sleep when idle

The waveform menu has **Display → Sleep when idle** enabled by default. Your own wallpaper returns when playback pauses, stops or the player closes. Animation timers and audio monitoring stop. A small listener waits for MPRIS changes, the same playback information used by GNOME media controls. It also checks every 15 seconds for missed signals. A paused media card alone does not wake the wallpaper. Switch sleep off to use the idle clock. **Display → 24-hour clock** switches between 24-hour and 12-hour time. Enable **Clock without synced lyrics** to show the time during playback when no timed lines are loaded. The playback timer continues to advance.

## Music sources

- **Lyra** reports its position and track ID through MPRIS. Verseglide asks the installed `lyra-cli` for synchronized Apple Music lyrics, including word timings when available. No separate Apple login is needed.
- **YouTube Music** can run in a browser or a desktop client. Auto recognizes the music.youtube.com URL and common dedicated clients. Regular YouTube links are excluded. When a browser hides its URL, Auto and YouTube Music skip it because the source cannot be verified. **Any MPRIS** also accepts unidentified media and can include private videos. Keep Auto for music-only playback.
- Auto follows the most recently started recognized player. Select Lyra or YouTube Music to keep the wallpaper on one source.
- The panel shows **Word sync** when timestamps for individual words are available. **Line sync** means Verseglide estimates word spacing from the line duration. The song title fills instrumental gaps and songs without matching synced lyrics. Repeats and gaps guide the section and camera choices.
- **Lyric timing** moves a song earlier or later in 0.2-second steps. Reset or reload from that same menu. A local file takes priority over all services. Save a UTF-8 file at `~/.local/share/verseglide/lyrics/Artist - Title.lrc` using the exact player metadata, replacing slashes in the filename with underscores. Select **Reload lyrics**. Both standard and enhanced LRC work.

## Appearance and performance

In the waveform menu, open **Display**. Turn off **Show song info** to hide the cover, title, artist and the title that normally appears during lyric gaps. Turn off **Show playback progress** to hide the timer, progress bar and small audio meter. Both switches start on and are saved independently. Turning both off keeps lyrics and audio-reactive lighting running.

In classic mode, start with **Auto** camera, **Mixed** layout and transition, **Album drift** and **30 FPS**. Follow pans between lines and occasionally zooms. Stream sweeps lines across the screen. Subtle fades the words in. Off shows whole lines without camera motion. To remove background motion too, choose Solid and switch off audio reactivity.

**Display** offers primary-only output, raised song info, palette inversion and an idle clock. All monitors mirror the song by default. Rendering pauses when maximized or fullscreen windows cover all target monitors. **React to output audio** samples the default PipeWire output monitor through PulseAudio compatibility. Audio stays in memory and is never saved or sent. If you use an exclusive audio device, output levels may be unavailable.

## Data and troubleshooting

**Lyrics → Auto** tries local LRC files first, then Lyra when available. For a specific service, select **LRCLIB** or **NetEase**. These choices still prioritize local files and use separate caches. **Local only** skips all lyric services, including Lyra. Artwork may still load over HTTPS.

In Auto, when local or Lyra lyrics are unavailable, Verseglide sends the artist and title to [LRCLIB](https://lrclib.net/docs), then to NetEase if needed. Availability varies by region and track. Artwork loads from the local file or HTTPS URL published by the player. Public lyric results are reused for up to 30 days. Artwork and public lyric files are under `~/.cache/verseglide`. Settings and per-song offsets live in `~/.config/verseglide/settings.json`. Verseglide does not write the Lyra CLI lyric response to disk.

If the waveform is missing after login, check Extensions and run `gnome-extensions info verseglide@agnihotri2096.github.io`. If no player appears, check `playerctl -l` and your browser's media integration. If the browser omits its position, the clock starts when Verseglide detects the song and seeks may be inaccurate. To see extension errors, run `journalctl --user -b -g 'Verseglide|verseglide@agnihotri2096.github.io'`.

## Update or remove

**Upgrading from Cadence** — Run `bash install.sh --update` to switch from the old extension ID to Verseglide. The installer disables the old instance and leaves its files in place. If you install the standalone extension ZIP instead, disable `cadence@local.gnome` yourself before enabling Verseglide.

When no Verseglide settings exist, the extension imports your existing settings and timing offsets from `~/.config/cadence/settings.json`. Local lyrics in `~/.local/share/cadence/lyrics` still work. Files in the Verseglide lyrics folder take priority.


For a Git installation, open the Verseglide checkout and run

```sh
git pull --ff-only
./install.sh --update
```

For a ZIP installation, extract the new release and run `bash install.sh --update` from that folder. This replaces Verseglide code files, enables the extension and keeps your settings and lyric offsets. Back up any edits you made to the installed source first. Sign out of GNOME and back in once so the new modules load.

To remove Verseglide, run `gnome-extensions uninstall verseglide@agnihotri2096.github.io`. Settings and cached files stay in your account.

## Development

Run `gjs -m test-sync.js` for synthetic frequency, beat and timing tests, `gjs -m test-composition.js` for layout and palette checks and `bash test-worker.sh` for offline metadata, lyrics and matching tests. The extension directory contains the GNOME panel and process management in `extension.js`, classic animation in `stage.js`, kinetic typography in `kinetic.js` and `composition.js`, and a separate GJS worker for MPRIS, audio, artwork and lyric retrieval. To report a bug, include your GNOME version, player, chosen mode and steps to reproduce. Remove any private song or account details from logs.

## License

Verseglide is free software under the [GNU General Public License](LICENSE), version 3 or any later version (GPL-3.0-or-later). The demo uses original lines. Third-party lyrics and album artwork are fetched at runtime and are not bundled with the project.
