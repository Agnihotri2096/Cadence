#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail
cd "$(dirname "$0")"
id=verseglide@agnihotri2096.github.io
dest="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$id"
if [[ "$(gnome-shell --version)" != *" 51."* ]]; then
    echo 'Verseglide currently targets GNOME Shell 51.' >&2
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
        echo "Expected a regular Verseglide extension directory at $dest." >&2
        exit 1
    fi
    gjs -c '
        const [path,id]=ARGV;
        const [,bytes]=imports.gi.GLib.file_get_contents(path);
        if(JSON.parse(new TextDecoder().decode(bytes)).uuid!==id)
            throw Error("This installation belongs to another extension.");
    ' "$dest/metadata.json" "$id"
fi
install -d "$dest"
install -m 644 "$id/"*.js "$id/verseglide-symbolic.svg" "$id/metadata.json" LICENSE "$dest/"
gjs -c '
    const {Gio}=imports.gi;
    const settings=new Gio.Settings({schema_id:"org.gnome.shell"});
    const old="cadence@local.gnome";
    const migrate=ARGV[1]==="--update" && settings.get_strv("enabled-extensions").includes(old);
    for(const key of ["disabled-extensions","enabled-extensions"]) {
        const ids=settings.get_strv(key).filter(id=>id!==ARGV[0] && !(migrate && id===old));
        if(migrate && key==="disabled-extensions") ids.push(old);
        if(key==="enabled-extensions") ids.push(ARGV[0]);
        if(!settings.set_strv(key,ids)) throw Error("Could not update "+key);
    }
    Gio.Settings.sync();
    if(settings.get_boolean("disable-user-extensions"))
        print("Enable the main switch in GNOME Extensions before using Verseglide.");
' "$id" "${1:-}"
echo "Installed $dest"
echo "Sign out of GNOME and back in once, then open the waveform in the panel."
