"use client"

// Starting an agent from the page: pick which agent and where it opens (saved on this machine), then start it.
import { Loader2Icon, PlayIcon } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import * as React from "react"

import { Segmented, readJson } from "@/components/lanes/filters"
import { FAST_EASE, GlowCard } from "@/components/lanes/motion-primitives"
import { HoverBorderGradient } from "@/components/ui/hover-border-gradient"
import { AGENTS, type AgentKey, type WhereKey } from "@/lib/lanes/launch"
import type { Detected } from "@/lib/lanes/launcher"

const post = async (url: string, method: "POST" | "PUT", body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> => {
  try {
    const response = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
    return { ok: response.ok, data: (await response.json().catch(() => ({ error: `The server answered ${response.status}.` }))) as Record<string, unknown> }
  } catch {
    return { ok: false, data: { error: "This page lost contact with its server. Check that it is still running, then try again." } }
  }
}

/** Starts the saved agent in a lane right now (no picker): for the auto-start after a lane is made. */
export async function launchNow(task: string, prompt: string): Promise<{ ok: true; note: string } | { ok: false; error: string }> {
  const answer = await post("/api/launch", "POST", { task, prompt })
  return answer.ok ? { ok: true, note: String(answer.data.note ?? "") } : { ok: false, error: String(answer.data.error) }
}

/** What this machine can open, the saved choice, and a way to change it. */
export function useLauncher() {
  const [found, setFound] = React.useState<Detected | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  React.useEffect(() => {
    let stopped = false
    readJson<Detected>("/api/launch").then(
      (data) => !stopped && setFound(data),
      (failed: Error) => !stopped && setError(failed.message)
    )
    return () => {
      stopped = true
    }
  }, [])
  const agent: AgentKey | null = found ? (found.prefs.agent ?? found.fallback.agent) : null
  const where: WhereKey | null = found ? (found.prefs.where ?? found.fallback.where) : null
  async function choose(change: { agent?: AgentKey; where?: WhereKey }) {
    const answer = await post("/api/launch", "PUT", change)
    if (answer.ok) setFound(answer.data as unknown as Detected)
    else setError(String(answer.data.error))
  }
  return { found, error, agent, where, choose }
}

export function LaunchPicker({ launcher }: { launcher: ReturnType<typeof useLauncher> }) {
  const { found, agent, where, choose } = launcher
  if (!found || !agent) return null
  const agents = found.agents.filter((option) => option.found)
  const wheres = found.wheres.filter((option) => option.found)
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Agent</span>
        <Segmented label="Agent" value={agent} options={agents.map((option) => ({ value: option.key, label: option.label }))} onChange={(value) => choose({ agent: value })} />
      </div>
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Open in</span>
        <Segmented
          label="Open in"
          value={where ?? wheres[0]?.key ?? "terminal"}
          options={wheres.map((option) => ({ value: option.key, label: option.key === "desktop" ? `${AGENTS.find((a) => a.key === agent)?.appLabel ?? ""}` : option.label }))}
          onChange={(value) => choose({ where: value })}
        />
      </div>
    </div>
  )
}

/** Starts the agent in a lane with the prompt `build` makes (read when clicked, so GitHub text is current). */
export function StartAgent({ task, build, children }: { task: string; build: () => Promise<string>; children: React.ReactNode }) {
  const launcher = useLauncher()
  const [state, setState] = React.useState<{ busy: boolean; note: string | null; error: string | null }>({ busy: false, note: null, error: null })
  const { found, agent, where } = launcher
  const desktop = where === "desktop" && found?.agents.find((option) => option.key === agent)?.desktop
  const ready = Boolean(found?.supported && agent && where && (where !== "desktop" || desktop))

  async function start() {
    setState({ busy: true, note: null, error: null })
    let prompt = ""
    try {
      prompt = await build()
    } catch (failed) {
      return setState({ busy: false, note: null, error: (failed as Error).message })
    }
    const answer = await post("/api/launch", "POST", { task, prompt, agent, where })
    setState(answer.ok ? { busy: false, note: String(answer.data.note ?? "Started."), error: null } : { busy: false, note: null, error: String(answer.data.error) })
  }

  if (launcher.error) return <p className="text-sm text-destructive">{launcher.error}</p>
  if (!found) return null
  if (!ready) return <p className="text-sm text-muted-foreground">{found.supported ? "No agent or terminal was found on this machine. Copy a prompt instead." : "Starting an agent from the page works on macOS only. Copy a prompt instead."}</p>
  return (
    <div className="flex flex-col gap-2.5">
      <LaunchPicker launcher={launcher} />
      <div className="flex flex-wrap items-center gap-3">
        <HoverBorderGradient type="button" disabled={state.busy} onClick={start}>
          {state.busy ? <Loader2Icon aria-hidden className="animate-spin" /> : <PlayIcon aria-hidden />}
          {state.busy ? "Starting" : state.note ? "Start another" : children}
        </HoverBorderGradient>
        <AnimatePresence mode="wait">
          {state.note && (
            <motion.p
              key={state.note}
              role="status"
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: FAST_EASE }}
              className="text-sm text-muted-foreground"
            >
              {state.note}
            </motion.p>
          )}
        </AnimatePresence>
        {state.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
      </div>
    </div>
  )
}

/** The Setup page's section: what was found and what is chosen. */
export function LauncherSetup() {
  const launcher = useLauncher()
  const { found } = launcher
  return (
    <GlowCard as="section" variant="lanes">
      <div className="flex flex-col gap-3 p-4 text-sm">
        <div className="flex max-w-[64ch] flex-col gap-1">
          <h2 className="text-base font-semibold">Agent launcher</h2>
          <p className="text-pretty text-muted-foreground">
            The Start agent button on a lane opens your agent in a terminal on the lane&apos;s folder, with the prompt filled in. The choice is saved on this machine only.
          </p>
        </div>
        {launcher.error && <p className="text-destructive">{launcher.error}</p>}
        {found && !found.supported && <p>Opening an agent from the page works on macOS only.</p>}
        {found?.supported && (
          <>
            <LaunchPicker launcher={launcher} />
            <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-1.5">
              <dt className="text-muted-foreground">Agents found</dt>
              <dd>{found.agents.filter((option) => option.found).map((option) => option.label).join(", ") || "none"}</dd>
              <dt className="text-muted-foreground">Where it opens</dt>
              <dd>{found.wheres.filter((option) => option.found && option.key !== "desktop").map((option) => option.label).join(", ") || "no terminal found"}</dd>
              <dt className="text-muted-foreground">Desktop apps</dt>
              <dd>{found.agents.filter((option) => option.desktop).map((option) => AGENTS.find((a) => a.key === option.key)!.appLabel).join(", ") || "none"}</dd>
            </dl>
          </>
        )}
      </div>
    </GlowCard>
  )
}
