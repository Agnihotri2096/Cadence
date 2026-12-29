#!@GJS@ -m
// SPDX-License-Identifier: GPL-3.0-or-later
import System from 'system';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

// The Shell imports only the launcher. The second GJS process loads the
// image, network and audio modules and exits when its input pipe closes.
const [path]=GLib.filename_from_uri(import.meta.url);
export function launch({mode,demo,player,audio,background,invert,sleepIdle,provider}) {
    const config=JSON.stringify({instrumental:mode==='Instrumental',demo,player,audio,background,invert,sleepIdle,provider});
    return Gio.Subprocess.new(['gjs','-m',path,config],
        Gio.SubprocessFlags.STDIN_PIPE|Gio.SubprocessFlags.STDOUT_PIPE);
}
if(System.programPath===path) {
    const {run}=await import('./worker.js');
    await new Promise(run);
}
