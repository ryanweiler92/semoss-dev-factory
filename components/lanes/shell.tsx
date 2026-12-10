"use client"

// The frame around every page: the sidebar, the port strip (the road) across the top, and page-wide notices.
import { GitPullRequestIcon, InfoIcon, LayoutGridIcon, PlusIcon, ScrollTextIcon, SettingsIcon, TicketIcon, TriangleAlertIcon } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import * as React from "react"

import { AutoStart } from "@/components/lanes/auto-start"
import { LaneLine } from "@/components/lanes/bits"
import { laneStatus } from "@/components/lanes/lane-parts"
import { useLanes } from "@/components/lanes/provider"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { type ControllerState, MAIN_PORT } from "@/lib/lanes/logic"
import { cn } from "@/lib/utils"

function Logo() {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className="size-8 shrink-0 rounded-md bg-asphalt-raised text-marking">
      <path d="M11 5v22M21 5v22" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" />
      <path d="M16 5v22" fill="none" stroke="var(--centerline)" strokeWidth="2" />
    </svg>
  )
}

const NAV = [
  { href: "/", label: "Board", icon: LayoutGridIcon, match: (path: string) => path === "/" || path.startsWith("/lanes") || path === "/new" },
  { href: "/issues", label: "Issues", icon: TicketIcon, match: (path: string) => path.startsWith("/issues") },
  { href: "/reviews", label: "Reviews", icon: GitPullRequestIcon, match: (path: string) => path.startsWith("/reviews") },
  { href: "/logs", label: "Logs", icon: ScrollTextIcon, match: (path: string) => path.startsWith("/logs") },
  { href: "/setup", label: "Setup", icon: SettingsIcon, match: (path: string) => path.startsWith("/setup") },
]

function Sidebar({ state }: { state: ControllerState | null }) {
  const path = usePathname()
  const needsSetup = state !== null && state.toolFound && !state.setup.runtimeBase
  return (
    <aside className="bg-asphalt text-asphalt-foreground lg:sticky lg:top-0 lg:flex lg:h-svh lg:flex-col">
      <div className="flex items-center gap-x-4 gap-y-2 px-4 py-3 max-lg:flex-wrap lg:flex-col lg:items-stretch lg:gap-6 lg:py-5">
        <Link href="/" className="flex items-center gap-2.5 rounded-md">
          <Logo />
          <span className="text-base leading-none font-bold tracking-tight">SEMOSS Lanes</span>
        </Link>
        <nav aria-label="Pages" className="flex gap-1 max-lg:order-last max-lg:w-full max-lg:overflow-x-auto lg:flex-col">
          {NAV.map(({ href, label, icon: Icon, match }) => {
            const here = match(path)
            const count = href === "/" && state ? state.lanes.length : null
            return (
              <Link
                key={href}
                href={href}
                aria-current={here ? "page" : undefined}
                className={cn(
                  "relative flex h-9 shrink-0 items-center gap-2.5 rounded-md px-3 text-sm font-medium text-asphalt-muted hover:bg-asphalt-raised hover:text-asphalt-foreground",
                  here && "bg-asphalt-raised text-asphalt-foreground"
                )}
              >
                {/* the active page carries the yellow line */}
                {here && <span aria-hidden className="absolute inset-y-1.5 left-0 w-0.75 rounded-full bg-centerline max-lg:inset-x-2 max-lg:top-auto max-lg:bottom-0 max-lg:h-0.75 max-lg:w-auto" />}
                <Icon aria-hidden className="size-4" />
                {label}
                {count !== null && <span className="ml-auto font-mono text-xs tabular-nums">{count}</span>}
                {href === "/setup" && needsSetup && <span aria-label="needs a step" className="ml-auto size-2 rounded-full bg-centerline" />}
              </Link>
            )
          })}
        </nav>
        <Link
          href="/new"
          aria-disabled={!state?.toolFound || !state.setup.runtimeBase}
          className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md bg-marking px-3 text-sm font-semibold text-asphalt hover:bg-asphalt-foreground aria-disabled:pointer-events-none aria-disabled:opacity-50 lg:ml-0 lg:justify-center"
        >
          <PlusIcon className="size-4" />
          New lane
        </Link>
      </div>
      <div className="mt-auto hidden flex-col gap-1 px-4 pb-5 text-xs text-asphalt-muted lg:flex">
        {state && (
          <p className="truncate font-mono" title={state.root}>
            {state.root.replace(/^\/Users\/[^/]+/, "~")}
          </p>
        )}
        <p>
          Press <kbd className="font-mono font-semibold text-asphalt-foreground">D</kbd> for light or dark.
        </p>
      </div>
    </aside>
  )
}

