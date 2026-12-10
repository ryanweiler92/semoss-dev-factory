"use client"

// Search one lane's logs or several lanes at once. A result is a whole entry: an error with its stack trace.
import { ChevronDownIcon, ChevronUpIcon, SearchIcon } from "lucide-react"
import { motion } from "motion/react"
import Link from "next/link"
import * as React from "react"

import { CopyButton } from "@/components/lanes/bits"
import { Segmented, readJson } from "@/components/lanes/filters"
import { LevelToggles, LogRow, Toggle, logTime } from "@/components/lanes/log-view"
import { ExpandCollapse, FAST_EASE } from "@/components/lanes/motion-primitives"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { LoaderFive, LoaderOne } from "@/components/ui/loader"
import { type Level, makeMatcher, readLines } from "@/lib/lanes/log-entries"
import type { FileResult, Hit, LogFileInfo } from "@/lib/lanes/log-search"

const SINCE = [
  { value: "any", label: "Any time" },
  { value: "15m", label: "15 min" },
  { value: "1h", label: "1 hour" },
  { value: "24h", label: "24 hours" },
] as const
type Since = (typeof SINCE)[number]["value"]
const SINCE_MS: Record<Since, number> = { any: 0, "15m": 15 * 60_000, "1h": 3600_000, "24h": 24 * 3600_000 }

type Query = { q: string; regex: boolean; matchCase: boolean; levels: Level[]; since: Since; file: string; older: boolean }
type LaneAnswer = { task: string; files?: LogFileInfo[]; results?: FileResult[]; error?: string }

