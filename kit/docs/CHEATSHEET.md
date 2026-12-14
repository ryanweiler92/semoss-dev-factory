# SEMOSS Parallel Local Development Lanes — Cheat Sheet

Run 2–3 SEMOSS branches side by side on macOS (Apple M4 Pro, 24 GB) without interrupting your primary `:9090` / `:8443` session or touching Eclipse's primary checkouts or `~/Documents/shortcuts/*`.

**Tools:**
- CLI: `$WS/.lanes/bin/semoss-env`
- Lane Tomcat helper: `$WS/.lanes/bin/lane-tomcat.sh` *(requires `TOMCAT_BASE`; refuses to touch primary `:9090`)*
- Golden closed runtime base: `$WS/.lanes/runtime-base/` (empty `room/`; APFS clone + config path rewrite ~60s; project `node_modules` left out unless `--with-node-modules`)
- Postgres template DB: `semoss_template` (zero connections; `createdb -T` measured at ~71s)

*(Optional: symlink `semoss-env` into `~/Documents/shortcuts/semoss-env` — already on `PATH` — or add `.lanes/bin` to `~/.zshrc`.)*

---

## Everyday Commands

```bash
# Overview: running + parked lanes, slots, ports, DBs, branches, real macOS footprint
semoss-env status

# --- Choose the lightest mode for your task ---

# Worktrees are the default. Add --checkout clone to keep branches independent of your main folder.
semoss-env new isolated-code --mode ui-only --repos web --checkout clone

# 1. UI-only branch (0 extra JVMs, ~0.5 GB RAM) — points Vite at :9090 or any verified running lane
semoss-env new ui-tweak --mode ui-only --repos web
# Install scoped deps with pnpm 12.18 in a fresh SemossWeb checkout
cd $WS/.lanes/envs/ui-tweak/src/SemossWeb
sh ~/Library/pnpm/.tools/pnpm/12.18.0/bin/pnpm install --frozen-lockfile --filter "@semoss/collaboration..." --filter "@semoss/client..."
semoss-env ui ui-tweak --package collaboration --backend 0

# 2. Full-stack / backend branch with live settings and its own database plan
# Each omitted backend repo gets its own detached checkout so primary Eclipse target/classes is NEVER touched.
# Tip: pass --fetch --no-build when creating a lane before coding (skips building unmodified origin/dev until first `up`/`reload`).
semoss-env new my-feat --fetch --no-build --repos semoss --db isolated
# ...make your edits inside .lanes/envs/my-feat/src/Semoss...
semoss-env up my-feat

# 3. Attach an existing worktree (never pass primary workspace/Semoss or workspace/Monolith)
# Global --db shared is refused. Never share security or scheduler with main.
semoss-env new api-fix --semoss $WS/.worktrees/Semoss-sandbox-date-tags --db isolated
semoss-env up api-fix

# --- Edit, Reload, Park, Resume, Clean up ---

# Safe reload after Java edits (compiles BEFORE stopping; automatic rollback if readiness fails).
# Uses fast staged <PreResources> for in-place single-repo edits;
# auto-runs clean full WAR (-Dci.version) on HEAD moves, pom.xml/WebContent diffs, deleted/renamed/nested classes, or cross-repo changes.
# Use --full explicitly if you change a public Semoss method signature called by Monolith.
semoss-env reload my-feat
semoss-env reload my-feat --full      # force clean full WAR rebuild

# Run Vite HMR against any verified running lane (or baseline 0)
semoss-env ui my-feat --package client --backend my-feat

# Build the lane's own SemossWeb (pnpm install --frozen-lockfile, then pnpm run build) so its static URLs serve the lane's UI.
# Needs a SemossWeb checkout in the lane (--repos web). The primary checkout is refused. The first build restarts a running
# lane once (its Tomcat was serving the primary build); later builds are live without a restart.
semoss-env ui-build my-feat
semoss-env ui-build my-feat --package collaboration   # one app and the libraries it uses: client | collaboration | playground

# Park a lane (keeps checkouts, runtime files, and Postgres DB intact) and resume later
semoss-env down my-feat
semoss-env up my-feat

# Preview current settings without writing. Apply while stopped. No code or data reset.
semoss-env sync-config my-feat --dry-run
semoss-env down my-feat
semoss-env sync-config my-feat
# Existing jobs can run at startup. Review them before starting, or use sync-config my-feat --scheduler off.
semoss-env up my-feat

# Replace test data from the database plan and runtime snapshot. This discards lane data.
semoss-env reset-data my-feat

# Push work from clones first. Unpushed commits, stashes and linked worktrees block clone removal even with --force.
# Tear down completely (refuses uncommitted changes unless --force and drops only lane-owned DBs)
semoss-env rm my-feat
```

