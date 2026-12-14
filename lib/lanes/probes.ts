// Everything this app learns from the live machine (processes, ports, git, Postgres) goes through here,
// so `pnpm demo` can swap in stand-ins and never touch a real lane.
import { execFile } from "node:child_process"
import fs from "node:fs"
import net from "node:net"
import path from "node:path"
import { promisify } from "node:util"

import { readChanges, readFileDiff } from "./changes"
import { DEMO, ENVS_DIR, LANES_ROOT } from "./config"
import {
  DEV_REF,
  type FileChange,
  type FileDiff,
  GITHUB_REPOS,
  type Issue,
  type IssueRef,
  type IssueSummary,
  MAIN_PORT,
  type Pull,
  type PullFilter,
  type PullSummary,
  type RepoChanges,
  type RepoKey,
} from "./logic"

const run = promisify(execFile)

export type GitInfo = { branch: string; dirty: boolean }
export type PostgresInfo = { ok: boolean; template: boolean; error: string }
type Probes = {
  /** `ps` output, or null when processes cannot be read (then no lane state is guessed) */
  ps(): Promise<string | null>
  /** is the SEMOSS server on this port up and finished starting */
  ready(port: number): Promise<boolean>
  mainUp(): Promise<boolean>
  git(repo: string): Promise<GitInfo>
  refs(repo: string): Promise<string[]>
  /** what a checkout holds that dev does not: commits since it left dev, edits not committed, files not added; throws with git's message */
  changes(repo: string): Promise<RepoChanges>
  /** one of those files as a diff; `file` is whatever the browser sent */
  fileDiff(repo: string, file: string): Promise<FileDiff>
  postgres(constants: Record<string, string>): Promise<PostgresInfo>
  /** open issues of one repo, through the user's own gh login; throws with gh's message */
  issues(repo: RepoKey, search: string, mine: boolean): Promise<IssueSummary[]>
  issue(ref: IssueRef): Promise<Issue>
  pulls(repo: RepoKey, filter: PullFilter, search: string): Promise<PullSummary[]>
  pull(ref: IssueRef): Promise<Pull>
}

type GhPull = {
  number: number
  title: string
  url: string
  updatedAt: string
  isDraft?: boolean
  headRefName?: string
  baseRefName?: string
  labels?: { name: string }[]
  author?: { login: string } | null
  reviewDecision?: string
  state?: string
  body?: string
  additions?: number
  deletions?: number
  changedFiles?: number
}
const PULL_FIELDS = "number,title,url,updatedAt,isDraft,headRefName,baseRefName,labels,author,reviewDecision"
const pullOf = (repo: RepoKey, raw: GhPull): PullSummary => ({
  repo,
  number: raw.number,
  title: raw.title,
  url: raw.url,
  author: raw.author?.login ?? "unknown",
  updatedAt: raw.updatedAt,
  draft: raw.isDraft === true,
  head: raw.headRefName ?? "",
  base: raw.baseRefName ?? "",
  labels: (raw.labels ?? []).map((label) => label.name),
  reviewDecision: raw.reviewDecision ?? "",
})

// gh's JSON for one issue, as far as this page reads it
type GhIssue = {
  number: number
  title: string
  url: string
  state?: string
  body?: string
  updatedAt: string
  labels?: { name: string }[]
  assignees?: { login: string }[]
  author?: { login: string } | null
  comments?: { author?: { login: string } | null; body: string; createdAt: string }[]
}
const ISSUE_FIELDS = "number,title,url,labels,updatedAt,assignees,author"
const summaryOf = (repo: RepoKey, raw: GhIssue): IssueSummary => ({
  repo,
  number: raw.number,
  title: raw.title,
  url: raw.url,
  labels: (raw.labels ?? []).map((label) => label.name),
  updatedAt: raw.updatedAt,
  assignees: (raw.assignees ?? []).map((user) => user.login),
  author: raw.author?.login ?? "unknown",
})
async function gh(args: string[]) {
  try {
    return JSON.parse((await run("gh", args, { timeout: 20_000, maxBuffer: 32 * 1024 * 1024 })).stdout)
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT"
    throw new Error(missing ? "The GitHub CLI (gh) is not installed or not on this server's PATH." : `gh: ${firstLine(error)}`)
  }
}

