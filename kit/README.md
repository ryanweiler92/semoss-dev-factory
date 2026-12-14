# Lanes kit

The command-line side of SEMOSS lanes. The page in this repo only runs these; they also work on their own.

- `bin/semoss-env`: the lane tool (Python 3, stdlib only). `semoss-env --help` lists the commands.
- `bin/lane-tomcat.sh`: starts and stops one lane's Tomcat. Refuses to touch the main server on :9090.
- `scripts/make-template-db.sh`: refreshes the `semoss_template` Postgres database that isolated lanes copy.
- `scripts/make-runtime-base.sh`: refreshes `runtime-base/` from the main Semoss folder (main Tomcat must be stopped).
- `docs/`: the cheat sheet and how it works.

## Install

```bash
kit/install.sh ~/Documents/SEMOSS/workspace/.lanes
```

This links `<lanes root>/bin` and `<lanes root>/scripts` to this folder, so a `git pull` updates the tool.
Real files already there are moved to `<lanes root>/kit-backup-<time>/`. If `<lanes root>/lanes.env` is
missing it writes one from `lanes.env.example`.

## Git checkout

```bash
semoss-env new login --repos semoss,web --checkout clone --from origin/dev
semoss-env new styles --mode ui-only --repos web --checkout worktree
```

- `--checkout worktree` is the default, including for older lanes. The branch must be new in each selected repo.
- `--checkout clone` makes independent, full-history local clones without hardlinks. A lane can reuse a branch name
  from another checkout. Each branch starts at the chosen `--from` commit (default `origin/dev`). The clone uses the
  original upstream `origin` when configured. It starts with cached origin branches, leaving other local branches
  and tags in the source. Use `--fetch` to refresh the source first.

The setting covers all lane-created folders, including detached backend build copies. Explicitly attached folders
stay external. `status --json` reports each lane's `checkout`.

Removing a clone deletes its local branches. The kit checks HEAD, local branches and tags against the starting
commit and cached remote branches. Push your changes from the clone, or fetch there if you pushed elsewhere.
Stashes and linked worktrees also block removal. `rm --force` discards uncommitted files only and keeps these checks.

## Commands an agent can use

- `semoss-env status --json`: every lane's state, ports, url, logs folder and repos, for scripts and agents.
- `semoss-env new <lane> --repos <one repo> --pr <n>`: check a pull request's head out (`pull/<n>/head`, forks included)
  into a detached worktree or clone for a read-only review. Needs exactly one repo in `--repos` and excludes `--branch`.

## Machine settings

Everything machine-specific lives in `<lanes root>/lanes.env`, never in git: workspace path, Java 25,
Maven, Postgres, Redis, ripgrep, pnpm and the SSO host. Blank values are found on PATH. Check what the
tool resolved with:

```bash
semoss-env config          # add --json for the page's view
```

The tool finds its lanes root from `LANES_ROOT`, else the folder above `bin/` it was started from
(a symlink counts, so `.lanes/bin/semoss-env` means `.lanes`).

Lane data (`envs/`, `runtime-base/`, `ui-jobs/`, `ui-proxies/`) stays in the lanes root.

## Sync an existing lane

Use this to bring a full lane up to date without rebuilding its code or replacing data. The preview works
while the lane runs. It lists changed files, changed names in property files and the resulting scheduler and
Redis settings. It omits property values.

```bash
semoss-env sync-config login --dry-run
semoss-env down login
semoss-env sync-config login
# Review existing jobs and integration settings before restarting.
semoss-env up login
```

The page runs the same command from **More actions > Sync config** on a stopped lane. Sync requires a finished
full lane with its own database. It leaves the lane stopped and keeps its slot, checkouts, uncommitted edits,
deployed build, database plan and rows, H2 files, Redis contents, projects, rooms and logs. It refreshes the
managed files below, including any edits to those files. It leaves lane-only files alone. A changed database
target requires a separate data migration and stops the sync before it writes.

