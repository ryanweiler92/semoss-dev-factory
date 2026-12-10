#!/usr/bin/env bash
# Create/refresh Postgres template DB "semoss_template" from the primary "postgres" DB (atomic: build temp DB, then swap).
set -euo pipefail
LANES_DIR="${LANES_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
conf() { local v; v="$(sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$LANES_DIR/lanes.env" 2>/dev/null | tail -n 1)"; v="${v%\"}"; v="${v#\"}"; [[ "$v" == "~/"* ]] && v="$HOME/${v#\~/}"; printf '%s' "$v"; }
# Lanes clone it with: createdb -T semoss_template semoss_<task>
PG="$(conf PG_BIN)"
[[ -n "$PG" ]] || PG="$(dirname "$(command -v psql)")"
PGH=(-h localhost -U postgres)
TMP_DB="_semoss_tpl_refresh_$$"
trap '"$PG/dropdb" --if-exists "${PGH[@]}" "$TMP_DB" >/dev/null 2>&1 || true' ERR
"$PG/createdb" "${PGH[@]}" "$TMP_DB"
"$PG/pg_dump" "${PGH[@]}" postgres | "$PG/psql" -q -v ON_ERROR_STOP=1 "${PGH[@]}" -d "$TMP_DB"
"$PG/psql" "${PGH[@]}" -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'semoss_template';" >/dev/null
"$PG/dropdb" --if-exists "${PGH[@]}" semoss_template
"$PG/psql" "${PGH[@]}" -c "ALTER DATABASE \"$TMP_DB\" RENAME TO semoss_template;"
echo "semoss_template ready"
