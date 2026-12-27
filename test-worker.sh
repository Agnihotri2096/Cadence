#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -eu
cd "$(dirname "$0")"
fixture=$(mktemp -d)
trap 'rm -rf -- "$fixture"' EXIT
export HOME="$fixture" XDG_CACHE_HOME="$fixture/cache" XDG_DATA_HOME="$fixture/data" VERSEGLIDE_TEST_FIXTURE=1
mkdir -p "$fixture/.local/bin"
cat > "$fixture/.local/bin/lyra-cli" <<'CLI'
#!/bin/sh
test "$*" = '--json lyrics 123456' || exit 2
echo '{"synced":true,"lines":[{"start_ms":1000,"text":"go on","words":[{"start_ms":1000,"text":"go "},{"start_ms":1550,"text":"on"}]},{"start_ms":2900,"text":"slow"}]}'
CLI
chmod +x "$fixture/.local/bin/lyra-cli"
gjs -m test-worker.js