The kit saves previous versions under `envs/<lane>/config-backups/<timestamp>-*/`, with paths relative to the
lane, and rolls back replacements if a write fails. To recover a local adjustment, compare the saved file
with the current one while stopped and reapply the edit. Backups may contain credentials. Keep them private,
and never restore an old `env.json` over a newer build or slot assignment.

### Scheduling and external actions

- Main's `SCHEDULER_FORCE_DISABLE` carries through, including an absent key (scheduling enabled). The old kit
  inserted `true` and could break Teamwork routines. Sync treats legacy `withScheduler=false` as the old default.
  A previous explicit `--with-scheduler` stays on. New lanes can use `--no-scheduler` or `--with-scheduler`.
  Teamwork also needs a loaded scheduler database and a nonblank `SCHEDULER_ENDPOINT` on main.
- New lanes default to `scheduler:empty`, even with an older `*:snapshot_copy` plan. SEMOSS creates the scheduler
  tables at startup. Test a new routine in the lane. An existing routine copied with Collaboration may need
  a test mailbox sign-in and a toggle off and on to register its trigger in the lane.
- **Sync preserves all existing jobs.** Quartz may run jobs immediately at startup. To leave scheduling off,
  use `semoss-env sync-config login --scheduler off`. Return to main's setting with `--scheduler inherit`.
  A deliberate `--db-plan scheduler:snapshot_copy` or `scheduler:fresh_copy` on creation or data reset can
  duplicate jobs. Check what they send or change first. Resetting a legacy lane with the old implicit
  scheduler-off and snapshot defaults uses the new empty queue default, even if you synced it first.
- Mail, webhooks, model endpoints, storage and other external integrations still use the configured services.
  An empty Quartz store cannot prevent direct API calls or separate background tasks such as Collaboration's
  periodic BrainSync when scheduling is enabled. Use test accounts and destinations for real actions.
  A new Postgres security copy clears Graph subscriptions and credentials,
  session shares, tokens and password resets. Sync never runs that cleanup on existing data.

## Configuration sources and isolation

Earlier kits read settings from the last runtime snapshot. They also forced Redis on by default, disabled
scheduling, replaced `NODE_ENV_DIR` with a fixed path, capped Collaboration and AuditLogs pools at 2 to 12
connections and sent temporary uploads to shared `/tmp`. The kit now preserves the configured pool sizes and
environment paths, isolates uploads and Redis connections, and applies the audit log data plan to H2 too.

`new`, `reset-data` and `sync-config` read current files on disk. Run `semoss-env config` to check `RUNTIME_MAP`
and `RUNTIME_SOCIAL`. Setting `RUNTIME_CONFIG_DIR` in `lanes.env` explicitly selects `RDF_Map.prop` and
`social.properties` in that directory. Otherwise the kit looks for an absolute `RDF-MAP` in Tomcat's
`conf/Catalina/localhost/Monolith.xml`, then `webapps/Monolith/WEB-INF/web.xml`, falling back to
`$WS/Semoss/RDF_Map.prop`. It follows the map's absolute `SOCIAL` path or uses the adjacent
`social.properties`. Both files must exist. If your deployment uses a different layout, set the directory
explicitly to avoid using checkout templates.

Normal starts and reloads preserve the lane's runtime settings and rebind ports when the slot changes.
The kit regenerates Tomcat's server and application contexts when preparing a deployment.

