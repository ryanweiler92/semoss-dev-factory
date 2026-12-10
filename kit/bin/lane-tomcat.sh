#!/bin/bash
# Start, stop, restart, or check status for a side-lane Tomcat (separate CATALINA_HOME and CATALINA_BASE).
# Refuses to operate on the primary Tomcat installation (use ~/Documents/shortcuts/* for :9090).
set -euo pipefail
umask 077

# Machine paths come from <lanes root>/lanes.env (LANES_ROOT, else the folder above bin/)
LANES_DIR="${LANES_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
lanes_conf() {
  local v
  v="$(sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$LANES_DIR/lanes.env" 2>/dev/null | tail -n 1)"
  v="${v%\"}"; v="${v#\"}"; v="${v%\'}"; v="${v#\'}"
  [[ "$v" == "~/"* ]] && v="$HOME/${v#\~/}"
  printf '%s' "$v"
}
TOMCAT_SCRIPT_ROOT="${TOMCAT_ROOT:-$(lanes_conf TOMCAT_DIR)}"
if [[ -z "$TOMCAT_SCRIPT_ROOT" ]]; then
  TOMCAT_SCRIPT_WS="$(lanes_conf WS)"
  [[ -n "$TOMCAT_SCRIPT_WS" ]] || { echo "ERROR: WS is not set in $LANES_DIR/lanes.env" >&2; exit 1; }
  TOMCAT_SCRIPT_ROOT="$TOMCAT_SCRIPT_WS/apache-tomcat-11.0.24"
fi
TOMCAT_SCRIPT_BASE="${TOMCAT_BASE:-}"
TOMCAT_SCRIPT_MODE="${1:-}"
TOMCAT_SCRIPT_PORT="${TOMCAT_HTTP_PORT:-}"
TOMCAT_SCRIPT_HTTPS_PORT="${TOMCAT_HTTPS_PORT:-}"
TOMCAT_SCRIPT_SHUTDOWN_PORT="${TOMCAT_SHUTDOWN_PORT:-}"
TOMCAT_SCRIPT_START_WAIT="${TOMCAT_START_TIMEOUT:-180}"
TOMCAT_SCRIPT_STOP_WAIT="${TOMCAT_STOP_TIMEOUT:-5}"
TOMCAT_SCRIPT_DEBUG="${TOMCAT_DEBUG:-1}"
TOMCAT_SCRIPT_DEBUG_ADDR="${TOMCAT_DEBUG_ADDRESS:-}"
TOMCAT_SCRIPT_LOCKED=0
TOMCAT_SCRIPT_PROBE=""

usage() {
  cat <<'HELP'
Usage: TOMCAT_BASE=<lane-tomcat-dir> TOMCAT_HTTP_PORT=<port> lane-tomcat.sh [start|stop|restart|status]

Required environment variables:
  TOMCAT_BASE           Side-lane CATALINA_BASE (must differ from TOMCAT_ROOT).
  TOMCAT_HTTP_PORT      Side-lane HTTP port (must not be 9090).

Optional environment variables:
  TOMCAT_ROOT           Shared Tomcat CATALINA_HOME (default: workspace/apache-tomcat-11.0.24).
  TOMCAT_HTTPS_PORT     Side-lane HTTPS port to preflight and probe on readiness.
  TOMCAT_SHUTDOWN_PORT  Side-lane shutdown port to preflight before start.
  TOMCAT_JAVA_HOME      JDK for the lane (default: LANE_JAVA_HOME in lanes.env).
  TOMCAT_DEBUG          0 disables the debugger (default 1).
  TOMCAT_DEBUG_ADDRESS  Debug address (e.g. 127.0.0.1:8100; required when TOMCAT_DEBUG=1).
  CATALINA_OPTS         Extra JVM flags (e.g. -Xms512m -Xmx2g).
  TOMCAT_START_TIMEOUT  Startup wait in seconds (default 180).
  TOMCAT_STOP_TIMEOUT   Graceful shutdown wait in seconds (default 5).
HELP
}

fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

case "$TOMCAT_SCRIPT_MODE" in
  start|stop|restart|status) ;;
  -h|--help|help|"") usage >&2; [[ -n "$TOMCAT_SCRIPT_MODE" ]] && exit 0 || exit 2 ;;
  *) usage >&2; exit 2 ;;
