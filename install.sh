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
if [[ -e "$dest" || -L "$dest" ]]; then
    echo "Already installed at $dest. No files were replaced." >&2
    exit 1
fi
install -d "$dest"
install -m 644 "$id/"{art.py,cadence-symbolic.svg,extension.js,lyrics.py,metadata.json,player.py,stage.js} "$dest/"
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
