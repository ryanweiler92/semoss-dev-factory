"use client"

// Drawing log text: one row per line, tinted by level, with search hits marked.
import { motion } from "motion/react"
import * as React from "react"

import { type Level, highlightParts } from "@/lib/lanes/log-entries"
import { cn } from "@/lib/utils"

export const LEVEL_LABELS: Record<Level, string> = { error: "Errors", warn: "Warnings", info: "Info", debug: "Debug" }

const ROW_TONE: Record<Level, string> = {
  error: "bg-destructive/8 text-destructive shadow-[inset_2px_0_0_var(--destructive)] dark:text-[oklch(0.82_0.12_25)]",
  warn: "bg-busy/10 shadow-[inset_2px_0_0_var(--busy)]",
  info: "",
  debug: "text-muted-foreground",
}

export function Marked({ text, matcher }: { text: string; matcher: RegExp | null }) {
  return (
    <>
      {highlightParts(text, matcher).map((part, index) =>
        part.hit ? (
          <mark key={index} className="rounded-[2px] bg-busy/55 text-foreground">
            {part.text}
          </mark>
        ) : (
          <React.Fragment key={index}>{part.text}</React.Fragment>
        )
      )}
    </>
  )
}

/** One log line. `gutter` is a line number or time shown at the left. */
export function LogRow({
  text,
  level,
  matcher,
  wrap,
  gutter,
  focus,
  continued,
}: {
  text: string
  level: Level | null
  matcher: RegExp | null
  wrap: boolean
  gutter?: React.ReactNode
  focus?: boolean
  /** a stack frame or other line that carries on the entry above */
  continued?: boolean
}) {
  return (
    <div
      data-focus={focus || undefined}
      className={cn("flex min-w-0 gap-3 px-3 font-mono text-xs leading-5", level && ROW_TONE[level], focus && "bg-ring/25 outline outline-1 outline-foreground/40")}
    >
      {gutter !== undefined && <span className="w-14 shrink-0 text-right text-muted-foreground tabular-nums select-none">{gutter}</span>}
      <span className={cn("min-w-0 flex-1", wrap ? "break-words whitespace-pre-wrap" : "whitespace-pre", continued && !wrap && "text-foreground/75")}>
        {text ? <Marked text={text} matcher={matcher} /> : " "}
      </span>
    </div>
  )
}

/** "21:23:26", or "Dec 9 21:23:26" when it is not today. */
export function logTime(ms: number | null): string {
  if (ms === null) return ""
  const date = new Date(ms)
  const time = date.toLocaleTimeString("en-GB", { hour12: false })
  return date.toDateString() === new Date().toDateString() ? time : `${date.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${time}`
}

/** Toggles for the four levels; none on means all. */
export function LevelToggles({ on, counts, onChange }: { on: Level[]; counts?: Partial<Record<Level, number>>; onChange: (levels: Level[]) => void }) {
  const levels: Level[] = ["error", "warn", "info", "debug"]
  return (
    <div role="group" aria-label="Levels" className="flex flex-wrap gap-1">
      {levels.map((level) => {
        const pressed = on.includes(level)
        return (
          <motion.button
            key={level}
            type="button"
            whileTap={{ scale: 0.96 }}
            aria-pressed={pressed}
            onClick={() => onChange(pressed ? on.filter((other) => other !== level) : [...on, level])}
            className={cn(
              "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:border-foreground aria-pressed:text-foreground",
              level === "error" && "aria-pressed:bg-destructive/10",
              level === "warn" && "aria-pressed:bg-busy/15"
            )}
          >
            <span aria-hidden className={cn("size-2 rounded-full", level === "error" ? "bg-destructive" : level === "warn" ? "bg-busy" : level === "info" ? "bg-foreground/40" : "border border-foreground/40")} />
            {LEVEL_LABELS[level]}
            {counts && <span className="font-mono tabular-nums">{counts[level] ?? 0}</span>}
          </motion.button>
        )
      })}
    </div>
  )
}

/** A small on/off switch drawn as a button. */
export function Toggle({ pressed, onChange, children, title }: { pressed: boolean; onChange: (on: boolean) => void; children: React.ReactNode; title?: string }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.96 }}
      title={title}
      aria-pressed={pressed}
      onClick={() => onChange(!pressed)}
      className="inline-flex h-7 cursor-pointer items-center rounded-md border px-2 font-mono text-xs text-muted-foreground transition-colors hover:text-foreground aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background"
    >
      {children}
    </motion.button>
  )
}
