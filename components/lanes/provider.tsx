"use client"

// One picture of the lanes for every page: read every 2 s while a command runs, else every 5 s, never while the tab is hidden.
import * as React from "react"

import type { Draft } from "@/components/lanes/new-lane-form"
import type { ControllerState, JobSummary } from "@/lib/lanes/logic"

type Lanes = {
  state: ControllerState | null
  /** the last read failed: what is shown may be out of date */
  lost: boolean
  /** "Create x finished." and the like, for the screen reader's live region */
  news: string
  refresh: () => void
  /** stray command cards the user put away */
  dismissed: string[]
  dismiss: (id: string) => void
  /** the last create that was sent, so a failed one can be edited and sent again */
  lastDraft: Draft | null
  setLastDraft: (draft: Draft) => void
}

const LanesContext = React.createContext<Lanes | null>(null)

export const jobsIn = (state: ControllerState) =>
  [...state.lanes.map((lane) => lane.job), ...state.strayJobs, state.setup.runtimeBaseJob, state.setup.templateJob].filter((job): job is JobSummary => job !== null)

export function LanesProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<ControllerState | null>(null)
  const [lost, setLost] = React.useState(false)
  const [news, setNews] = React.useState("")
  const [dismissed, setDismissed] = React.useState<string[]>([])
  const [lastDraft, setLastDraft] = React.useState<Draft | null>(null)
  const reload = React.useRef(() => {})

  React.useEffect(() => {
    let stopped = false
    let latest = 0
    let again: ReturnType<typeof setTimeout> | undefined
    let running = new Map<string, string>() // commands last seen running: id -> title

    async function load() {
      const mine = ++latest
      clearTimeout(again)
      let next: ControllerState | null = null
      try {
        const response = await fetch("/api/state", { cache: "no-store" })
        if (response.ok) next = await response.json()
      } catch {}
      if (stopped || mine !== latest) return // a newer read is on its way

      setLost(next === null)
      if (next) {
        const jobs = jobsIn(next)
        const ended = [...running].flatMap(([id, title]) => {
          const job = jobs.find((other) => other.id === id)
          // a command that left the list with its lane (a finished remove) went well
          return job?.status === "running" ? [] : [`${title} ${!job || job.status === "done" ? "finished" : "failed"}.`]
        })
        if (ended.length) setNews(ended.join(" "))
        running = new Map(jobs.filter((job) => job.status === "running").map((job) => [job.id, job.title]))
        setState(next)
      }
      if (!document.hidden) again = setTimeout(load, running.size ? 2000 : 5000)
    }
    const onShow = () => {
      if (!document.hidden) load()
    }

    reload.current = load
    load()
    document.addEventListener("visibilitychange", onShow)
    return () => {
      stopped = true
      clearTimeout(again)
      document.removeEventListener("visibilitychange", onShow)
    }
  }, [])

  const value = React.useMemo<Lanes>(
    () => ({
      state,
      lost,
      news,
      refresh: () => reload.current(),
      dismissed,
      dismiss: (id) => setDismissed((old) => [...old, id]),
      lastDraft,
      setLastDraft,
    }),
    [state, lost, news, dismissed, lastDraft]
  )
  return <LanesContext.Provider value={value}>{children}</LanesContext.Provider>
}

export function useLanes(): Lanes {
  const lanes = React.useContext(LanesContext)
  if (!lanes) throw new Error("useLanes needs a LanesProvider above it.")
  return lanes
}

/** The state, for pages that only render once it has arrived (the shell waits for it). */
export function useLaneState(): ControllerState {
  const { state } = useLanes()
  if (!state) throw new Error("The lane state has not arrived yet.")
  return state
}
