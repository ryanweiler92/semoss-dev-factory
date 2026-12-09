"use client"

import { InfoIcon, PlusIcon, TriangleAlertIcon } from "lucide-react"
import * as React from "react"

import { LaneLine, ago, sendCommand, useNow } from "@/components/lanes/bits"
import { JobPanel } from "@/components/lanes/job-output"
import { LaneCard, StrayJobCard, laneStatus } from "@/components/lanes/lane-card"
import { BLANK_DRAFT, type Draft, NewLaneForm } from "@/components/lanes/new-lane-form"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { type ControllerState, type JobSummary, MAIN_PORT } from "@/lib/lanes/logic"
import { cn } from "@/lib/utils"

const jobsIn = (state: ControllerState) =>
  [...state.lanes.map((lane) => lane.job), ...state.strayJobs, state.setup.runtimeBaseJob, state.setup.templateJob].filter((job) => job !== null)

/** Keeps the page's picture of the lanes fresh: every 2 s while a command runs, else every 5 s, never while the tab is hidden. */
function useLanes() {
  const [state, setState] = React.useState<ControllerState | null>(null)
  const [lost, setLost] = React.useState(false)
  const [news, setNews] = React.useState("")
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

  const refresh = React.useCallback(() => reload.current(), [])
  return { state, lost, news, refresh }
}

function Logo() {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className="size-9 shrink-0 rounded-xl bg-primary text-primary-foreground">
      <path d="M12 6v20M20 6v20" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" />
    </svg>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex min-h-svh w-full max-w-6xl flex-col gap-8 px-4 py-6 sm:px-6 sm:py-10">{children}</div>
}

function RoadRow({ port, tone, name, href, word }: { port: number; tone: "ready" | "busy" | "off"; name: string; href?: string; word?: string }) {
  return (
    <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5 text-sm">
      <span
        aria-hidden
        className={cn("size-2.5 rounded-full", tone === "ready" ? "bg-ready" : tone === "busy" ? "bg-busy" : "border border-foreground/45")}
      />
      <span className="font-mono text-[13px] font-semibold tabular-nums">{port}</span>
      {href ? (
        <a href={href} title={name} className="-my-1 truncate py-1 font-medium underline decoration-foreground/30 hover:decoration-foreground">
          {name}
        </a>
      ) : (
        <span className={cn("truncate", word ? "font-medium" : "text-muted-foreground")}>{name}</span>
      )}
      {word && <span className="text-muted-foreground">{word}</span>}
    </div>
  )
}

/** The four ports as lanes of a road: who is on each right now. */
function Road({ state }: { state: ControllerState }) {
  return (
    <section aria-labelledby="road-title" className="order-1 flex flex-col gap-3">
      <h2 id="road-title" className="text-lg font-semibold">
        Running now
      </h2>
      <div className="overflow-hidden rounded-3xl border bg-card py-1 text-card-foreground">
        <RoadRow port={MAIN_PORT} tone={state.mainUp ? "ready" : "off"} name="Main server" word={state.mainUp ? "Running" : "Stopped"} />
        {state.slots.map(({ slot, http, lane }) => {
          const found = state.lanes.find((other) => other.task === lane)
          const status = found && laneStatus(found)
          return (
            <React.Fragment key={slot}>
              <LaneLine className="mx-4" />
              {found && status ? (
                <RoadRow port={http} tone={status.tone === "ready" ? "ready" : "busy"} name={found.task} href={`#lane-${found.task}`} word={status.word} />
              ) : (
                <RoadRow port={http} tone="off" name="Free" />
              )}
            </React.Fragment>
          )
        })}
      </div>
      <p className="text-sm text-pretty text-muted-foreground">Three lanes can run at once. A stopped lane holds no port.</p>
    </section>
  )
}