const firstLine = (error: unknown) => {
  const { stderr, message } = error as { stderr?: string; message?: string }
  return (stderr || message || "unknown error").trim().split("\n")[0]
}

const real: Probes = {
  async ps() {
    try {
      // the same listing semoss-env reads
      return (await run("/bin/ps", ["-axww", "-o", "pid=,args="], { maxBuffer: 32 * 1024 * 1024 })).stdout
    } catch {
      return null
    }
  },
  async ready(port) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/Monolith/health/ready`, { cache: "no-store", signal: AbortSignal.timeout(1500) })
      return response.ok && /"startupComplete"\s*:\s*true/.test(await response.text())
    } catch {
      return false
    }
  },
  // "something listens on :9090", the same test make-runtime-base.sh uses before it refuses to run
  mainUp: () =>
    new Promise((resolve) => {
      const socket = net.connect({ host: "127.0.0.1", port: MAIN_PORT })
      const done = (up: boolean) => {
        socket.destroy()
        resolve(up)
      }
      socket.setTimeout(500, () => done(false))
      socket.once("connect", () => done(true))
      socket.once("error", () => done(false))
    }),
  async git(repo) {
    if (!fs.existsSync(repo)) return { branch: "missing", dirty: false }
    const git = async (...args: string[]) => (await run("git", args, { cwd: repo, maxBuffer: 32 * 1024 * 1024 })).stdout.trim()
    try {
      const [branch, sha, changes] = await Promise.all([git("branch", "--show-current"), git("rev-parse", "--short", "HEAD"), git("status", "--porcelain")])
      return { branch: branch || `detached@${sha}`, dirty: changes !== "" }
    } catch {
      return { branch: "unknown", dirty: false }
    }
  },
  async refs(repo) {
    try {
      const { stdout } = await run("git", ["for-each-ref", "--format=%(refname:short)", "refs/heads", "refs/remotes/origin"], { cwd: repo, maxBuffer: 32 * 1024 * 1024 })
      return stdout.split("\n").filter((ref) => ref && ref !== "origin/HEAD" && ref !== "origin")
    } catch {
      return []
    }
  },
  changes: (repo) => readChanges(repo, DEV_REF),
  fileDiff: (repo, file) => readFileDiff(repo, DEV_REF, file),
  async postgres(constants) {
    const template = constants.PG_TEMPLATE ?? ""
    if (!constants.PG_BIN || !/^[a-z_]+$/.test(template)) return { ok: false, template: false, error: "The Postgres path is not set in semoss-env." }
    try {
      // the same question semoss-env asks before it clones a lane database
      const { stdout } = await run(
        path.join(constants.PG_BIN, "psql"),
        ["-h", "localhost", "-U", "postgres", "-tAc", `SELECT 1 FROM pg_database WHERE datname = '${template}';`],
        { timeout: 5000, env: { ...process.env, PGCONNECT_TIMEOUT: "3" } }
      )
      return { ok: true, template: stdout.trim() === "1", error: "" }
    } catch (error) {
      return { ok: false, template: false, error: firstLine(error) }
    }
  },
  async issues(repo, search, mine) {
    // --flag=value, so a search that starts with "-" stays a search
    const args = ["issue", "list", "-R", GITHUB_REPOS[repo], "--state", "open", "--limit", "30", "--json", ISSUE_FIELDS]
    if (search) args.push(`--search=${search}`)
    if (mine) args.push("--assignee=@me")
    return ((await gh(args)) as GhIssue[]).map((raw) => summaryOf(repo, raw))
  },
  async issue({ repo, number }) {
    const raw = (await gh(["issue", "view", String(number), "-R", GITHUB_REPOS[repo], "--json", `${ISSUE_FIELDS},state,body,comments`])) as GhIssue
    return {
      ...summaryOf(repo, raw),
      state: raw.state ?? "",
      body: raw.body ?? "",
      comments: (raw.comments ?? []).map((comment) => ({ author: comment.author?.login ?? "unknown", body: comment.body, createdAt: comment.createdAt })),
    }
  },
  async pulls(repo, filter, search) {
    const args = ["pr", "list", "-R", GITHUB_REPOS[repo], "--state", "open", "--limit", "30", "--json", PULL_FIELDS]
    const words = [filter === "review" ? "review-requested:@me" : "", search].filter(Boolean).join(" ")
    if (words) args.push(`--search=${words}`)
    if (filter === "mine") args.push("--author=@me")
    return ((await gh(args)) as GhPull[]).map((raw) => pullOf(repo, raw))
  },
  async pull({ repo, number }) {
    const raw = (await gh(["pr", "view", String(number), "-R", GITHUB_REPOS[repo], "--json", `${PULL_FIELDS},state,body,additions,deletions,changedFiles`])) as GhPull
    return { ...pullOf(repo, raw), state: raw.state ?? "", body: raw.body ?? "", additions: raw.additions ?? 0, deletions: raw.deletions ?? 0, changedFiles: raw.changedFiles ?? 0 }
  },
}

// Made-up issues for `pnpm demo`; "you" is the demo user.
const DEMO_ISSUES: Issue[] = [
  { repo: "semoss", number: 3431, title: "[COLLABORATION] New work item gives no confirmation when it is created", labels: ["bug"], assignees: ["you"], body: "A new work item lands in a collapsed section, so nothing shows that it was made." },
  { repo: "semoss", number: 3418, title: "Model router drops the system prompt on streamed calls", labels: ["bug", "models"], assignees: [], body: "Streaming calls through the router lose the system prompt." },
  { repo: "monolith", number: 452, title: "Add a model endpoint beside the OpenAI and Anthropic ones", labels: ["enhancement"], assignees: ["you"], body: "One more endpoint shape for model calls." },
  { repo: "web", number: 2210, title: "Settings page loses its scroll position after saving", labels: [], assignees: [], body: "After Save the page jumps back to the top." },
].map((issue, index) => ({
  ...issue,
  repo: issue.repo as RepoKey,
  url: `https://github.com/${GITHUB_REPOS[issue.repo as RepoKey]}/issues/${issue.number}`,
  updatedAt: new Date(Date.now() - (index + 1) * 5 * 3600_000).toISOString(),
  author: "someone",
  state: "OPEN",
  comments: [{ author: "someone-else", body: "Seen this too.", createdAt: new Date(Date.now() - 3600_000).toISOString() }],
}))

