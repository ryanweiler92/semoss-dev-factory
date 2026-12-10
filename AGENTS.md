<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## This repo

- `kit/` is the lane tool (`semoss-env`, `lane-tomcat.sh`, setup scripts). The page only runs it. Machines that ran
  `kit/install.sh` have `<lanes root>/bin` and `scripts` symlinked to this clone, so the checked-out branch is the live tool.
- Machine-specific values (paths, hostnames, keys) never go in git; they belong in `<lanes root>/lanes.env`
  (`kit/lanes.env.example`).
- The page asks the tool for its settings and rules (`semoss-env config --json`, `semoss-env db-plan --json`) instead
  of parsing it. Where the page mirrors a rule (`dbSettingsFor`, `TASK_RE`, slot ports in `lib/lanes/logic.ts`),
  change the tool and the page together.
- Checks: `pnpm typecheck`, `pnpm test`, `pnpm lint`; `python3 -c "import ast; ast.parse(open('kit/bin/semoss-env').read())"`
  and `bash -n` for the shell scripts. Source files are ASCII only.
