// Starting an agent in a lane: which agent, where it opens, and the exact commands for that pair.
// Pure rules (no files, no processes) so they can be tested; lib/lanes/launcher.ts does the machine side.
// The prompt never goes on a command line: it is written to a file and the launcher script reads it with
// "$(cat file)", so quoting, length and odd characters in issue text cannot change what runs.

export const AGENTS = [
  // app: the name of the installed desktop app (Codex's is the ChatGPT app); appLabel: what the page calls it
  { key: "claude", label: "Claude Code", bin: "claude", app: "Claude", appLabel: "Claude app" },
  { key: "codex", label: "Codex", bin: "codex", app: "ChatGPT", appLabel: "Codex app" },
  { key: "antigravity", label: "Antigravity", bin: "agy", app: "Antigravity", appLabel: "Antigravity app" },
] as const
export type AgentKey = (typeof AGENTS)[number]["key"]

// terminals open the agent's own interface; "desktop" opens the agent's desktop app on the lane's folder
export const WHERES = [
  { key: "herdr", label: "Herdr", app: "Herdr" },
  { key: "ghostty", label: "Ghostty", app: "Ghostty" },
  { key: "warp", label: "Warp", app: "Warp" },
  { key: "iterm", label: "iTerm", app: "iTerm" },
  { key: "wezterm", label: "WezTerm", app: "WezTerm" },
  { key: "kitty", label: "kitty", app: "kitty" },
  { key: "alacritty", label: "Alacritty", app: "Alacritty" },
  { key: "terminal", label: "Terminal", app: "Terminal" },
  { key: "desktop", label: "Desktop app", app: "" },
] as const
export type WhereKey = (typeof WHERES)[number]["key"]

export type Prefs = { agent: AgentKey | null; where: WhereKey | null }
export type Step = { cmd: string; args: string[]; stdin?: string; delayMs?: number }
export type Plan = { steps: Step[]; copied: boolean; note: string }

export const MAX_PROMPT = 200_000
// the Claude desktop link is capped near 14,000 characters; longer prompts go in as a pointer to the file
const MAX_LINK_PROMPT = 8_000

export const isAgent = (value: unknown): value is AgentKey => AGENTS.some((agent) => agent.key === value)
export const isWhere = (value: unknown): value is WhereKey => WHERES.some((where) => where.key === value)

export function prefsOf(raw: unknown): Prefs {
  const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  return { agent: isAgent(body.agent) ? body.agent : null, where: isWhere(body.where) ? body.where : null }
}

/** One word for sh: single quotes, with any single quote inside closed, escaped and reopened. */
export const shq = (text: string) => `'${text.replaceAll("'", "'\\''")}'`

/** Why a prompt cannot be sent, or null. */
export function promptError(prompt: unknown): string | null {
  if (typeof prompt !== "string" || !prompt.trim()) return "There is nothing to send the agent."
  if (prompt.length > MAX_PROMPT) return "That prompt is too long to send."
  if (prompt.includes("\0")) return "That prompt has a character that cannot be sent."
  // the prompt is one argument; one that starts with a dash could be read as an option
  if (prompt.trimStart().startsWith("-")) return "A prompt cannot start with a dash."
  return null
}

// The agent's own command line. It runs in the user's login shell so their profile loads (an API key or a
// proxy set in ~/.zshenv or ~/.zshrc must reach the agent: a bare sh would start it logged out). The binary
// and the prompt file arrive as $0 and $1, so no path or prompt text is ever part of the shell's script.
function agentLine(agent: AgentKey, bin: string, promptFile: string, shell: string): string {
  const inner = agent === "antigravity" ? 'exec "$0" -i "$(cat "$1")"' : 'exec "$0" "$(cat "$1")"'
  return `exec ${shq(shell)} -l -i -c ${shq(inner)} ${shq(bin)} ${shq(promptFile)}`
}

/** The script a terminal runs. It is also the .command file Terminal and iTerm open. */
export function launcherScript(o: { agent: AgentKey; bin: string; dir: string; promptFile: string; path: string; task: string; shell: string }): string {
  const label = AGENTS.find((agent) => agent.key === o.agent)!.label
  return [
    "#!/bin/sh",
    `# Written by the lanes page: ${label} in lane ${o.task.replace(/[^a-z0-9-]/g, "")}. Safe to delete.`,
    `export PATH=${shq(o.path)}`,
    `cd ${shq(o.dir)} || exit 1`,
    agentLine(o.agent, o.bin, o.promptFile, o.shell),
    "",
  ].join("\n")
}

