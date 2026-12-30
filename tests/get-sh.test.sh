#!/usr/bin/env bash
# Checks for get.sh that can run anywhere bash and curl do (Linux path only;
# the macOS path needs hdiutil and a DMG).
#
#   bash tests/get-sh.test.sh
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
script="$here/get.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

pass=0
fail=0
ok()   { pass=$((pass + 1)); printf 'ok   %s\n' "$1"; }
bad()  { fail=$((fail + 1)); printf 'FAIL %s\n' "$1"; }

# A stand-in AppImage: ELF magic, then filler.
{ printf '\177ELF'; head -c 65536 /dev/zero; } > "$tmp/Jarvis-linux-x64.AppImage"
# An HTML error page, the shape a proxy or captive portal returns.
printf '<html><body>blocked</body></html>\n' > "$tmp/not-an-appimage.bin"

run() {  # run <url> <app-dir>
  JARVIS_URL="$1" JARVIS_APP_DIR="$2" XDG_DATA_HOME="$tmp/share" \
    bash "$script" --no-open >"$tmp/out" 2>"$tmp/err"
}

# 1. a real AppImage installs
if run "file://$tmp/Jarvis-linux-x64.AppImage" "$tmp/app1" >/dev/null 2>&1; then
  if [ -x "$tmp/app1/Jarvis.AppImage" ] && cmp -s "$tmp/app1/Jarvis.AppImage" "$tmp/Jarvis-linux-x64.AppImage"; then
    ok "installs an AppImage"
  else
    bad "installed file is missing or differs"
  fi
else
  bad "install of a valid AppImage failed: $(cat "$tmp/err")"
fi

# 2. the menu entry is written
if [ -f "$tmp/share/applications/jarvis.desktop" ] && grep -q 'Exec=".*Jarvis.AppImage"' "$tmp/share/applications/jarvis.desktop"; then
  ok "writes a desktop entry"
else
  bad "desktop entry missing or wrong"
fi

# 3. a non-AppImage download is refused and the previous install survives
if run "file://$tmp/not-an-appimage.bin" "$tmp/app1" >/dev/null 2>&1; then
  bad "installed a file that is not an AppImage"
else
  if cmp -s "$tmp/app1/Jarvis.AppImage" "$tmp/Jarvis-linux-x64.AppImage"; then
    ok "refuses a non-AppImage and keeps the working install"
  else
    bad "refused the bad file but damaged the existing install"
  fi
fi

# 4. --help works and mentions the version option
if bash "$script" --help 2>&1 | grep -q -- '--version'; then ok "prints help"; else bad "--help output"; fi

printf '\n%d passed, %d failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