/** The four ports as lanes of a road, seen from above: who is on each right now. */
function Road({ state }: { state: ControllerState }) {
  return (
    <section aria-label="Ports" className="bg-asphalt text-asphalt-foreground">
      <div className="flex items-stretch overflow-x-auto px-2 pb-3 lg:px-0 lg:pt-3 lg:pr-4">
        <RoadLane port={MAIN_PORT} name="Main server" word={state.mainUp ? "running" : "stopped"} tone={state.mainUp ? "ready" : "off"} />
        <div aria-hidden className="center-line mx-1 shrink-0" />
        {state.slots.map(({ slot, http, lane: task }, index) => {
          const lane = state.lanes.find((other) => other.task === task)
          const status = lane && laneStatus(lane)
          return (
            <React.Fragment key={slot}>
              {index > 0 && <div aria-hidden className="lane-divider mx-1 shrink-0" />}
              {lane && status ? (
                <RoadLane port={http} name={lane.task} href={`/lanes/${lane.task}`} word={status.word.toLowerCase()} tone={status.tone === "ready" ? "ready" : "busy"} />
              ) : (
                <RoadLane port={http} name="free" tone="off" />
              )}
            </React.Fragment>
          )
        })}
      </div>
    </section>
  )
}

function RoadLane({ port, name, word, tone, href }: { port: number; name: string; word?: string; tone: "ready" | "busy" | "off"; href?: string }) {
  const body = (
    <>
      <span className="flex items-center gap-2">
        <span
          aria-hidden
          className={cn("size-2 shrink-0 rounded-full", tone === "ready" ? "bg-ready" : tone === "busy" ? "bg-busy" : "border border-asphalt-muted")}
        />
        <span className="font-mono text-sm font-semibold tabular-nums">{port}</span>
        {word && <span className="text-xs text-asphalt-muted">{word}</span>}
      </span>
      <span className={cn("truncate text-sm", tone === "off" ? "text-asphalt-muted" : "font-medium")}>{name}</span>
      {tone === "busy" && <LaneLine busy className="mt-0.5" />}
    </>
  )
  const box = "flex min-w-36 flex-1 flex-col gap-1 rounded-md px-3 py-2"
  return href ? (
    <Link href={href} className={cn(box, "hover:bg-asphalt-raised")} aria-label={`${name} on port ${port}, ${word}`}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  )
}

function Notices({ state, lost }: { state: ControllerState; lost: boolean }) {
  const path = usePathname()
  const firstLane = state.toolFound && !state.setup.runtimeBase && path !== "/setup"
  if (!state.demo && !lost && !state.problems.length && !firstLane) return null
  return (
    <div className="flex flex-col gap-2 px-4 pt-5 sm:px-8">
      {state.demo && (
        <Alert role="note">
          <InfoIcon aria-hidden />
          <AlertTitle>Demo data</AlertTitle>
          <AlertDescription>These lanes and issues are stand-ins made by pnpm demo. Nothing here touches your real SEMOSS or GitHub.</AlertDescription>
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
      {firstLane && (
        <Alert role="note">
          <InfoIcon aria-hidden />
          <AlertTitle>One step before your first lane</AlertTitle>
          <AlertDescription>
            Every lane starts from a copy of the main server&apos;s files, and that copy has not been made yet.{" "}
            <Link href="/setup" className="font-medium underline">
              Make it in Setup
            </Link>
          </AlertDescription>
        </Alert>
      )}
    </div>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { state, lost, news } = useLanes()
  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)]">
      <Sidebar state={state} />
      <div className="flex min-w-0 flex-col">
        {state && <Road state={state} />}
        <p role="status" aria-live="polite" className="sr-only">
          {news}
        </p>
        {state && <Notices state={state} lost={lost} />}
        <AutoStart />
        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {state ? (
            children
          ) : (
            <div role="status" className="flex max-w-sm flex-col gap-3 text-sm">
              <p>{lost ? "Cannot reach this page's server. Check that it is still running. Trying again every few seconds." : "Reading your lanes..."}</p>
              <LaneLine busy={!lost} />
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