export type PlanInput = {
  agent: AgentKey
  where: WhereKey
  task: string
  dir: string
  launcher: string // the launcher script (executable)
  promptFile: string
  prompt: string
  bins: Partial<Record<AgentKey | "hc" | "herdrApp", string>> // absolute paths of what was found
  suffix: string // 4 hex characters, so Herdr terminal names do not collide
}

/** The commands that open the agent, or why they cannot. */
export function planLaunch(o: PlanInput): Plan | { error: string } {
  const label = AGENTS.find((agent) => agent.key === o.agent)!.label
  const sh = ["/bin/sh", o.launcher]

  if (o.where === "desktop") {
    // both apps fill the prompt in without sending it; a long one goes in as a pointer to the file
    const q = o.prompt.length <= MAX_LINK_PROMPT ? o.prompt : `Read ${o.promptFile} and do what it says.`
    if (o.agent === "claude") {
      // the app asks the user to confirm the folder
      const url = `claude://code/new?q=${encodeURIComponent(q)}&folder=${encodeURIComponent(o.dir)}`
      return { steps: [{ cmd: "open", args: [url] }], copied: false, note: "Claude opened with the prompt filled in. Confirm the folder, then press Enter." }
    }
    if (o.agent === "codex") {
      const url = `codex://new?prompt=${encodeURIComponent(q)}&path=${encodeURIComponent(o.dir)}`
      return { steps: [{ cmd: "open", args: [url] }], copied: false, note: "Codex opened on the lane's folder with the prompt filled in. Press Enter to send it." }
    }
    // Antigravity has no link that takes a prompt
    return {
      steps: [{ cmd: "open", args: ["-a", "Antigravity", o.dir] }, { cmd: "pbcopy", args: [], stdin: o.prompt }],
      copied: true,
      note: `${label} opened on the lane's folder. The prompt is on your clipboard: paste it in.`,
    }
  }

  // these open the launcher file as a document, so they reuse the running app (a new window or tab)
  const opensFile = { terminal: "Terminal", iterm: "iTerm", warp: "Warp" } as const
  if (o.where in opensFile) {
    const app = opensFile[o.where as keyof typeof opensFile]
    return { steps: [{ cmd: "open", args: ["-a", app, o.launcher] }], copied: false, note: `${label} is starting in ${app}.` }
  }
  // Ghostty ignores opened files; its AppleScript makes a new window in the running app. The folder and command are
  // arguments of the script (not part of its text), so nothing in them is ever read as script
  if (o.where === "ghostty") {
    const script = [
      "on run argv",
      'tell application "Ghostty"',
      "set cfg to new surface configuration from {initial working directory:(item 1 of argv), command:(item 2 of argv), wait after command:true}",
      "new window with configuration cfg",
      "activate",
      "end tell",
      "end run",
    ]
    return {
      steps: [{ cmd: "osascript", args: [...script.flatMap((line) => ["-e", line]), o.dir, `/bin/sh ${shq(o.launcher)}`] }],
      copied: false,
      note: `${label} is starting in Ghostty.`,
    }
  }
  // these have no document handler, so each launch is a new instance with the command as its arguments
  const commandLine: Partial<Record<WhereKey, [app: string, args: string[]]>> = {
    wezterm: ["WezTerm", ["start", "--cwd", o.dir, "--", ...sh]],
    kitty: ["kitty", ["--directory", o.dir, ...sh]],
    alacritty: ["Alacritty", ["--working-directory", o.dir, "-e", ...sh]],
  }
  const line = commandLine[o.where]
  if (line) return { steps: [{ cmd: "open", args: ["-na", line[0], "--args", ...line[1]] }], copied: false, note: `${label} is starting in ${line[0]}.` }

  // herdr: a new space in its window, named for the lane, running the launcher. Without herdr-app the terminal still
  // runs (hc keeps it alive) but no window shows it; hc attach takes it over.
  const name = `${o.agent}-${o.task}`.replace(/[^a-z0-9_-]/g, "-").slice(0, 27) + `-${o.suffix}`
  if (o.bins.herdrApp)
    return {
      steps: [
        { cmd: "open", args: ["-a", "Herdr"] },
        { cmd: o.bins.herdrApp, args: ["do", "space.new", "--name", name, "--folder", o.dir, "--argv", JSON.stringify(sh)], delayMs: 1500 },
      ],
      copied: false,
      note: `${label} is open in Herdr as the space "${name}".`,
    }
  const hc = o.bins.hc
  if (!hc) return { error: "Herdr's commands (herdr-app, hc) were not found." }
  return {
    steps: [{ cmd: hc, args: ["run", "--bg", "--json", "--no-parent", "--cwd", o.dir, "--name", name, "--label", `lane=${o.task}`, "--", ...sh] }],
    copied: false,
    note: `${label} is running in Herdr as "${name}" without a window. Take it over with: hc attach ${name}`,
  }
}