| Source | Lane behavior |
|---|---|
| Main RDF map | Preserve feature settings. Set `BaseFolder`, home-relative paths, `SOCIAL`, `LOW_PORT`, `HIGH_PORT` and server URLs for the slot. Scheduler requests go to the lane. Keep main's actual `PYTHONHOME` and `NODE_ENV_DIR` so installed environments remain usable. Lane `py` and `js` link to its Semoss checkout. |
| Main social properties | Keep provider and mail settings. Route local HTTP app redirects to `<lane>.localhost` and HTTPS redirects for `SSO_HOST` to the slot. Register those callback URLs with the provider. |
| Redis settings in RDF and `config.properties` | Follow `REDIS_ENABLED` and `SEMOSS_IS_CLUSTER_REDIS`. Use standalone Redis on loopback with a lane port and data folder. Clear the direct password and disable Sentinel and Cluster discovery to avoid connecting to main. Preserve pool and timeout settings. Use `--redis on`, `off` or `inherit` at creation or sync. Legacy explicit off stays off. |
| `$WS/Semoss` | Read `quartz.properties`, `log4j2.xml`, `config.properties`, `reactors.json`, `ExploreInstanceDefaultWidget.json` and `reactorToWidget.csv` when present. Creation and reset copy current `config/`, `emailTemplates/`, `fedlet/` and `saml/`. Sync updates text configuration and templates there, leaving binaries and data in place. |
| Engine and project `.smss` files | Use current system DB descriptors and current definitions for matching snapshot engines and projects. Keep pool sizes, including Collaboration and AuditLogs. Redirect exact local PostgreSQL `postgres` URLs and matching `DATABASE` fields to the lane except explicitly shared schemas. Other databases such as `postgres-dev` can still be external. System H2 files must be local to their engine directory. |
| `TOMCAT_DIR/conf` | Copy current configuration except the primary `Catalina/` deployments. Rebind HTTP, HTTPS, redirect, shutdown and debug ports. Disable auto-deploy and reload. Generate lane contexts with private cookies, runtime, log, upload and temp paths, and the lane WAR or staged classes. SemossWeb uses main's static build until the lane builds its own. |

The snapshot supplies **data and inventory**. An app or custom engine added since the snapshot needs its backing
folder. The kit reports omitted definitions. Refresh the runtime base with main stopped before making a new
lane that needs those folders. Sync only updates descriptors already present in the lane. It never imports
a new app or removes lane data. Chat rooms start empty (`--with-rooms` only includes rooms present in the
snapshot). Project `node_modules` stay out unless requested with `--with-node-modules`. A data reset replaces
the runtime and owned database using the saved plan and any explicit overrides.

The lane runs its chosen Git revisions, including branch-specific WAR settings. The kit does not copy a running
JVM's process environment, unsaved settings, or IDE launch configuration. Java and build tools come from
`lanes.env` or local discovery. The lane uses its own JVM memory defaults unless `CATALINA_OPTS` is set.

## Lane databases

Each database a lane's engines use gets one setting:

| Setting | What the lane gets |
|---|---|
| `snapshot_copy` | a copy from `semoss_template`; an H2 file database: its file in `runtime-base/` |
| `fresh_copy` | a copy of the main `postgres` database right now (`pg_dump`, safe while main runs); an H2 file database: main's file as it is on disk right now |
| `empty` | the tables, no rows |
| `no_chats` | modellogs only: a snapshot copy without chat messages and rooms (agents, skills, workspaces stay) |
| `shared` | main's own database; the lane writes to main |

Defaults are `LANE_DB_PLAN` in `lanes.env` (`*` = every database not listed); override per lane with
`--db-plan themes:fresh_copy,modellogs:snapshot_copy` on `new` or `reset-data`. `semoss-env db-plan` shows
what a plan copies, with sizes and warnings, without creating anything.

- The kit refuses `security:shared`, `scheduler:shared`, global `--db shared` and shared H2 files.
  Lane startup prunes security records for apps missing from the snapshot. Sharing would delete those records
  on main or let the lane run main's jobs. Other shared schemas allow writes to main.
- An H2 `fresh_copy` is an APFS clone of main's `Semoss/db/<engine>/*.mv.db`, taken while main may have the file
  open. The lane gets what main had written at that moment; H2 opens it like a file left by a crash. Themes,
  prompt and notification are `fresh_copy` by default, so a new lane has main's current themes without a
  `runtime-base/` refresh. Folders (`db/`, `project/`, `model/`) still come from `runtime-base/`.
- When every Postgres database is `snapshot_copy` the tool clones the whole template in one step, as before.
- By default audit logs start empty and model logs exclude chat history. The rest follow the per-database plan.
