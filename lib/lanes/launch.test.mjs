// Run with `pnpm test`.
import assert from "node:assert/strict"
import test from "node:test"

import { launcherScript, planLaunch, prefsOf, promptError, shq } from "./launch.ts"

const base = { task: "fix-1", dir: "/lanes/envs/fix-1", launcher: "/lanes/agent-launch/fix-1/launch.command", promptFile: "/lanes/agent-launch/fix-1/prompt.md", prompt: "Fix it.", bins: { claude: "/bin/claude", codex: "/bin/codex", hc: "/bin/hc", herdrApp: "/bin/herdr-app" }, suffix: "ab12" }

test("shq closes, escapes and reopens single quotes", () => {
  assert.equal(shq("a b"), "'a b'")
  assert.equal(shq("it's"), "'it'\\''s'")
  assert.equal(shq("$(rm -rf ~)"), "'$(rm -rf ~)'")
})

test("the launcher reads the prompt from its file, never from the command line", () => {
  const script = launcherScript({ agent: "claude", bin: "/bin/claude", dir: "/a b", promptFile: "/p/prompt.md", path: "/usr/bin:/bin", task: "fix-1", shell: "/bin/zsh" })
  assert.match(script, /^#!\/bin\/sh/)
  assert.match(script, /cd '\/a b' \|\| exit 1/)
  // the user's login shell runs it (so ~/.zshenv loads); the binary and prompt file are $0 and $1, not script text
  assert.ok(script.includes(`exec '/bin/zsh' -l -i -c 'exec "$0" "$(cat "$1")"' '/bin/claude' '/p/prompt.md'`))
  const agy = launcherScript({ agent: "antigravity", bin: "/bin/agy", dir: "/a", promptFile: "/p", path: "/bin", task: "x", shell: "/bin/zsh" })
  assert.ok(agy.includes(`'exec "$0" -i "$(cat "$1")"' '/bin/agy' '/p'`))
})

test("prompts: empty, huge, NUL and dash-first are refused", () => {
  assert.equal(promptError("Fix the login page."), null)
  for (const bad of ["", "  ", "-p x", "a\0b", "x".repeat(200_001), 5]) assert.ok(promptError(bad), String(bad).slice(0, 10))
})

test("each terminal gets its own commands", () => {
  const p = (where, agent = "claude") => planLaunch({ ...base, agent, where })
  assert.deepEqual(p("terminal").steps, [{ cmd: "open", args: ["-a", "Terminal", base.launcher] }])
  assert.deepEqual(p("iterm").steps, [{ cmd: "open", args: ["-a", "iTerm", base.launcher] }])
  const ghostty = p("ghostty").steps[0]
  assert.equal(ghostty.cmd, "osascript")
  assert.deepEqual(ghostty.args.slice(-2), [base.dir, "/bin/sh '/lanes/agent-launch/fix-1/launch.command'"])
  // the folder and command are script arguments, never part of the script text
  assert.ok(!ghostty.args.filter((_, i) => ghostty.args[i - 1] === "-e").join("\n").includes("fix-1"))
  assert.deepEqual(p("warp").steps, [{ cmd: "open", args: ["-a", "Warp", base.launcher] }])
  assert.deepEqual(p("wezterm").steps[0].args, ["-na", "WezTerm", "--args", "start", "--cwd", base.dir, "--", "/bin/sh", base.launcher])
  assert.deepEqual(p("kitty").steps[0].args, ["-na", "kitty", "--args", "--directory", base.dir, "/bin/sh", base.launcher])
  assert.deepEqual(p("alacritty").steps[0].args, ["-na", "Alacritty", "--args", "--working-directory", base.dir, "-e", "/bin/sh", base.launcher])
  // Herdr: a visible space in its window; without herdr-app a background terminal that hc keeps alive
  const herdr = p("herdr", "codex")
  assert.deepEqual(herdr.steps[0], { cmd: "open", args: ["-a", "Herdr"] })
  assert.equal(herdr.steps[1].cmd, "/bin/herdr-app")
  assert.deepEqual(herdr.steps[1].args.slice(0, 6), ["do", "space.new", "--name", "codex-fix-1-ab12", "--folder", base.dir])
  assert.deepEqual(JSON.parse(herdr.steps[1].args[7]), ["/bin/sh", base.launcher])
  const bg = planLaunch({ ...base, agent: "codex", where: "herdr", bins: { hc: "/bin/hc" } })
  assert.equal(bg.steps[0].cmd, "/bin/hc")
  assert.deepEqual(bg.steps[0].args.slice(0, 5), ["run", "--bg", "--json", "--no-parent", "--cwd"])
  assert.match(bg.note, /hc attach codex-fix-1-ab12/)
  assert.ok(planLaunch({ ...base, agent: "claude", where: "herdr", bins: {} }).error)
})

test("a long lane name still gives a valid Herdr name", () => {
  const name = (plan) => plan.steps[1].args[plan.steps[1].args.indexOf("--name") + 1]
  const found = name(planLaunch({ ...base, agent: "antigravity", where: "herdr", task: "a".repeat(32) }))
  assert.match(found, /^[a-z0-9_-]{1,32}$/)
})

test("desktop apps: Claude and Codex by link, Antigravity by opening the folder and copying the prompt", () => {
  const claude = planLaunch({ ...base, agent: "claude", where: "desktop", prompt: "Fix & test it" })
  assert.equal(claude.copied, false)
  const url = claude.steps[0].args[0]
  assert.ok(url.startsWith("claude://code/new?q=Fix%20%26%20test%20it&folder=%2Flanes%2Fenvs%2Ffix-1"))
  const long = planLaunch({ ...base, agent: "claude", where: "desktop", prompt: "x".repeat(9000) })
  assert.match(decodeURIComponent(long.steps[0].args[0]), /Read \/lanes\/agent-launch\/fix-1\/prompt.md and do what it says/)
  const codex = planLaunch({ ...base, agent: "codex", where: "desktop", prompt: "Fix & test it" })
  assert.deepEqual(codex.steps, [{ cmd: "open", args: ["codex://new?prompt=Fix%20%26%20test%20it&path=%2Flanes%2Fenvs%2Ffix-1"] }])
  assert.equal(codex.copied, false)
  assert.match(decodeURIComponent(planLaunch({ ...base, agent: "codex", where: "desktop", prompt: "x".repeat(9000) }).steps[0].args[0]), /Read \/lanes\/agent-launch\/fix-1\/prompt.md/)
  const agy = planLaunch({ ...base, agent: "antigravity", where: "desktop" })
  assert.deepEqual(agy.steps[1], { cmd: "pbcopy", args: [], stdin: "Fix it." })
  assert.equal(agy.copied, true)
  assert.deepEqual(planLaunch({ ...base, agent: "antigravity", where: "desktop" }).steps[0], { cmd: "open", args: ["-a", "Antigravity", base.dir] })
})

test("prefs keep only known choices", () => {
  assert.deepEqual(prefsOf({ agent: "codex", where: "herdr" }), { agent: "codex", where: "herdr" })
  assert.deepEqual(prefsOf({ agent: "rm", where: 3 }), { agent: null, where: null })
  assert.deepEqual(prefsOf(null), { agent: null, where: null })
})
