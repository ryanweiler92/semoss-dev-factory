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

## Commands an agent can use

- `semoss-env status --json`: every lane's state, ports, url, logs folder and repos, for scripts and agents.
- `semoss-env new <lane> --repos <one repo> --pr <n>`: check a pull request's head out (`pull/<n>/head`, forks included)
  into a detached worktree for a read-only review. Needs exactly one repo in `--repos`; cannot be combined with `--branch`.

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

A lane's runtime is a copy of `runtime-base/` without chat room folders (`--with-rooms` adds them) and without
project `node_modules` (`--with-node-modules` adds them; only needed to rebuild an app's client inside the lane).

## Lane databases

Each database a lane's engines use gets one setting:

| Setting | What the lane gets |
|---|---|
| `snapshot_copy` | a copy from `semoss_template` |
| `fresh_copy` | a copy of the main `postgres` database right now (`pg_dump`, safe while main runs) |
| `empty` | the tables, no rows |
| `no_chats` | modellogs only: a snapshot copy without chat messages and rooms (agents, skills, workspaces stay) |
| `shared` | main's own database; the lane writes to main |

Defaults are `LANE_DB_PLAN` in `lanes.env` (`*` = every database not listed); override per lane with
`--db-plan themes:fresh_copy,modellogs:snapshot_copy` on `new` or `reset-data`. `semoss-env db-plan` shows
what a plan copies, with sizes and warnings, without creating anything.

- Refused: `security:shared` (on startup a lane deletes security records for apps missing from its
  snapshot folders, which would delete them on main), and `fresh_copy`/`shared` for the H2 file databases
  (localmaster, scheduler, usertracking).
- After any security copy the lane's copy loses its Microsoft Graph subscriptions and credentials,
  sessions and one-time tokens, so a lane cannot cancel main's mail subscriptions.
- When every Postgres database is `snapshot_copy` the tool clones the whole template in one step, as before.
- `--db shared` still exists and shares everything, with a warning.