esac
[[ $# -le 1 ]] || { usage >&2; exit 2; }
[[ -n "$TOMCAT_SCRIPT_BASE" ]] || fail "TOMCAT_BASE is required (refusing to default to primary Tomcat)."
[[ -n "$TOMCAT_SCRIPT_PORT" ]] || fail "TOMCAT_HTTP_PORT is required."

for TOMCAT_SCRIPT_NUMBER in "$TOMCAT_SCRIPT_PORT" "$TOMCAT_SCRIPT_START_WAIT" "$TOMCAT_SCRIPT_STOP_WAIT"; do
  [[ "$TOMCAT_SCRIPT_NUMBER" =~ ^[1-9][0-9]*$ ]] || fail "Ports and timeouts must be positive integers."
done
if [[ -n "$TOMCAT_SCRIPT_HTTPS_PORT" && ! "$TOMCAT_SCRIPT_HTTPS_PORT" =~ ^[1-9][0-9]*$ ]]; then
  fail "TOMCAT_HTTPS_PORT must be a positive integer."
fi
if [[ -n "$TOMCAT_SCRIPT_SHUTDOWN_PORT" && ! "$TOMCAT_SCRIPT_SHUTDOWN_PORT" =~ ^[1-9][0-9]*$ ]]; then
  fail "TOMCAT_SHUTDOWN_PORT must be a positive integer."
fi
[[ "$TOMCAT_SCRIPT_DEBUG" == 0 || "$TOMCAT_SCRIPT_DEBUG" == 1 ]] || fail "TOMCAT_DEBUG must be 0 or 1."
if [[ "$TOMCAT_SCRIPT_DEBUG" == 1 && "$TOMCAT_SCRIPT_MODE" != "stop" && "$TOMCAT_SCRIPT_MODE" != "status" ]]; then
  [[ -n "$TOMCAT_SCRIPT_DEBUG_ADDR" ]] || fail "TOMCAT_DEBUG_ADDRESS is required when TOMCAT_DEBUG=1."
fi

[[ -r "$TOMCAT_SCRIPT_ROOT/bin/catalina.sh" ]] || fail "Tomcat CATALINA_HOME not found: $TOMCAT_SCRIPT_ROOT"
[[ -d "$TOMCAT_SCRIPT_BASE" ]] || fail "Tomcat CATALINA_BASE not found: $TOMCAT_SCRIPT_BASE"
[[ -x /usr/bin/perl ]] || fail "The macOS Perl runtime is needed to detach the server."

TOMCAT_SCRIPT_ROOT="$(cd "$TOMCAT_SCRIPT_ROOT" && pwd -P)"
TOMCAT_SCRIPT_BASE="$(cd "$TOMCAT_SCRIPT_BASE" && pwd -P)"

# Hard safety fence: never allow lane-tomcat.sh to touch the primary Tomcat instance.
[[ "$TOMCAT_SCRIPT_BASE" != "$TOMCAT_SCRIPT_ROOT" ]] || fail "Refusing to operate on primary CATALINA_HOME ($TOMCAT_SCRIPT_ROOT). Use ~/Documents/shortcuts/* instead."
[[ "$TOMCAT_SCRIPT_PORT" != "9090" ]] || fail "Refusing to operate on primary HTTP port 9090."
[[ "$TOMCAT_SCRIPT_HTTPS_PORT" != "8443" ]] || fail "Refusing to operate on primary HTTPS port 8443."

TOMCAT_SCRIPT_URL="http://localhost:$TOMCAT_SCRIPT_PORT/Monolith"
TOMCAT_SCRIPT_LOCK="$TOMCAT_SCRIPT_BASE/temp/.restart-tomcat.lock"
TOMCAT_SCRIPT_PIDFILE="$TOMCAT_SCRIPT_BASE/temp/restart-tomcat.pid"
TOMCAT_SCRIPT_LAUNCH_LOG="$TOMCAT_SCRIPT_BASE/logs/restart-tomcat.log"

matching_pids() {
  /bin/ps -axww -o pid=,args= | /usr/bin/awk -v base="-Dcatalina.base=$TOMCAT_SCRIPT_BASE" '
    $2 ~ /(^|\/)java$/ && index($0, "org.apache.catalina.startup.Bootstrap") {
      position = index($0, base)
      if (position && (position + length(base) > length($0) || substr($0, position + length(base), 1) ~ /[[:space:]]/)) print $1
    }'
}

current_pid() {
  local found
  found="$(matching_pids)" || fail "Cannot inspect Tomcat processes."
  [[ "$found" != *$'\n'* ]] || fail "Multiple JVMs use this Tomcat base; refusing to choose one."
  printf '%s' "$found"
}

is_target() {
  local found
  found="$(current_pid)"
  [[ -n "$found" && "$found" == "$1" ]]
}

cleanup() {
  [[ -z "$TOMCAT_SCRIPT_PROBE" ]] || /bin/rm -f "$TOMCAT_SCRIPT_PROBE"
  if [[ "$TOMCAT_SCRIPT_LOCKED" == 1 ]]; then
    /bin/rm -f "$TOMCAT_SCRIPT_LOCK/pid"
    /bin/rmdir "$TOMCAT_SCRIPT_LOCK" 2>/dev/null || true
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

probe_ready() {
  local readiness config https_code
  readiness="$(/usr/bin/curl -s --connect-timeout 2 --max-time 4 -o "$TOMCAT_SCRIPT_PROBE" \
    -w '%{http_code}' "$TOMCAT_SCRIPT_URL/health/ready" || true)"
  [[ "$readiness" == 200 ]] || return 1
  /usr/bin/grep -Eq '"startupComplete"[[:space:]]*:[[:space:]]*true' "$TOMCAT_SCRIPT_PROBE" || return 1
  config="$(/usr/bin/curl -s --connect-timeout 2 --max-time 4 -o /dev/null \
    -w '%{http_code}' "$TOMCAT_SCRIPT_URL/api/config" || true)"
  [[ "$config" == 200 ]] || return 1
  if [[ -n "$TOMCAT_SCRIPT_HTTPS_PORT" ]]; then
    https_code="$(/usr/bin/curl -k -s --connect-timeout 2 --max-time 4 -o /dev/null \
      -w '%{http_code}' "https://127.0.0.1:$TOMCAT_SCRIPT_HTTPS_PORT/Monolith/health/ready" || true)"
    [[ "$https_code" == 200 ]] || return 1
  fi
  return 0
}

check_port_free() {
  local label="$1" port="$2"
  [[ -n "$port" ]] || return 0
  if /usr/sbin/lsof -nP -iTCP:"$port" -sTCP:LISTEN -t >/dev/null 2>&1; then
    fail "$label port $port is already occupied; refusing to start."
  fi
}

detached_start() {
  /usr/bin/perl -MPOSIX -e 'POSIX::setsid() >= 0 or die "Could not detach Tomcat: $!\n"; exec @ARGV or die "Could not launch Tomcat: $!\n";' \
    /bin/sh "$TOMCAT_SCRIPT_ROOT/bin/catalina.sh" "$@" </dev/null >> "$TOMCAT_SCRIPT_LAUNCH_LOG" 2>&1
}

mkdir -p "$TOMCAT_SCRIPT_BASE/temp" "$TOMCAT_SCRIPT_BASE/logs"
TOMCAT_SCRIPT_PROBE="$(/usr/bin/mktemp "$TOMCAT_SCRIPT_BASE/temp/restart-health.XXXXXX")"
TOMCAT_SCRIPT_PID="$(current_pid)"
if [[ "$TOMCAT_SCRIPT_MODE" == status ]]; then
  [[ -n "$TOMCAT_SCRIPT_PID" ]] || fail "Tomcat is not running for $TOMCAT_SCRIPT_BASE"
  printf 'Tomcat PID: %s (base: %s)\n' "$TOMCAT_SCRIPT_PID" "$TOMCAT_SCRIPT_BASE"
  probe_ready || fail "Monolith is not ready at $TOMCAT_SCRIPT_URL; see $TOMCAT_SCRIPT_BASE/logs/catalina.out"
  printf 'Monolith READY; /api/config HTTP 200 (%s).\n' "$TOMCAT_SCRIPT_URL"
  exit 0
fi

if ! mkdir "$TOMCAT_SCRIPT_LOCK" 2>/dev/null; then
  TOMCAT_SCRIPT_LOCK_PID="$(cat "$TOMCAT_SCRIPT_LOCK/pid" 2>/dev/null || true)"
  if [[ "$TOMCAT_SCRIPT_LOCK_PID" =~ ^[0-9]+$ ]] && kill -0 "$TOMCAT_SCRIPT_LOCK_PID" 2>/dev/null; then
    fail "Another start, stop, or restart is already running (PID $TOMCAT_SCRIPT_LOCK_PID)."
  fi
  [[ -n "$TOMCAT_SCRIPT_LOCK_PID" ]] || fail "Restart lock has no owner; inspect $TOMCAT_SCRIPT_LOCK"
  /bin/rm -f "$TOMCAT_SCRIPT_LOCK/pid"
  /bin/rmdir "$TOMCAT_SCRIPT_LOCK" || fail "Cannot remove a stale restart lock."
  mkdir "$TOMCAT_SCRIPT_LOCK" || fail "Another restart acquired the lock."
fi
TOMCAT_SCRIPT_LOCKED=1
printf '%s\n' "$$" > "$TOMCAT_SCRIPT_LOCK/pid"
TOMCAT_SCRIPT_PID="$(current_pid)"

TOMCAT_SCRIPT_JDK="${TOMCAT_JAVA_HOME:-$(lanes_conf LANE_JAVA_HOME)}"
# accepted versions: LANE_JAVA_VERSIONS in lanes.env, default 25
TOMCAT_SCRIPT_JAVA_OK="${TOMCAT_JAVA_VERSIONS:-$(lanes_conf LANE_JAVA_VERSIONS)}"
TOMCAT_SCRIPT_JAVA_OK="${TOMCAT_SCRIPT_JAVA_OK:-25}"
if [[ -z "$TOMCAT_SCRIPT_JDK" && -x /usr/libexec/java_home ]]; then
  TOMCAT_SCRIPT_JDK="$(/usr/libexec/java_home -v "${TOMCAT_SCRIPT_JAVA_OK%% *}" 2>/dev/null || true)"
fi
[[ -x "$TOMCAT_SCRIPT_JDK/bin/java" ]] || fail "Java was not found; set LANE_JAVA_HOME in lanes.env."
TOMCAT_SCRIPT_VERSION="$("$TOMCAT_SCRIPT_JDK/bin/java" -version 2>&1)"
TOMCAT_SCRIPT_JAVA_MATCH=0
for v in $TOMCAT_SCRIPT_JAVA_OK; do
  case "$TOMCAT_SCRIPT_VERSION" in *"version \"$v."*|*"version \"$v\""*) TOMCAT_SCRIPT_JAVA_MATCH=1 ;; esac
done
[[ "$TOMCAT_SCRIPT_JAVA_MATCH" == 1 ]] || fail "This Tomcat requires Java $TOMCAT_SCRIPT_JAVA_OK: $TOMCAT_SCRIPT_JDK"
export JAVA_HOME="$TOMCAT_SCRIPT_JDK" JRE_HOME="$TOMCAT_SCRIPT_JDK"
export CATALINA_HOME="$TOMCAT_SCRIPT_ROOT" CATALINA_BASE="$TOMCAT_SCRIPT_BASE"
export CATALINA_PID="$TOMCAT_SCRIPT_PIDFILE" USE_NOHUP=true
export JPDA_ADDRESS="$TOMCAT_SCRIPT_DEBUG_ADDR" JPDA_TRANSPORT=dt_socket JPDA_SUSPEND=n

stop_tomcat() {
  printf 'Stopping Tomcat PID %s (%s)...\n' "$TOMCAT_SCRIPT_PID" "$TOMCAT_SCRIPT_BASE"
  CATALINA_PID="" /bin/sh "$TOMCAT_SCRIPT_ROOT/bin/catalina.sh" stop >> "$TOMCAT_SCRIPT_LAUNCH_LOG" 2>&1 || true
  TOMCAT_SCRIPT_DEADLINE=$((SECONDS + TOMCAT_SCRIPT_STOP_WAIT))
  while is_target "$TOMCAT_SCRIPT_PID" && (( SECONDS < TOMCAT_SCRIPT_DEADLINE )); do sleep 1; done
  if is_target "$TOMCAT_SCRIPT_PID"; then
    printf 'Graceful wait expired; sending TERM to verified Tomcat PID %s...\n' "$TOMCAT_SCRIPT_PID"
    kill -TERM "$TOMCAT_SCRIPT_PID"
    TOMCAT_SCRIPT_DEADLINE=$((SECONDS + 20))
    while is_target "$TOMCAT_SCRIPT_PID" && (( SECONDS < TOMCAT_SCRIPT_DEADLINE )); do sleep 1; done
  fi
  is_target "$TOMCAT_SCRIPT_PID" && fail "Tomcat did not exit; no second JVM was started. See $TOMCAT_SCRIPT_BASE/logs/catalina.out"
  printf 'Tomcat PID %s exited.\n' "$TOMCAT_SCRIPT_PID"
}

case "$TOMCAT_SCRIPT_MODE" in
  stop)
    [[ -n "$TOMCAT_SCRIPT_PID" ]] || { printf 'Tomcat is already stopped (%s).\n' "$TOMCAT_SCRIPT_BASE"; exit 0; }
    stop_tomcat
    exit 0 ;;
  start)
    if [[ -n "$TOMCAT_SCRIPT_PID" ]]; then
      probe_ready || fail "Tomcat PID $TOMCAT_SCRIPT_PID is running but Monolith is not ready; use restart."
      printf 'Tomcat is already running (PID %s); Monolith READY (%s).\n' "$TOMCAT_SCRIPT_PID" "$TOMCAT_SCRIPT_URL"
      exit 0
    fi
    printf 'Tomcat is stopped; starting it (%s).\n' "$TOMCAT_SCRIPT_BASE" ;;
  restart)
    if [[ -n "$TOMCAT_SCRIPT_PID" ]]; then stop_tomcat; else printf 'Tomcat is stopped; starting it (%s).\n' "$TOMCAT_SCRIPT_BASE"; fi ;;
