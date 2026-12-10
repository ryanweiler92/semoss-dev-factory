"use client"

// A lane's logs. Live: the newest lines of one file as they are written, tinted by level and filterable.
// Search: every log file of the lane, whole entries, newest first.
import { ArrowDownIcon, CheckIcon, SearchIcon } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import * as React from "react"

import { CopyButton } from "@/components/lanes/bits"
import { Segmented } from "@/components/lanes/filters"
import { LogSearch } from "@/components/lanes/log-search"
import { LevelToggles, LogRow, Toggle } from "@/components/lanes/log-view"
import { FAST_EASE } from "@/components/lanes/motion-primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { LoaderFive, LoaderOne } from "@/components/ui/loader"
import { type Level, makeMatcher, readLines } from "@/lib/lanes/log-entries"
import type { Lane, LogPart } from "@/lib/lanes/logic"

type LogList = Pick<LogPart, "files" | "file">
type Mode = "live" | "search"

const KEEP_LINES = 4000
const CUT_AT_START = "--- earlier lines are not shown here; search finds them ---"
const CUT_LATER = "--- some lines were skipped here; search finds them ---"
// colour codes a tool may print anyway; built from the character code so the pattern holds no control character
const ANSI = new RegExp(String.fromCharCode(27) + "\\[[0-9;?]*[A-Za-z]", "g")

export function LaneLogs({ lane }: { lane: Lane }) {
  const [mode, setMode] = React.useState<Mode>("live")
  // a filter typed in the live view, handed to the search
  const [handoff, setHandoff] = React.useState<{ q: string; n: number } | null>(null)
  return (
    <section aria-label={`Logs of ${lane.task}`} className="flex flex-col gap-3">
      <div>
      <Segmented
        label="How to read the logs"
        options={[
          { value: "live", label: "Live" },
          { value: "search", label: "Search all files" },
        ]}
        value={mode}
        onChange={setMode}
      />
      </div>
      {/* both stay mounted, so going back and forth keeps the live view's place and the last search */}
      <div hidden={mode !== "live"}>
        <LiveLogs
          lane={lane}
          onSearch={(q) => {
            setHandoff((old) => ({ q, n: (old?.n ?? 0) + 1 }))
            setMode("search")
          }}
        />
      </div>
      <div hidden={mode !== "search"}>
        <LogSearch key={handoff?.n ?? 0} tasks={[lane.task]} initial={handoff?.q} autoFocus={handoff !== null} />
      </div>
    </section>
  )
}

type Tail = { lines: string[]; dropped: number }

/** Lines that arrive piece by piece; the last item is the line still being written (often ""). */
function addText(old: Tail | null, more: string): Tail {
  const parts = more.replace(ANSI, "").replace(/\r/g, "").split("\n")
  const lines = old ? [...old.lines] : [""]
  lines[lines.length - 1] += parts[0]
  lines.push(...parts.slice(1))
  const over = lines.length - KEEP_LINES
  return over > 0 ? { lines: lines.slice(over), dropped: (old?.dropped ?? 0) + over } : { lines, dropped: old?.dropped ?? 0 }
}

