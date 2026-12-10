# SEMOSS Lanes

A page for the lanes kit (`~/Documents/SEMOSS/workspace/.lanes`): create and start lanes, name their
branches, see which ports are in use, reload, stop, reset or remove a lane, follow a lane's server logs
live, and send another agent to a lane with one line.

It only runs `semoss-env` and the two setup scripts for you. Those live in [`kit/`](kit/README.md); install them
into your lanes folder with `kit/install.sh <lanes folder>`. It never starts, stops or changes the
main server on :9090. The only files it writes are its own, all in the lanes folder: the job records
in `ui-jobs`, the lanes' agent instructions in `agent-instructions`, and which issue a lane was made for in `ui-issues`.

**Issues.** Open issues of SEMOSS/Semoss, SEMOSS/Monolith and SEMOSS/semoss-ui (or paste a link). **Make a lane for
it** fills in the new-lane form: lane `semoss-123`, branch `fix-123-<title>` (`feat-` unless the issue looks like a
bug) from `origin/dev`, with the issue's repo ticked. The lane's **Agent** tab then has **Copy issue prompt**: the
lane, the steps, and the issue with its comments, read from GitHub at that moment.

**Reviews.** Open pull requests (asking for your review, yours, or all). **Copy review prompt** hands an agent a
read-only review: it reads the diff with `gh`, edits nothing and posts nothing.

GitHub is read with your own `gh` login, so `gh auth status` must be good on this Mac.

## Run it

```bash
pnpm dev
```

Then open http://localhost:3000. The server listens on this Mac only (127.0.0.1).

- A different lanes folder: `LANES_ROOT=/path/to/.lanes pnpm dev`
- Each button click is one job. Its record and output are kept in `<lanes folder>/ui-jobs`
  (the newest 40). Jobs keep running if this server restarts.
- **Show logs** on a lane follows its server's own log files (`<lane>/tomcat/logs`: `catalina.out`,
  `semossLog.log`, today's access log and Tomcat log; plus its Redis log). A log opens at its end
  (the last 256 KB) and is read on once a second while the tab is in view. Tint and toggles by level,
  a filter that keeps stack traces with their error, and a pause when you scroll up.
- **Search all files** (on a lane's Logs tab, or **Logs** in the sidebar for several lanes) finds whole entries
  in every log file, newest first, with plain text or a regex, by level and time. **Show around** opens the file
  at that entry; **Copy all for an agent** copies the results as text. `/` jumps to the search box.
- **Copy agent instructions** on a lane copies one line to paste to another agent:
  `Work in lane "<lane>". First read <lanes folder>/agent-instructions/<lane>.md and follow it.`
  The page writes that file for every finished lane: its code folders and branches, its address
  while it is running, its logs, and the rules (not the main checkouts, never :9090, no commits).
  The file is checked on every read of the page, and by the server itself while a command runs, so
  it is right when a start or reload ends even with the tab out of view. A change made in a terminal
  reaches it the next time the page is in view. It is deleted when the lane is removed. It is not
  inside the lane's own folder, because `semoss-env rm` deletes that folder and would fail on a file
  written into it at the wrong moment.

## Try it without touching real lanes

```bash
pnpm demo
```

Opens the same page on http://localhost:3210 against a throwaway folder (`.demo/`, rebuilt on every
start) with a stand-in for `semoss-env`. The page says "Demo data" at the top. To see failures, create
a lane that starts from `origin/broken-build`, or from a branch that does not exist.

## Checks

```bash
pnpm test
```

```bash
pnpm typecheck
```

## Where things are

- `kit/`: the lane tool itself, its Tomcat helper and setup scripts. Machine settings: `<lanes folder>/lanes.env`.
- `lib/lanes/logic.ts`: the rules (names, branch names, the exact command for each request). Tested.
- `lib/lanes/probes.ts`: everything read from the machine (processes, ports, git, Postgres, GitHub issues via `gh`).
- `lib/lanes/issue-links.ts`: which issue each lane was made for (`/api/issues` lists and reads issues).
- `lib/lanes/jobs.ts`, `job-runner.mjs`: running commands and keeping their output.
- `lib/lanes/logs.ts`: a lane's log files, read from a byte offset (`/api/logs/<lane>`).
- `lib/lanes/log-entries.ts`: how a log line is read (level, time, stack-trace lines belong to the entry above).
  `log-search.ts`: searching all of a lane's log files for whole entries (`/api/logs/<lane>/search`, `/around`). Tested.
- `lib/lanes/instructions.ts`: keeps the agent instruction files in step with the lanes. Their text
  is `agentInstructions` in `logic.ts`. Tested.
- `lib/lanes/state.ts`: the page's picture of the lanes. `lib/lanes/guard.ts`: only this Mac's own
  pages may call the API.
- Pages (`app/`): `/` the board, `/lanes/<lane>` one lane (tabs: overview, agent, logs, last command), `/issues`,
  `/reviews`, `/logs` (search the logs of several lanes), `/new` (`?issue=semoss-123` fills it in from an issue), `/setup`.
- `components/lanes/`: `shell.tsx` (sidebar and the port strip), `provider.tsx` (the one state poll every page shares),
  one `*-view.tsx` or `board.tsx` per page. `components/ui/`: shadcn-style parts, written by hand because the
  registry could not be reached; `npx shadcn@latest add <name>` can replace them later.