esac
TOMCAT_SCRIPT_PID="$(current_pid)"
[[ -z "$TOMCAT_SCRIPT_PID" ]] || fail "Another Tomcat started during shutdown."

# Preflight all enabled ports before launching
check_port_free "HTTP" "$TOMCAT_SCRIPT_PORT"
check_port_free "HTTPS" "$TOMCAT_SCRIPT_HTTPS_PORT"
check_port_free "Shutdown" "$TOMCAT_SCRIPT_SHUTDOWN_PORT"
if [[ "$TOMCAT_SCRIPT_DEBUG" == 1 && -n "$TOMCAT_SCRIPT_DEBUG_ADDR" ]]; then
  check_port_free "JDWP debug" "${TOMCAT_SCRIPT_DEBUG_ADDR##*:}"
fi

/bin/rm -f "$TOMCAT_SCRIPT_PIDFILE"
printf 'Starting Tomcat%s (base: %s)...\n' "$( [[ "$TOMCAT_SCRIPT_DEBUG" == 1 ]] && printf ' and debugger %s' "$JPDA_ADDRESS" || true )" "$TOMCAT_SCRIPT_BASE"
if [[ "$TOMCAT_SCRIPT_DEBUG" == 1 ]]; then
  detached_start jpda start || fail "Start failed; see $TOMCAT_SCRIPT_LAUNCH_LOG"