function LiveLogs({ lane, onSearch }: { lane: Lane; onSearch: (q: string) => void }) {
  const group = React.useId()
  // null: the log the server lists first
  const [picked, setPicked] = React.useState<string | null>(null)
  const [list, setList] = React.useState<LogList | null>(null)
  const shown = list?.files.find((file) => file.name === picked) ?? list?.files.find((file) => file.name === list.file)
  const live = lane.state !== "stopped" || lane.job?.status === "running"

  if (list?.files.length === 0)
    return <p className="text-sm text-pretty">This lane has not written any logs yet. They show up here as soon as its server starts.</p>
  return (
    <div className="flex flex-col gap-2.5">
      {list === null ? (
        // keeps the box from jumping down when the list arrives
        <div className="h-8" />
      ) : (
        <div role="radiogroup" aria-label={`Which log of ${lane.task} to show`} className="flex flex-wrap gap-1.5">
          {list.files.map((file) => (
            <label
              key={file.name}
              className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-foreground/45 pr-3 pl-2 font-mono text-xs has-checked:border-primary has-checked:bg-secondary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground"
            >
              <input type="radio" name={group} className="peer sr-only" checked={file.name === shown?.name} onChange={() => setPicked(file.name)} />
              <span
                aria-hidden
                className="flex size-4 shrink-0 items-center justify-center rounded-full border border-foreground/45 text-transparent peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground"
              >
                <CheckIcon className="size-3" strokeWidth={3} />
              </span>
              {file.name}
            </label>
          ))}
        </div>
      )}
      <LogTail key={picked ?? ""} task={lane.task} file={picked} label={`Log ${shown?.name ?? ""} of ${lane.task}`} onList={setList} onSearch={onSearch} />
      {shown && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <p className="text-sm text-pretty text-muted-foreground">
            {live ? "New lines show up here within a second." : "This lane is stopped, so nothing new is being written."}
          </p>
          <CopyButton size="sm" text={shown.path} label="Copy the path of this log file">
            Copy path
          </CopyButton>
        </div>
      )}
    </div>
  )
}

