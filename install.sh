#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail
cd "$(dirname "$0")"
id=cadence@local.gnome
dest="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$id"
if [[ "$(gnome-shell --version)" != *" 51."* ]]; then
    echo 'Cadence currently targets GNOME Shell 51.' >&2
    exit 1
fi
gjs -c 'imports.gi.versions.Soup="3.0"; const {Soup,GioUnix,GdkPixbuf}=imports.gi;'
if [[ $# -gt 1 || ( $# -eq 1 && "$1" != "--update" ) ]]; then
    echo 'Usage: ./install.sh [--update]' >&2
    exit 1
fi
if [[ -e "$dest" || -L "$dest" ]]; then
    if [[ "${1:-}" != "--update" ]]; then
        echo "Already installed at $dest. Run ./install.sh --update to upgrade." >&2
        exit 1
    fi
    if [[ -L "$dest" || ! -f "$dest/metadata.json" ]]; then
        echo "Expected a regular Cadence extension directory at $dest." >&2
        exit 1
    fi
    gjs -c '
        const [path,id]=ARGV;
        const [,bytes]=imports.gi.GLib.file_get_contents(path);
        if(JSON.parse(new TextDecoder().decode(bytes)).uuid!==id)
            throw Error("This installation belongs to another extension.");
    ' "$dest/metadata.json" "$id"
    # Only remove obsolete modules if their content matches a shipped revision.
    clean_module() {
        local file="$dest/$1" hash
        [[ -f "$file" && ! -L "$file" ]] || return 0
        hash=$(sha256sum < "$file")
        if [[ "${hash%% *}" =~ ^($2)$ ]]; then
            unlink "$file"
        fi
    }
    clean_module film.js '93a961c23fa777692d03f978c16095ba3db6efa246dbd2dd7c3429b50b4817dc'
    clean_module story.js 'b8cfd991774bbc64d7626fd8ed798e0e835e9a40e3e1e79d3916f13bfb87ac26'
    clean_module art.py '2835a476158a3d7b3f2ada3bb7e9975399049f34ddd00849a23a81b2e52d30d6|ae29a847e5e0e99a3a1c23364cb65393613b44ec1a607a96fb501fc30067a753'
    clean_module lyrics.py '5e4021e58a24d835ddafb08294c489b73cae4bf3459c6a58024abc5140cb920f|6a9d36c5d572ae7ef2ff172cea1f92c305cd405e3613c7657f09c6fdd7bbebe4'
    clean_module player.py '07d27d93adb57b86793f44f432aaa89dde8057dce960f21c314087633175f515|3a214a2535bc7b4dc4d67f725d28634559ac757acb6fabdc292525665ed077eb|45059aae72dd5b3f19b778a6c7721f4b1ebabebbd73734826590913faa8cbb7c'
fi
install -d "$dest"
install -m 644 "$id/"*.js "$id/cadence-symbolic.svg" "$id/metadata.json" LICENSE "$dest/"
gjs -c '
    const {Gio}=imports.gi;
    const settings=new Gio.Settings({schema_id:"org.gnome.shell"});
    for(const key of ["disabled-extensions","enabled-extensions"]) {
        const ids=settings.get_strv(key).filter(id=>id!==ARGV[0]);
        if(key==="enabled-extensions") ids.push(ARGV[0]);
        if(!settings.set_strv(key,ids)) throw Error("Could not update "+key);
    }
    Gio.Settings.sync();
    if(settings.get_boolean("disable-user-extensions"))
        print("Enable the main switch in GNOME Extensions before using Cadence.");
' "$id"
echo "Installed $dest"
echo "Sign out of GNOME and back in once, then open the waveform in the panel."
