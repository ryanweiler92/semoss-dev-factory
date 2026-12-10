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