function SetupRow({
  title,
  action,
  label,
  blocked,
  job,
  primary,
  onChanged,
  children,
}: {
  title: string
  action: "setup-runtime-base" | "setup-template-db"
  label: string
  /** why the button cannot be used right now */
  blocked?: string | false
  job: JobSummary | null
  primary?: boolean
  onChanged: () => void
  children: React.ReactNode
}) {
  const now = useNow()
  const [sending, setSending] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const running = job?.status === "running"
  // a run that went wrong stays in view for a quarter of an hour; one that went well shows in the text above
  const showJob = job && (running || (job.status !== "done" && now - Date.parse(job.endedAt ?? job.startedAt) < 15 * 60_000))

  async function run() {
    setSending(true)
    setError(await sendCommand({ action }))
    setSending(false)
    onChanged()
  }

  return (
    <div>
      <div className="flex flex-col items-start gap-2 p-4 text-sm">
        <h3 className="font-medium">{title}</h3>
        <p className="text-pretty text-muted-foreground">{children}</p>
        <Button variant={primary ? "default" : "outline"} size="sm" disabled={sending || running || Boolean(blocked)} onClick={run}>
          {label}
        </Button>
        {blocked && <p className="text-pretty">{blocked}</p>}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
      {showJob && <JobPanel key={job.id} job={job} />}
    </div>
  )
}

function Setup({ state, onChanged }: { state: ControllerState; onChanged: () => void }) {
  const now = useNow()
  const { runtimeBase, postgres, runtimeBaseJob, templateJob } = state.setup
  const mainUp = state.mainUp && `The main server is running on port ${MAIN_PORT}. Stop it first, so the copy is not taken while it writes.`
  return (
    <section id="setup" aria-labelledby="setup-title" className="order-3 flex scroll-mt-6 flex-col gap-3">
      <h2 id="setup-title" className="text-lg font-semibold">
        Setup
      </h2>
      <div className="overflow-hidden rounded-3xl border bg-card text-card-foreground">
        <SetupRow
          title="Runtime base"
          action="setup-runtime-base"
          label={runtimeBase ? "Refresh" : "Make runtime base"}
          primary={!runtimeBase}
          blocked={mainUp}
          job={runtimeBaseJob}
          onChanged={onChanged}
        >
          {runtimeBase
            ? `The copy of the main server's files that every new lane and every data reset starts from. Made ${ago(runtimeBase, now) || "earlier"}.`
            : "Not made yet. It is the copy of the main server's files that every new lane starts from, so no lane can be created without it."}
        </SetupRow>
        <LaneLine className="mx-4" />
        <SetupRow
          title="Template database"
          action="setup-template-db"
          label={postgres.template ? "Rebuild" : "Make template database"}
          job={templateJob}
          onChanged={onChanged}
        >
          {!postgres.ok
            ? `Postgres did not answer: ${postgres.error}`
            : postgres.template
              ? "Made. New lanes copy their database from it. Rebuild it when new lanes should start from the main database as it is now."
              : "Not made yet. Lanes work without it, but each new lane then copies the main database the slow way."}
        </SetupRow>
      </div>
    </section>
  )
}

