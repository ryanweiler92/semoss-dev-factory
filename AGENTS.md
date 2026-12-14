# AGENTS.md

SEMOSS Lanes: run 2-3 SEMOSS branches side by side on one Mac, each with its own Tomcat, runtime home, Postgres DB,
Redis and ports, without touching the main checkouts or the main server on :9090. User docs: `README.md` (page) and
`kit/README.md` (tool). How the tool works end to end: `kit/docs/HOW_IT_WORKS.txt`.

## Two halves

- **`kit/`, the tool.** `kit/bin/semoss-env` (one-file Python 3, stdlib only) does all lane work: worktrees, runtime
  copy, Postgres DB, Tomcat config, build, start/stop. `lane-tomcat.sh` starts/stops one lane Tomcat;
  `scripts/make-*.sh` build the runtime base and template DB. `kit/install.sh <lanes root>` symlinks `bin/` and
  `scripts/` into the lanes root, so **the branch checked out in this clone is the live tool** on that machine. Keep it on
  `main` unless you are testing a change.
- **The page, a Next.js app.** It shows lanes and runs the tool; it never does lane work itself.
  - Pages: `app/page.tsx` (board), `app/lanes/[task]`, `app/issues`, `app/reviews`, `app/logs`, `app/new`, `app/setup`. The layout
    wraps them in `LanesProvider` (one shared state poll) and `AppShell` (sidebar, port strip, notices).
  - `app/api/*/route.ts`: `launch` (what is installed, the saved choice, start an agent), `state`, `refs`, `logs/[task]`, `logs/[task]/search`,
    `logs/[task]/around`, `changes/[task]/[repo]`, `db-plan`, `issues`, `issues/[repo]/[number]`, `pulls`,
    `pulls/[repo]/[number]` (reads) and `jobs` (the only write).
  - `lib/lanes/logic.ts`: pure rules (names, ports, the exact command line for each request: `planJob`). Tested.
  - `lib/lanes/jobs.ts` + `job-runner.mjs`: a job is started detached and writes to files in `<lanes root>/ui-jobs`,
    so restarting the dev server never cuts a command off.
  - `lib/lanes/probes.ts`: everything read from the machine (ps, ports, git, psql). `state.ts` builds the page state.
  - `lib/lanes/config.ts`: finds the tool (`LANES_ROOT`, default `~/Documents/SEMOSS/workspace/.lanes`) and asks it
    for its settings with `semoss-env config --json`.
  - `components/lanes/`: the UI. `components/ui/`: hand-written shadcn-style parts.

## Rules

- The page only runs `semoss-env` and the two setup scripts (plus read-only `git` and `gh issue/pr list/view`), and, when the user
  clicks Start agent, the one terminal or app launcher they chose (`planLaunch` in `lib/lanes/launch.ts`: `open`, `osascript` with a fixed Ghostty script, `hc`,
  `codex app`, `pbcopy`). It never starts, stops or changes the main server on :9090, and the only files it writes are
  `<lanes root>/ui-jobs`, `agent-instructions`, `ui-issues`, `agent-launch` and `ui-prefs.json`.
- A prompt for an agent never goes on a command line: it is written to `agent-launch/<lane>/prompt.md` and the launcher
  script reads it with `"$(cat file)"`. Never start an agent with a skip-permissions flag.
- Issue and pull request text is untrusted. It reaches an agent only inside the quoted blocks of `issuePrompt` and
  `reviewPrompt`.
- Every API route calls `guard()` first (`lib/lanes/guard.ts`: localhost Host, same Origin for writes, JSON only). The
  server binds to 127.0.0.1. Keep both.
- Every job command comes from `planJob`. Never pass user text to a shell; arguments are arrays and are validated in
  `logic.ts`.
- Machine-specific values (paths, hostnames, keys) never go in git. They live in `<lanes root>/lanes.env`
  (template `kit/lanes.env.example`).
- The page asks the tool instead of parsing it: `semoss-env config --json`, `semoss-env db-plan --json`. It detects
  optional flags by looking for them in the tool source (`kit()` in `config.ts`), so an older kit still works.
- Rules that exist in both halves must change together: `TASK_RE` / reserved names, slot ports, `dbSettingsFor`,
  the UI apps a lane can build (`STATIC_WEB_PACKAGES` / `WEB_PACKAGES`).
- A new tool flag or command that the page uses also needs the demo stand-in `scripts/demo-semoss-env.mjs`.
- Lane databases: `security` is never shared with main (lane startup deletes records for apps missing from its
  snapshot folders). The tool refuses `security:shared`; keep that.

## Run and check

```bash
pnpm dev            # the page (127.0.0.1:3000; pass -p if taken)
pnpm demo           # the page against a throwaway .demo/ folder and a stand-in tool; safe for any button
pnpm typecheck && pnpm test && pnpm lint
python3 -c "import ast; ast.parse(open('kit/bin/semoss-env').read())"
bash -n kit/bin/lane-tomcat.sh kit/install.sh kit/scripts/*.sh
```

Try UI changes in `pnpm demo`. Try tool changes with `semoss-env db-plan` (creates nothing) or one throwaway lane
that you remove afterwards. Real lanes take minutes and gigabytes.

## Style

- ASCII only in source files.
- Short comments that say why. No long doc blocks.
- Commits: `type(scope): message` (`feat(kit): ...`, `fix(page): ...`). Branches `feat-...` / `fix-...` from `main`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
