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
/usr/bin/python3 -B -c 'import gi, numpy, PIL'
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
    /usr/bin/python3 -B - "$dest/metadata.json" "$id" <<'CHECK'
import json, sys
with open(sys.argv[1]) as f:
    if json.load(f).get('uuid') != sys.argv[2]:
        raise SystemExit("This installation belongs to another extension.")
CHECK
fi
# Remove only unmodified, superseded v1.1 modules during upgrades.
if [[ "${1:-}" == "--update" ]]; then
    /usr/bin/python3 -B - "$dest" <<'CLEAN'
from pathlib import Path
from hashlib import sha256
import sys
for name, expected in {
    "film.js": "93a961c23fa777692d03f978c16095ba3db6efa246dbd2dd7c3429b50b4817dc",
    "story.js": "b8cfd991774bbc64d7626fd8ed798e0e835e9a40e3e1e79d3916f13bfb87ac26"
}.items():
    path=Path(sys.argv[1])/name
    if not path.is_symlink() and path.is_file() and sha256(path.read_bytes()).hexdigest()==expected:
        path.unlink()
CLEAN
fi
install -d "$dest"
install -m 644 "$id/"{art.py,cadence-symbolic.svg,extension.js,kinetic.js,composition.js,lyrics.py,metadata.json,player.py,stage.js} "$dest/"
/usr/bin/python3 -B - <<'PY'
from gi.repository import Gio
uuid='cadence@local.gnome'
s=Gio.Settings.new('org.gnome.shell')
for key,enable in [('disabled-extensions',False),('enabled-extensions',True)]:
    ids=list(s.get_strv(key))
    if enable and uuid not in ids: ids.append(uuid)
    elif not enable and uuid in ids: ids.remove(uuid)
    else: continue
    if not s.set_strv(key,ids): raise RuntimeError('Could not update '+key)
Gio.Settings.sync()
if s.get_boolean('disable-user-extensions'):
    print('Enable the main switch in GNOME Extensions before using Cadence.')
PY
echo "Installed $dest"
echo "Sign out of GNOME and back in once, then open the waveform in the panel."