/** Follows one log from its last part on. Render it with a `key` per log, so each starts empty. */
function LogTail({ task, file, label, onList, onSearch }: { task: string; file: string | null; label: string; onList: (list: LogList) => void; onSearch: (q: string) => void }) {
  const [tail, setTail] = React.useState<Tail | null>(null)
  const [unreadable, setUnreadable] = React.useState(false)
  const [levels, setLevels] = React.useState<Level[]>([])
  const [filter, setFilter] = React.useState("")
  const [wrap, setWrap] = React.useState(true)
  // the absolute line count when the reader scrolled up; null while following
  const [pausedAt, setPausedAt] = React.useState<number | null>(null)
  const box = React.useRef<HTMLDivElement>(null)
  const following = React.useRef(true)

  React.useEffect(() => {
    let stopped = false
    let name = file
    let next: number | null = null
    let again: ReturnType<typeof setTimeout> | undefined
    async function read() {
      let wait = 1000
      // nothing is read while the tab is hidden; back in view, the reader goes on from where it was
      if (!document.hidden) {
        try {
          const query = new URLSearchParams()
          if (name !== null) query.set("file", name)
          if (next !== null) query.set("from", String(next))
          const response = await fetch(`/api/logs/${task}?${query}`, { cache: "no-store" })
          if (!response.ok) throw new Error(String(response.status))
          const part = (await response.json()) as LogPart
          if (stopped) return
          setUnreadable(false)
          onList({ files: part.files, file: part.file })
          if (part.file !== null) {
            const first = next === null
            const text = (part.skipped ? `${first ? CUT_AT_START : CUT_LATER}\n` : "") + part.text
            if (text || first) setTail((old) => addText(old, text))
            // from here on, keep to the log this turned out to be, even if the list's order changes
            name = part.file
            next = part.next
          }
        } catch {
          if (stopped) return
          setUnreadable(true)
          wait = 3000
        }
      }
      again = setTimeout(read, wait)
    }
    read()
    return () => {
      stopped = true
      clearTimeout(again)
    }
  }, [task, file, onList])

  const lines = React.useMemo(() => {
    if (!tail) return []
    const all = tail.lines.at(-1) === "" ? tail.lines.slice(0, -1) : tail.lines
    return all
  }, [tail])
  const info = React.useMemo(() => readLines(lines), [lines])
  const matched = makeMatcher(filter, false, false)
  const matcher = matched && !("error" in matched) ? matched : null

  // which entries pass the level and text filters; a whole entry stays together
  const { visible, counts } = React.useMemo(() => {
    const counts: Partial<Record<Level, number>> = {}
    const textOf = new Map<number, string[]>()
    let last = -1
    for (let index = 0; index < lines.length; index++) {
      const { entry, level } = info[index]
      if (entry !== last && level) counts[level] = (counts[level] ?? 0) + 1
      last = entry
      if (matcher) textOf.set(entry, [...(textOf.get(entry) ?? []), lines[index]])
    }
    const passes = new Set<number>()
    // a copy without the g flag, so test() keeps no position between entries
    const tester = matcher && new RegExp(matcher.source, matcher.flags.replace("g", ""))
    if (tester) for (const [entry, text] of textOf) if (tester.test(text.join("\n"))) passes.add(entry)
    const visible: number[] = []
    for (let index = 0; index < lines.length; index++) {
      const { entry, level } = info[index]
      if (levels.length && !(level && levels.includes(level))) continue
      if (matcher && !passes.has(entry)) continue
      visible.push(index)
    }
    return { visible, counts }
  }, [lines, info, levels, matcher])
  const filtering = levels.length > 0 || matcher !== null
  const total = (tail?.dropped ?? 0) + lines.length

  // follow new lines, unless the reader has scrolled up to look at something
  React.useLayoutEffect(() => {
    if (box.current && following.current) box.current.scrollTop = box.current.scrollHeight
  }, [visible])
  const onScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const el = event.currentTarget
    const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 24
    if (atEnd === following.current) return
    following.current = atEnd
    setPausedAt(atEnd ? null : total)
  }
  const jump = () => {
    following.current = true
    setPausedAt(null)
    if (box.current) box.current.scrollTop = box.current.scrollHeight
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <LevelToggles on={levels} counts={counts} onChange={setLevels} />
        <div className="relative min-w-48 flex-1">
          <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Show only entries with this text"
            className="h-8 pl-8 font-mono text-xs placeholder:font-sans placeholder:text-sm"
            placeholder="Filter these lines"
            spellCheck={false}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && filter.trim()) onSearch(filter.trim())
              if (event.key === "Escape") setFilter("")
            }}
          />
        </div>
        {filter.trim() && (
          <Button size="sm" variant="outline" title="Search every log file of this lane, not only the lines shown here" onClick={() => onSearch(filter.trim())}>
            Search all files
          </Button>
        )}
        <Toggle pressed={wrap} onChange={setWrap} title="Wrap long lines">
          wrap
        </Toggle>
      </div>
      <div className="relative">
        <div
          ref={box}
          role="log"
          tabIndex={0}
          aria-label={label}
          onScroll={onScroll}
          className="h-[30rem] max-h-[70svh] min-h-32 resize-y overflow-auto rounded-md bg-muted py-2"
        >
          {tail === null ? (
            <div className="flex items-center gap-2.5 px-3 py-1">
              <LoaderOne />
              <LoaderFive text="Reading the log..." className="font-mono text-xs" />
            </div>
          ) : lines.length === 0 ? (
            <p className="px-3 font-mono text-xs text-foreground/70">Nothing has been written to this log yet.</p>
          ) : visible.length === 0 ? (
            <p className="px-3 text-sm text-foreground/70">
              None of the last {lines.length} lines match. Press Enter in the filter to search every file of this lane.
            </p>
          ) : (
            visible.map((index) => (
              <LogRow
                key={(tail.dropped + index).toString()}
                text={lines[index]}
                level={info[index].level}
                matcher={matcher}
                wrap={wrap}
                continued={index > 0 && info[index].entry === info[index - 1].entry}
              />
            ))
          )}
        </div>
        <AnimatePresence>
          {pausedAt !== null && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.16, ease: FAST_EASE }}
              className="absolute right-4 bottom-3"
            >
              <Button size="sm" className="shadow-md" onClick={jump}>
                <ArrowDownIcon data-icon="inline-start" />
                {total > pausedAt ? `${total - pausedAt} new line${total - pausedAt === 1 ? "" : "s"}` : "Jump to newest"}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {unreadable
          ? "Cannot read the log right now. Trying again every few seconds."
          : filtering && tail
            ? `${visible.length} of the last ${lines.length} lines shown.`
            : pausedAt !== null
              ? "Paused while you read. New lines keep arriving below."
              : ""}
      </p>
    </div>
  )
}