const DEMO_PULLS: (Pull & { requested: boolean; mine: boolean })[] = [
  { repo: "semoss", number: 3440, title: "fix(collaboration): open the drivers section after a new work item", head: "fix-3431-new-work-item", base: "dev", requested: true, mine: false, additions: 48, deletions: 6, changedFiles: 3, reviewDecision: "REVIEW_REQUIRED", draft: false },
  { repo: "monolith", number: 455, title: "feat(model): typed model endpoint", head: "feat-452-model-endpoint", base: "dev", requested: false, mine: true, additions: 310, deletions: 12, changedFiles: 9, reviewDecision: "", draft: true },
  { repo: "web", number: 2215, title: "fix(settings): keep the scroll position after saving", head: "fix-2210-settings-scroll", base: "dev", requested: true, mine: false, additions: 21, deletions: 9, changedFiles: 2, reviewDecision: "CHANGES_REQUESTED", draft: false },
].map((pull, index) => ({
  ...pull,
  repo: pull.repo as RepoKey,
  url: `https://github.com/${GITHUB_REPOS[pull.repo as RepoKey]}/pull/${pull.number}`,
  author: pull.mine ? "you" : "someone",
  updatedAt: new Date(Date.now() - (index + 1) * 3 * 3600_000).toISOString(),
  labels: [],
  state: "OPEN",
  body: "What changed and how to try it.",
}))

