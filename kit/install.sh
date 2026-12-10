#!/usr/bin/env bash
# Points <lanes root>/bin and scripts at this kit (symlinks) and writes lanes.env if it is missing.
# Usage: kit/install.sh <lanes root>     e.g. kit/install.sh ~/Documents/SEMOSS/workspace/.lanes
set -euo pipefail
KIT="$(cd "$(dirname "$0")" && pwd -P)"
ROOT="${1:-${LANES_ROOT:-}}"
[[ -n "$ROOT" ]] || { echo "usage: $0 <lanes root>" >&2; exit 2; }
mkdir -p "$ROOT/bin" "$ROOT/scripts"
ROOT="$(cd "$ROOT" && pwd)"
BACKUP="$ROOT/kit-backup-$(date +%Y%m%d-%H%M%S)"

link() {
  # old real files move to a backup folder; old links are replaced
  if [[ -L "$2" ]]; then rm "$2"
  elif [[ -e "$2" ]]; then mkdir -p "$BACKUP"; mv "$2" "$BACKUP/"; fi
  ln -s "$1" "$2"
  echo "  $2 -> $1"
}
echo "Linking $ROOT to $KIT"
link "$KIT/bin/semoss-env" "$ROOT/bin/semoss-env"
link "$KIT/bin/lane-tomcat.sh" "$ROOT/bin/lane-tomcat.sh"
for f in "$KIT"/scripts/*.sh; do link "$f" "$ROOT/scripts/$(basename "$f")"; done
chmod +x "$KIT"/bin/* "$KIT"/scripts/*.sh
[[ -d "$BACKUP" ]] && echo "Old files kept in $BACKUP"

if [[ ! -f "$ROOT/lanes.env" ]]; then
  sed "s~^WS=.*~WS=$(dirname "$ROOT")~" "$KIT/lanes.env.example" > "$ROOT/lanes.env"
  echo "Wrote $ROOT/lanes.env (WS guessed as the folder above it; review the rest)"
fi
"$ROOT/bin/semoss-env" config
