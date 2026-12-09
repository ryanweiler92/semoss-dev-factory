"use client"

// Small pieces the lane page shares: the lane line, copying, the clock, and sending a command.
import { CheckIcon, CopyIcon } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** Road-marking dashes between a lane's parts; they run while `busy`. */
export function LaneLine({ busy, className }: { busy?: boolean; className?: string }) {
  return <div aria-hidden data-busy={busy || undefined} className={cn("lane-line", className)} />
}

// One clock for the whole page, ticking once a second, so running times count up without a timer per card.
let clock = 0
let ticker: ReturnType<typeof setInterval> | undefined
const watchers = new Set<() => void>()
function watchClock(onTick: () => void) {
  watchers.add(onTick)
  clock = Date.now()
  ticker ??= setInterval(() => {
    clock = Date.now()
    for (const watcher of watchers) watcher()
  }, 1000)
  return () => {
    watchers.delete(onTick)
    if (!watchers.size) {
      clearInterval(ticker)
      ticker = undefined
    }
  }
}
/** The time now in ms, refreshed every second (0 until the page is live in the browser). */
export const useNow = () =>
  React.useSyncExternalStore(
    watchClock,
    () => clock,
    () => 0
  )

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" })
/** "5 minutes ago", "yesterday". Empty until the clock is running. */
export function ago(iso: string | null, now: number): string {
  const seconds = (Date.parse(iso ?? "") - now) / 1000
  if (!now || Number.isNaN(seconds)) return ""
  if (seconds > -60) return "just now"
  if (seconds > -3600) return relative.format(Math.round(seconds / 60), "minute")
  if (seconds > -86400) return relative.format(Math.round(seconds / 3600), "hour")
  return relative.format(Math.round(seconds / 86400), "day")
}

/** Whole seconds between two times, never negative. */
export const secondsBetween = (fromIso: string, to: number) => Math.max(0, Math.floor((to - Date.parse(fromIso)) / 1000))
/** "0:42" for a running timer. */
export const timer = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
/** "42 s", "3 min 5 s" for a finished one. */
export const took = (seconds: number) => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`)

/** Asks the server to run one lane command. Returns what went wrong, or null once the command has started. */
export async function sendCommand(body: Record<string, unknown>): Promise<string | null> {
  try {
    const response = await fetch("/api/jobs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
    if (response.ok) return null
    const answer = (await response.json().catch(() => null)) as { error?: string } | null
    return answer?.error ?? `The server answered ${response.status}.`
  } catch {
    return "This page lost contact with its server. Check that it is still running, then try again."
  }
}

/** A button that copies `text`. With children it is a text button; without, an icon button named by `label`. */
export function CopyButton({
  text,
  label,
  children,
  ...props
}: { text: string; label: string } & Omit<React.ComponentProps<typeof Button>, "onClick">) {
  const [result, setResult] = React.useState<"copied" | "failed" | null>(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setResult("copied")
    } catch {
      setResult("failed")
    }
    setTimeout(() => setResult(null), 2000)
  }
  const said = result === "copied" ? "Copied" : result === "failed" ? "Could not copy" : null
  const Icon = result === "copied" ? CheckIcon : CopyIcon
  return children ? (
    <Button variant="outline" title={label} {...props} onClick={copy}>
      <Icon data-icon="inline-start" />
      {said ?? children}
    </Button>
  ) : (
    <Button variant="ghost" size="icon-sm" title={label} aria-label={said ?? label} {...props} onClick={copy}>
      <Icon />
    </Button>
  )
}

/** A command to run in a terminal, with a copy button. */
export function Command({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-1 rounded-2xl bg-muted py-1 pr-1 pl-3">
      <code className="min-w-0 flex-1 font-mono text-[13px] leading-6 wrap-anywhere">{text}</code>
      <CopyButton text={text} label="Copy this command" />
    </div>
  )
}