const size = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`)

function searchUrl(task: string, query: Query, at: number) {
  const params = new URLSearchParams({ q: query.q, file: query.file, limit: "200" })
  if (query.regex) params.set("regex", "1")
  if (query.matchCase) params.set("case", "1")
  if (query.levels.length) params.set("levels", query.levels.join(","))
  if (query.since !== "any") params.set("since", String(at - SINCE_MS[query.since]))
  if (query.older) params.set("older", "1")
  return `/api/logs/${task}/search?${params}`
}

/** The file around one hit, with the hit marked; it can grow up and down. */
function Around({ task, hit, matcher, wrap }: { task: string; hit: Hit; matcher: RegExp | null; wrap: boolean }) {
  const [view, setView] = React.useState<{ lines: { text: string; offset: number }[]; size: number } | { error: string } | null>(null)
  const box = React.useRef<HTMLDivElement>(null)
  const read = React.useCallback(
    (offset: number) =>
      readJson<{ lines: { text: string; offset: number }[]; size: number }>(`/api/logs/${task}/around?${new URLSearchParams({ file: hit.file, offset: String(offset) })}`),
    [task, hit.file]
  )
  React.useEffect(() => {
    let stopped = false
    read(hit.offset)
      .then((found) => !stopped && setView(found))
      .catch((error: Error) => !stopped && setView({ error: error.message }))
    return () => {
      stopped = true
    }
  }, [read, hit.offset])
  React.useLayoutEffect(() => {
    box.current?.querySelector("[data-focus]")?.scrollIntoView({ block: "center" })
  }, [view])

  if (view === null) {
    return (
      <div className="flex items-center gap-2 border-t px-3 py-2.5 text-xs text-muted-foreground">
        <LoaderOne />
        <span>Reading the file around this entry...</span>
      </div>
    )
  }
  if ("error" in view) return <p className="px-3 py-2 text-xs text-destructive">{view.error}</p>
  const first = view.lines[0]?.offset ?? 0
  const lastLine = view.lines[view.lines.length - 1]
  const more = async (where: "up" | "down") => {
    const extra = await read(where === "up" ? Math.max(0, first - 60 * 1024) : (lastLine?.offset ?? 0) + 60 * 1024).catch(() => null)
    if (!extra) return
    const seen = new Set(view.lines.map((line) => line.offset))
    const lines = [...view.lines, ...extra.lines.filter((line) => !seen.has(line.offset))].sort((a, b) => a.offset - b.offset)
    setView({ lines, size: extra.size })
  }
  const info = readLines(view.lines.map((line) => line.text))
  return (
    <div className="flex flex-col border-t bg-background">
      <div className="flex items-center gap-2 px-3 py-1.5">
        <Button size="xs" variant="ghost" disabled={first === 0} onClick={() => more("up")}>
          <ChevronUpIcon data-icon="inline-start" />
          Earlier
        </Button>
        <span className="text-xs text-muted-foreground">{hit.file} around this entry</span>
      </div>
      <div ref={box} className="max-h-96 overflow-auto py-1">
        {view.lines.map((line, index) => (
          <LogRow
            key={line.offset}
            text={line.text}
            level={info[index].level}
            matcher={matcher}
            wrap={wrap}
            focus={line.offset === hit.offset}
            continued={index > 0 && info[index].entry === info[index - 1].entry}
          />
        ))}
      </div>
      <div className="px-3 py-1.5">
        <Button size="xs" variant="ghost" disabled={!lastLine || lastLine.offset + 1 >= view.size} onClick={() => more("down")}>
          <ChevronDownIcon data-icon="inline-start" />
          Later
        </Button>
      </div>
    </div>
  )
}

function HitCard({ task, hit, matcher, wrap, showLane }: { task: string; hit: Hit; matcher: RegExp | null; wrap: boolean; showLane: boolean }) {
  const [open, setOpen] = React.useState(false)
  const [around, setAround] = React.useState(false)
  const lines = hit.text.split("\n")
  const long = lines.length > 8
  const shown = open || !long ? lines : lines.slice(0, 6)
  const where = `${hit.file}${hit.line ? `:${hit.line}` : ""}`
  return (
    <motion.li
      initial={{ opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: FAST_EASE }}
      className="overflow-hidden rounded-lg border bg-card transition-colors hover:border-foreground/25"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-1.5 text-xs">
        {hit.level === "error" && <span className="font-semibold text-destructive">error</span>}
        {hit.level === "warn" && <span className="font-semibold">warning</span>}
        <span className="font-mono tabular-nums">{logTime(hit.time)}</span>
        <span className="font-mono text-muted-foreground">{showLane ? `${task} ${where}` : where}</span>
        <span className="ml-auto flex items-center gap-1">
          <Button size="xs" variant="ghost" aria-expanded={around} onClick={() => setAround(!around)}>
            {around ? "Hide file" : "Show around"}
          </Button>
          <CopyButton text={`${task} ${where} ${logTime(hit.time)}\n${hit.text}`} label="Copy this entry" />
        </span>
      </div>
      <div className="py-1">
        {shown.map((line, index) => (
          <LogRow key={index} text={line} level={index === 0 ? hit.level : null} matcher={matcher} wrap={wrap} continued={index > 0} />
        ))}
        {long && (
          <button type="button" onClick={() => setOpen(!open)} className="cursor-pointer px-3 py-0.5 font-mono text-xs text-muted-foreground underline hover:text-foreground">
            {open ? "Show less" : `Show all ${lines.length}${hit.cut ? "+" : ""} lines`}
          </button>
        )}
      </div>
      <ExpandCollapse open={around}>
        {around && <Around task={task} hit={hit} matcher={matcher} wrap={wrap} />}
      </ExpandCollapse>
    </motion.li>
  )
}

/** The search box and its results. One lane when `tasks` has one, else every lane named. */
export function LogSearch({ tasks, initial, autoFocus }: { tasks: string[]; initial?: string; autoFocus?: boolean }) {
  const inputId = React.useId()
  const one = tasks.length === 1
  const [typed, setTyped] = React.useState(initial ?? "")
  const [options, setOptions] = React.useState<Omit<Query, "q">>({ regex: false, matchCase: false, levels: [], since: "any", file: "all", older: false })
  // a search handed over from the live view runs straight away
  const [ran, setRan] = React.useState<{ query: Query; answers: LaneAnswer[] | null; ms: number } | null>(() =>
    initial ? { query: { ...options, q: initial }, answers: null, ms: 0 } : null
  )
  const [files, setFiles] = React.useState<LogFileInfo[] | null>(null)
  const [wrap, setWrap] = React.useState(true)
  const runId = React.useRef(0)
  const set = (change: Partial<Omit<Query, "q">>) => setOptions((old) => ({ ...old, ...change }))

  // one lane: list its files for the "where" choice
  const firstTask = tasks[0]
  React.useEffect(() => {
    if (!one) return
    let stopped = false
    readJson<{ files: LogFileInfo[] }>(`/api/logs/${firstTask}/search`)
      .then((found) => !stopped && setFiles(found.files))
      .catch(() => {})
    return () => {
      stopped = true
    }
  }, [one, firstTask])

  // "/" jumps to the search box, as in most log tools
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.key !== "/" || event.metaKey || event.ctrlKey || target?.closest("input, textarea, select, [contenteditable]")) return
      event.preventDefault()
      document.getElementById(inputId)?.focus()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [inputId])

  const typedMatcher = makeMatcher(typed, options.regex, options.matchCase)
  const problem = typedMatcher && "error" in typedMatcher ? typedMatcher.error : null
  const canRun = !problem && tasks.length > 0 && (typed.trim() !== "" || options.levels.length > 0 || options.since !== "any")

  async function fetchAll(query: Query) {
    const id = ++runId.current
    const started = performance.now()
    const at = Date.now()
    const answers = await Promise.all(
      tasks.map((task) =>
        readJson<{ files: LogFileInfo[]; results: FileResult[] }>(searchUrl(task, query, at)).then(
          (found): LaneAnswer => ({ task, ...found }),
          (error: Error): LaneAnswer => ({ task, error: error.message })
        )
      )
    )
    if (id === runId.current) setRan({ query, answers, ms: Math.round(performance.now() - started) })
  }
  function run(query: Query) {
    setRan({ query, answers: null, ms: 0 })
    void fetchAll(query)
  }
  const firstQuery = React.useRef(ran?.query)
  React.useEffect(() => {
    if (firstQuery.current) void fetchAll(firstQuery.current)
    // only on the first show
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const shownMatcher = ran && ran.query.q ? (makeMatcher(ran.query.q, ran.query.regex, ran.query.matchCase) as RegExp | null) : null
  const groups = (ran?.answers ?? []).flatMap((answer) => (answer.results ?? []).filter((result) => result.total > 0).map((result) => ({ task: answer.task, result })))
  const total = groups.reduce((sum, group) => sum + group.result.total, 0)
  const shownCount = groups.reduce((sum, group) => sum + group.result.hits.length, 0)
  const forAgent = () => {
    const head = `Log search in ${one ? `lane "${tasks[0]}"` : `lanes ${tasks.join(", ")}`}: ${ran?.query.q || "(no text)"}${ran?.query.levels.length ? `, levels ${ran.query.levels.join("/")}` : ""}. ${total} matching entries, newest first.`
    let text = head + "\n"
    for (const { task, result } of groups)
      for (const hit of result.hits) {
        const block = `\n--- ${one ? "" : `${task} `}${hit.file}${hit.line ? `:${hit.line}` : ""} ${logTime(hit.time)}\n${hit.text}\n`
        if (text.length + block.length > 60_000) return text + "\n[more results left out]\n"
        text += block
      }
    return text
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-col gap-2.5"
        onSubmit={(event) => {
          event.preventDefault()
          if (canRun) void run({ ...options, q: typed.trim() })
        }}
      >
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id={inputId}
              autoFocus={autoFocus}
              aria-label="Search the logs"
              aria-invalid={problem ? true : undefined}
              className="h-10 pl-9 font-mono text-[13px] placeholder:font-sans placeholder:text-sm"
              autoComplete="off"
              spellCheck={false}
              placeholder={options.regex ? "A regex, like NullPointer|Timeout" : "Text to find, like an exception or an insight id. Press / to come back here"}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
          <Toggle pressed={options.regex} onChange={(regex) => set({ regex })} title="Read the search as a regular expression">
            .*
          </Toggle>
          <Toggle pressed={options.matchCase} onChange={(matchCase) => set({ matchCase })} title="Match upper and lower case exactly">
            Aa
          </Toggle>
          <Button type="submit" size="lg" disabled={!canRun}>
            Search
          </Button>
        </div>
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <LevelToggles on={options.levels} onChange={(levels) => set({ levels })} />
          <Segmented label="Time" options={[...SINCE]} value={options.since} onChange={(since) => set({ since })} />
          {one && files && (
            <select
              aria-label="Which log"
              className="h-8 rounded-md border bg-card px-2 text-sm"
              value={options.file}
              onChange={(event) => set({ file: event.target.value })}
            >
              <option value="all">All current logs</option>
              {files.map((file) => (
                <option key={file.name} value={file.name}>
                  {file.name} ({size(file.size)})
                </option>
              ))}
            </select>
          )}
          {options.file === "all" && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={options.older} onCheckedChange={(older) => set({ older })} />
              Older days too
            </label>
          )}
        </div>
      </form>

      {ran && (
        <section aria-label="Search results" aria-busy={ran.answers === null} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b pb-2">
            <p role="status" className="text-sm">
              {ran.answers === null ? (
                <span className="inline-flex items-center gap-2.5">
                  <LoaderOne />
                  <LoaderFive text="Searching..." />
                </span>
              ) : total === 0 ? (
                "No entries match."
              ) : (
                <>
                  <span className="font-semibold">{total}</span> matching entr{total === 1 ? "y" : "ies"}
                  {shownCount < total && `, newest ${shownCount} shown`}
                  <span className="text-muted-foreground"> in {ran.ms} ms</span>
                </>
              )}
            </p>
            {total > 0 && (
              <span className="ml-auto flex items-center gap-2">
                <Toggle pressed={wrap} onChange={setWrap} title="Wrap long lines">
                  wrap
                </Toggle>
                <CopyButton size="sm" text={forAgent()} label="Copy every result as text, to paste to an agent">
                  Copy all for an agent
                </CopyButton>
              </span>
            )}
          </div>
          {(ran.answers ?? [])
            .filter((answer) => answer.error)
            .map((answer) => (
              <p key={answer.task} role="alert" className="text-sm text-destructive">
                {answer.task}: {answer.error}
              </p>
            ))}
          {groups.map(({ task, result }) => (
            <section key={`${task}:${result.file}`} className="flex flex-col gap-2">
              <h3 className="flex flex-wrap items-baseline gap-x-2 text-sm">
                {!one &&
                  (task === "main" ? (
                    <span className="font-semibold">Main server</span>
                  ) : (
                    <Link href={`/lanes/${task}?tab=logs`} className="font-semibold underline decoration-foreground/30 hover:decoration-foreground">
                      {task}
                    </Link>
                  ))}
                <span className="font-mono font-semibold">{result.file}</span>
                <span className="text-muted-foreground">
                  {result.total} match{result.total === 1 ? "" : "es"}
                  {result.partial && `, last ${size(96 * 1024 * 1024)} of ${size(result.size)} searched`}
                </span>
              </h3>
              <ul className="flex flex-col gap-2">
                {result.hits.map((hit) => (
                  <HitCard key={hit.offset} task={task} hit={hit} matcher={shownMatcher} wrap={wrap} showLane={!one} />
                ))}
              </ul>
            </section>
          ))}
        </section>
      )}
      {!ran && <p className="text-sm text-pretty text-muted-foreground">Searches whole entries, so an error is found with its stack trace and its time. Newest first.</p>}
    </div>
  )
}