---

## Port & URL Map (Slots 0–3)

Microsoft Entra ID redirect URIs for `https://<SSO_HOST>:<https-port>/Monolith/api/auth/login/ms` are registered for **all 4 slots (`8443`, `8543`, `8643`, `8743`)**.

| Service | Formula | Slot 0 (Baseline / Eclipse) | Slot 1 | Slot 2 | Slot 3 |
|---|---|---|---|---|---|
| **Tomcat HTTP** | `9090 + 100*N` | `9090` | `9190` | `9290` | `9390` |
| **Tomcat HTTPS (MS SSO / Collab)** | `8443 + 100*N` | `8443` | `8543` | `8643` | `8743` |
| **JDWP Remote Debug** | `8000 + 100*N` | `127.0.0.1:8000` | `127.0.0.1:8100` | `127.0.0.1:8200` | `127.0.0.1:8300` |
| **Tomcat Shutdown** | `8006 + 100*N` (lanes) | primary's own (read from `server.xml`) | `8106` | `8206` | `8306` |
| **Redis** | `6379 + N` | `6379` | `6380` | `6381` | `6382` |
| **Python / H2 `PortAllocator`** | `16000 + 200*N .. +199` | `5355..15355` (default) | `16200..16399` | `16400..16599` | `16600..16799` |
| **Vite (`client` / `collab`)** | auto-allocated free port | `5173` / `5180` | `5273` / `5280` | `5373` / `5380` | `5473` / `5480` |

**Built static UI URLs on any running lane `<task>` (use exact ports printed by `semoss-env up`):**
- **Client:** `http://<task>.localhost:<http-port>/SemossWeb/packages/client/dist/`
- **Playground:** `http://<task>.localhost:<http-port>/SemossWeb/packages/playground/dist/`
- **Collaboration (MS SSO):** `https://<SSO_HOST>:<https-port>/SemossWeb/packages/collaboration/dist/#/login`
- **Deployed build stamp:** `http://localhost:<http-port>/Monolith/env-stamp.json`

Scheduling and Redis follow main. `new --no-scheduler` disables Teamwork routines too. The scheduler store
starts empty by default. Copying it can duplicate jobs and send real email. See [configuration and sync](../README.md#sync-an-existing-lane).

---

## Debugging & Eclipse Interop

- **Back to Eclipse anytime (zero lock-in):** Side lanes never build inside primary `workspace/Semoss` or `workspace/Monolith` checkouts, so Eclipse's `target/classes` is untouched. Stop `:9090` (`bash ~/Documents/shortcuts/stop-tomcat.sh`), park unused lanes (`semoss-env down <task>`), and start Tomcat from Eclipse as usual.
- **Run Eclipse (`:9090`) + side lane (`:9190`) together:** Attach an Eclipse **Remote Java Application** debug configuration to `127.0.0.1:8100` (Slot 1) or `127.0.0.1:8200` (Slot 2).

---

## Memory & Maintenance (24 GB M4 Pro)

- Each side Tomcat runs with `-Xms512m -Xmx2g -XX:+UseG1GC -XX:G1PeriodicGCInterval=60000` (override via `CATALINA_OPTS` if needed).
- Measured logged-in footprint: **~810–820 MB** per active Tomcat (2 lanes + IDE + browser comfortably green at ~42% free memory).
- Check live pressure anytime:
  ```bash
  semoss-env status
  memory_pressure | tail -n 5
  sysctl vm.swapusage
  ```
- **Refresh `semoss_template` safely (atomic restore outside `semoss_*` lane namespace):**
  ```bash
  (
    set -euo pipefail
    PG=$PG_BIN
    TMP_DB="_semoss_tpl_refresh_$$"
    trap '"$PG/dropdb" --if-exists -h localhost -U postgres "$TMP_DB" >/dev/null 2>&1 || true' ERR
    "$PG/createdb" -h localhost -U postgres "$TMP_DB"
    "$PG/pg_dump" -h localhost -U postgres postgres | "$PG/psql" -q -v ON_ERROR_STOP=1 -h localhost -U postgres -d "$TMP_DB"
    "$PG/psql" -h localhost -U postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'semoss_template';" >/dev/null
    "$PG/dropdb" --if-exists -h localhost -U postgres semoss_template
    "$PG/psql" -h localhost -U postgres -c "ALTER DATABASE \"$TMP_DB\" RENAME TO semoss_template;"
  )
  ```
- **Refresh `.lanes/runtime-base` safely (stop the primary Tomcat first; the script refuses while `:9090` is up, stages the copy into `.next`, swaps atomically):**
  ```bash
  bash $WS/.lanes/scripts/make-runtime-base.sh
  ```