export function LanesApp() {
  const { state, lost, news, refresh } = useLanes()
  // the open create form; null while it is closed
  const [draft, setDraft] = React.useState<Draft | null>(null)
  // the last create that was sent, so one that failed can be edited and sent again
  const [sent, setSent] = React.useState<Draft | null>(null)
  const [dismissed, setDismissed] = React.useState<string[]>([])

  if (!state)
    return (
      <Shell>
        <div role="status" className="flex max-w-sm flex-col gap-3 text-sm">
          <p>{lost ? "Cannot reach this page's server. Check that it is still running. Trying again every few seconds." : "Reading your lanes…"}</p>
          <LaneLine busy={!lost} />
        </div>
      </Shell>
    )

  const strays = state.strayJobs.filter((job) => !dismissed.includes(job.id))
  const cannotCreate = !state.toolFound || !state.setup.runtimeBase
  const newLaneButton = (id?: string) => (
    <Button id={id} size="lg" disabled={cannotCreate} onClick={() => setDraft((open) => open ?? BLANK_DRAFT)}>
      <PlusIcon data-icon="inline-start" />
      New lane
    </Button>
  )

  return (
    <Shell>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 items-center gap-3">
          <Logo />
          <div className="min-w-0">
            <h1 className="text-2xl leading-tight font-semibold tracking-tight">SEMOSS Lanes</h1>
            <p className="truncate font-mono text-xs text-muted-foreground" title={state.root}>
              {state.root.replace(/^\/Users\/[^/]+/, "~")}
            </p>
          </div>
        </div>
        {newLaneButton("new-lane")}
      </header>

      <p role="status" aria-live="polite" className="sr-only">
        {news}
      </p>

      {(state.demo || lost || state.problems.length > 0 || (state.toolFound && !state.setup.runtimeBase)) && (
        <div className="flex flex-col gap-3">
          {state.demo && (
            <Alert role="note">
              <InfoIcon aria-hidden />
              <AlertTitle>Demo data</AlertTitle>
              <AlertDescription>These lanes are stand-ins made by pnpm demo. Nothing on this page touches your real SEMOSS.</AlertDescription>
            </Alert>
          )}
          {lost && (
            <Alert>
              <TriangleAlertIcon aria-hidden className="text-busy" />
              <AlertTitle>Lost contact with this page&apos;s server</AlertTitle>
              <AlertDescription>What you see may be out of date. Trying again every few seconds.</AlertDescription>
            </Alert>
          )}
          {state.problems.map((problem) => (
            <Alert key={problem} variant="destructive">
              <TriangleAlertIcon aria-hidden />
              <AlertTitle>Something is in the way</AlertTitle>
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          ))}
          {state.toolFound && !state.setup.runtimeBase && (
            <Alert role="note">
              <InfoIcon aria-hidden />
              <AlertTitle>One step before your first lane</AlertTitle>
              <AlertDescription>
                Every lane starts from a copy of the main server&apos;s files, and that copy has not been made yet.
                <a href="#setup" className="font-medium underline">
                  Make it under Setup
                </a>
              </AlertDescription>
            </Alert>
          )}
        </div>
      )}

      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[17.5rem_minmax(0,1fr)] lg:items-start lg:gap-10">
        {/* on a phone its two parts sit above and below the lanes; on a wide screen they are one rail at the side */}
        <div className="contents lg:sticky lg:top-6 lg:flex lg:max-h-[calc(100svh-3rem)] lg:flex-col lg:gap-8 lg:overflow-y-auto">
          <Road state={state} />
          <Setup state={state} onChanged={refresh} />
        </div>

        <main className="order-2 flex min-w-0 flex-col gap-4">
          <h2 className="text-lg font-semibold">
            Lanes <span className="font-normal text-muted-foreground">{state.lanes.length}</span>
          </h2>
          {draft && (
            <NewLaneForm
              draft={draft}
              onDraft={setDraft}
              state={state}
              onCancel={() => {
                setDraft(null)
                document.getElementById("new-lane")?.focus()
              }}
              onCreated={() => {
                setSent(draft)
                setDraft(null)
                document.getElementById("new-lane")?.focus()
                refresh()
              }}
            />
          )}
          {strays.map((job) => (
            <StrayJobCard
              key={job.id}
              job={job}
              onRetry={() => setDraft(sent?.task === job.lane ? sent : { ...BLANK_DRAFT, task: job.lane ?? "" })}
              onDismiss={() => setDismissed([...dismissed, job.id])}
            />
          ))}
          {state.lanes.map((lane) => (
            <LaneCard key={lane.task} lane={lane} cli={state.cli} onChanged={refresh} />
          ))}
          {!state.lanes.length && !strays.length && !draft && (
            <div className="flex flex-col items-start gap-4 rounded-3xl border border-dashed border-foreground/30 p-6">
              <div className="flex flex-col gap-1.5">
                <h3 className="text-base font-semibold">No lanes yet</h3>
                <p className="max-w-prose text-sm leading-relaxed text-pretty">
                  A lane is a second SEMOSS beside your main one: its own code folders on their own branch, its own files and database, and its own port.
                  Make one for each piece of work that must not disturb the other, for example one per agent.
                </p>
              </div>
              {newLaneButton()}
            </div>
          )}
        </main>
      </div>

      <footer className="mt-auto flex flex-col gap-1 pt-4 text-sm text-pretty text-muted-foreground">
        <p>This page only runs the lane tool for you. It never starts, stops or changes the main server.</p>
        <p>
          Press <kbd className="font-mono text-[13px] font-medium text-foreground">D</kbd> to switch between light and dark.
        </p>
      </footer>
    </Shell>
  )
}
