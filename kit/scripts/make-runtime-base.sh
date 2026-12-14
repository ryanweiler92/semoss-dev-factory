#!/usr/bin/env bash
# Build/refresh the golden runtime home <lanes root>/runtime-base from the primary Semoss runtime dirs.
set -euo pipefail
LANES_DIR="${LANES_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
conf() { local v; v="$(sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$LANES_DIR/lanes.env" 2>/dev/null | tail -n 1)"; v="${v%\"}"; v="${v#\"}"; [[ "$v" == "~/"* ]] && v="$HOME/${v#\~/}"; printf '%s' "$v"; }
# The PRIMARY Tomcat must be stopped first (this refuses to run while :9090 is listening).
WS="$(conf WS)"
[[ -n "$WS" ]] || { echo "ERROR: WS is not set in $LANES_DIR/lanes.env" >&2; exit 1; }
SRC="$WS/Semoss"
BASE="$LANES_DIR/runtime-base"
NEXT="$BASE.next.$$"
PREV="$BASE.prev.$$"
if (exec 3<>/dev/tcp/127.0.0.1/9090) 2>/dev/null; then echo "Primary :9090 is up; stop it first." >&2; exit 1; fi
# macOS: APFS clone copy; Linux: reflink where the filesystem has it
if [[ "$(uname)" == Darwin ]]; then CP="cp -cR"; else CP="cp -a --reflink=auto"; fi
trap 'rm -rf "$NEXT"' ERR
mkdir -p "$NEXT/room"
# This snapshot supplies data. semoss-env reads the live settings for each lane.
for item in db project model vector storage InsightCache user function guardrail GeoIp2Artifacts images pictures rpa R chroot; do
  [ -e "$SRC/$item" ] && $CP "$SRC/$item" "$NEXT/"
done
test -d "$NEXT/db"
[ -e "$BASE" ] && mv "$BASE" "$PREV"
mv "$NEXT" "$BASE"
rm -rf "$PREV"
echo "runtime-base ready at $BASE (room/ is empty by design)"