else
  detached_start start || fail "Start failed; see $TOMCAT_SCRIPT_LAUNCH_LOG"
fi
TOMCAT_SCRIPT_DEADLINE=$((SECONDS + TOMCAT_SCRIPT_START_WAIT))
TOMCAT_SCRIPT_NEXT_NOTE=$((SECONDS + 15))
TOMCAT_SCRIPT_JVM_WAIT=$((SECONDS + 10))
while (( SECONDS < TOMCAT_SCRIPT_DEADLINE )); do
  TOMCAT_SCRIPT_PID="$(current_pid)"
  if [[ -z "$TOMCAT_SCRIPT_PID" ]]; then
    if (( SECONDS < TOMCAT_SCRIPT_JVM_WAIT )); then sleep 1; continue; fi
    fail "The new Tomcat JVM exited; see $TOMCAT_SCRIPT_BASE/logs/catalina.out and $TOMCAT_SCRIPT_LAUNCH_LOG"
  fi
  TOMCAT_SCRIPT_JVM_WAIT=$SECONDS
  if probe_ready; then
    printf 'Tomcat %s complete. PID %s; Monolith READY; /api/config HTTP 200.\n' "$TOMCAT_SCRIPT_MODE" "$TOMCAT_SCRIPT_PID"
    printf 'Open %s/\n' "$TOMCAT_SCRIPT_URL"
    exit 0
  fi
  if (( SECONDS >= TOMCAT_SCRIPT_NEXT_NOTE )); then
    printf 'Waiting for Monolith startup...\n'
    TOMCAT_SCRIPT_NEXT_NOTE=$((SECONDS + 15))
  fi
  sleep 2
done
fail "Tomcat started but Monolith was not ready within ${TOMCAT_SCRIPT_START_WAIT}s; see $TOMCAT_SCRIPT_BASE/logs/catalina.out"