// Made-up changes for `pnpm demo`: a Semoss checkout on a branch has one edit, and one with uncommitted changes also a new file.
const demoPatch = (path: string, ...lines: string[]) => [`diff --git a/${path} b/${path}`, ...lines].join("\n") + "\n"
const DEMO_CHANGES: { file: FileChange; text: string }[] = [
  {
    file: { path: "src/prerna/engine/impl/model/ModelRouter.java", added: 2, deleted: 1, untracked: false },
    text: demoPatch(
      "src/prerna/engine/impl/model/ModelRouter.java",
      "index 4f2a91c..c4ed3dc 100644",
      "--- a/src/prerna/engine/impl/model/ModelRouter.java",
      "+++ b/src/prerna/engine/impl/model/ModelRouter.java",
      "@@ -212,5 +212,6 @@ public class ModelRouter {",
      " \tfor (IModelEngine engine : this.engines) {",
      "-\t\treturn engine.ask(question);",
      "+\t\tif (!engine.isAvailable()) continue;",
      "+\t\treturn engine.ask(question, this.systemPrompt);",
      " \t}",
      ' \tthrow new IllegalStateException("No model engine is available");'
    ),
  },
  {
    file: { path: "src/prerna/engine/impl/model/RouterFallback.java", added: null, deleted: null, untracked: true },
    text: demoPatch(
      "src/prerna/engine/impl/model/RouterFallback.java",
      "new file mode 100644",
      "index 0000000..9be1d07",
      "--- /dev/null",
      "+++ b/src/prerna/engine/impl/model/RouterFallback.java",
      "@@ -0,0 +1,5 @@",
      "+package prerna.engine.impl.model;",
      "+",
      "+public interface RouterFallback {",
      "+\tIModelEngine next(IModelEngine failed);",
      "+}"
    ),
  },
]

// Stand-ins for `pnpm demo`: scripts/demo.mjs and its fake semoss-env keep demo-state.json up to date.
type DemoState = { mainUp: boolean; running: Record<string, { ready: boolean; port: number }>; git: Record<string, GitInfo>; refs: string[] }
const demoState = (): DemoState => JSON.parse(fs.readFileSync(path.join(LANES_ROOT, "demo-state.json"), "utf8"))
const demo: Probes = {
  async ps() {
    const java = (task: string) => `4242 /usr/bin/java -Dcatalina.base=${fs.realpathSync(path.join(ENVS_DIR, task, "tomcat"))} org.apache.catalina.startup.Bootstrap start`
    return Object.keys(demoState().running).map(java).join("\n")
  },
  ready: async (port) => Object.values(demoState().running).some((lane) => lane.port === port && lane.ready),
  mainUp: async () => demoState().mainUp,
  git: async (repo) => demoState().git[repo] ?? { branch: "missing", dirty: false },
  refs: async () => demoState().refs,
  async changes(repo) {
    const git = demoState().git[repo]
    if (!git) throw new Error("This checkout's folder is missing.")
    const edited = path.basename(repo) === "Semoss" && !git.branch.startsWith("detached@") // the made-up files are Java
    const mine = edited ? DEMO_CHANGES.filter(({ file }) => git.dirty || !file.untracked) : []
    return { base: "4f2a91c", files: mine.map(({ file }) => file), more: 0 }
  },
  fileDiff: async (_repo, file) => ({ text: DEMO_CHANGES.find((change) => change.file.path === file)?.text ?? "", cut: false }),
  postgres: async () => ({ ok: true, template: true, error: "" }),
  issues: async (repo, search, mine) =>
    DEMO_ISSUES.filter(
      (issue) => issue.repo === repo && (!mine || issue.assignees.includes("you")) && issue.title.toLowerCase().includes(search.toLowerCase())
    ),
  async issue({ repo, number }) {
    const found = DEMO_ISSUES.find((issue) => issue.repo === repo && issue.number === number)
    if (!found) throw new Error("gh: Could not resolve to an issue with that number.")
    return found
  },
  pulls: async (repo, filter, search) =>
    DEMO_PULLS.filter(
      (pull) =>
        pull.repo === repo &&
        (filter === "all" || (filter === "review" ? pull.requested : pull.mine)) &&
        pull.title.toLowerCase().includes(search.toLowerCase())
    ),
  async pull({ repo, number }) {
    const found = DEMO_PULLS.find((pull) => pull.repo === repo && pull.number === number)
    if (!found) throw new Error("gh: Could not resolve to a pull request with that number.")
    return found
  },
}

export const probes = DEMO ? demo : real
