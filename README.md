# SEMOSS Lanes

A page for the lanes kit (`~/Documents/SEMOSS/workspace/.lanes`): create and start lanes, name their
branches, see which ports are in use, reload, stop, reset or remove a lane, follow a lane's server logs
live, and send another agent to a lane with one line.

It only runs `semoss-env` and the two setup scripts for you. Those live in [`kit/`](kit/README.md); install them
into your lanes folder with `kit/install.sh <lanes folder>`. It never starts, stops or changes the
main server on :9090. The only files it writes are its own, all in the lanes folder: the job records
in `ui-jobs`, the lanes' agent instructions in `agent-instructions`, which issue (or pull request) a lane was made for in `ui-issues`,
the prompt and launcher script of each agent it starts in `agent-launch`, and your agent and terminal choice in `ui-prefs.json`.

**Configuration.** Full lanes read main's current settings when you create them, including scheduler and Redis
feature flags. **Disable scheduled jobs in this lane** also disables Teamwork routines. The default scheduler
database starts empty to avoid running main's jobs twice. In **Database and Redis**, copying scheduler data can
cause jobs to run as soon as the lane starts. Other integrations can still contact real services.

To refresh an existing full lane, choose **Stop**, then **More actions > Sync config**. The kit backs up the
configuration it replaces and leaves the lane stopped. It keeps code, databases, Redis data and existing jobs.
**Review those jobs before starting**, especially on older lanes where scheduling used to be disabled.
**Reset data** replaces the lane's data. See [what sync changes and how to preview it](kit/README.md#sync-an-existing-lane).

**Git checkout.** Choose **Worktree** or **Full clone** when creating a lane from New lane, Issues or Reviews.
The first choice is Worktree. The browser remembers your last selection. Existing lanes keep their own setting,
shown on the board and in **Overview**.

- **Worktree** saves disk space by sharing Git history and local branches. Git lets one folder at a time use a branch.
- **Full clone** copies the history locally and keeps branches separate. Your main checkout can stay on the same
  branch name. The lane starts at **Start from** even when the name matches an existing branch. To pick up a local
  branch's commits, use that branch as the start point. Uncommitted edits stay in their original folder.

For a full clone, open the lane's repo folder in both GitHub Desktop and VS Code. Copy its path from **Overview**.
Push work you want to keep before removing the lane. Removal checks for unpushed commits and stashes.
If you only need to free a port, **Stop** keeps all the code and data.

**Issues.** Open issues of SEMOSS/Semoss, SEMOSS/Monolith and SEMOSS/semoss-ui (or paste a link). **Make a lane for
it** fills in the new-lane form: lane `semoss-123`, branch `fix-123-<title>` (`feat-` unless the issue looks like a
bug) from `origin/dev`, with the issue's repo ticked. The lane's **Agent** tab then has **Copy issue prompt**: the
lane, the steps, and the issue with its comments, read from GitHub at that moment.

**Reviews.** Open pull requests (asking for your review, yours, or all). **Review in a lane** checks the pull request's
head out into a lane of its own (`rev-semoss-123`; read-only, started so you can try it; a semoss-ui one needs no server),
and then **Start review agent** opens your agent on it. **Copy review prompt** hands any agent a read-only review: it reads
the diff with `gh`, edits nothing and posts nothing. On Issues, once a lane exists, **Start agent on this issue** is on the
issue itself.

**Start agent.** A lane's **Agent** tab starts your agent (Claude Code, Codex or Antigravity) on the lane's folder with the
prompt filled in: the issue prompt for an issue lane, otherwise "work in this lane". Pick where it opens: Herdr
(a terminal that keeps running without a window), Ghostty, Warp, iTerm, WezTerm, kitty, Alacritty, Terminal, or the agent's desktop app (Claude and Codex by link, with the folder and prompt
filled in but not sent; Antigravity opens the folder and puts the prompt on your clipboard. The Codex app is the ChatGPT app). The page finds what is installed, and the
choice is saved on this Mac in `ui-prefs.json`. The prompt goes in a file the agent reads, never on a command line,
and the agent starts in its normal mode, so it asks before it runs anything. **Setup** shows what was found. macOS only.

**Create and hand off.** The new-lane form (from an issue) and **Review in a lane** have a tick, on by default: *Then start my agent on it when the lane is ready* (with the agent and terminal pickers). The page remembers the request in this browser, and when the lane's create command has finished it builds the prompt from GitHub and starts your agent, from any page. If the create fails, the agent is not started and a notice says so.

GitHub is read with your own `gh` login, so `gh auth status` must be good on this Mac.

## Run it

```bash
pnpm dev
```

Then open http://localhost:3000. The server listens on this Mac only (127.0.0.1).

- A different lanes folder: `LANES_ROOT=/path/to/.lanes pnpm dev`
- Each button click is one job. Its record and output are kept in `<lanes folder>/ui-jobs`
  (the newest 40). Jobs keep running if this server restarts.
- **Build UI** (a lane's `...` menu, when the lane has its own SemossWeb folder) runs `pnpm run build` there, or one
  app with **Only client / collaboration / playground**, so the lane's pages show its own UI instead of the main
  server's. The first build restarts a running lane once; later builds show up on a browser reload.
- **Changes** on a lane's page lists what each of its checkouts changed since it left `origin/dev` (as this Mac last
  fetched it): its commits, edits that are not committed, and new files that are not added yet. Click a file for its
  diff; **Refresh** asks git again. Git only reads there, so nothing in the checkout changes.
- **Show logs** on a lane follows its server's own log files (`<lane>/tomcat/logs`: `catalina.out`,
  `semossLog.log`, today's access log and Tomcat log; plus its Redis log). A log opens at its end
  (the last 256 KB) and is read on once a second while the tab is in view. Tint and toggles by level,
  a filter that keeps stack traces with their error, and a pause when you scroll up.
- **Logs** in the sidebar also covers the main server (:9090): its Tomcat logs in `apache-tomcat-*/logs`, to watch live or
  search. Read-only; the page never starts, stops or changes it. (The name `main` is reserved, so no lane can clash with it.)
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
- `lib/lanes/launch.ts`: which agent opens where, and the exact commands for each pair. Tested. `launcher.ts`: what is installed,
  the saved choice, running the commands (`/api/launch`).
- `lib/lanes/changes.ts`: what a checkout changed since it left dev, asked of git (`/api/changes/<lane>/<repo>`). Tested.
- `lib/lanes/logs.ts`: a lane's log files, read from a byte offset (`/api/logs/<lane>`).
- `lib/lanes/log-entries.ts`: how a log line is read (level, time, stack-trace lines belong to the entry above).
  `log-search.ts`: searching all of a lane's log files for whole entries (`/api/logs/<lane>/search`, `/around`). Tested.
- `lib/lanes/instructions.ts`: keeps the agent instruction files in step with the lanes. Their text
  is `agentInstructions` in `logic.ts`. Tested.
- `lib/lanes/state.ts`: the page's picture of the lanes. `lib/lanes/guard.ts`: only this Mac's own
  pages may call the API.
- Pages (`app/`): `/` the board, `/lanes/<lane>` one lane (tabs: overview, agent, changes, logs, last command), `/issues`,
  `/reviews`, `/logs` (search the logs of several lanes), `/new` (`?issue=semoss-123` fills it in from an issue), `/setup`.
- `components/lanes/`: `shell.tsx` (sidebar and the port strip), `provider.tsx` (the one state poll every page shares),
  one `*-view.tsx` or `board.tsx` per page. `components/ui/`: shadcn-style parts, written by hand because the
  registry could not be reached; `npx shadcn@latest add <name>` can replace them later.
