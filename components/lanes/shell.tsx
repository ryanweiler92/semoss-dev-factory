"use client"

// The frame around every page: the sidebar, the port strip (the road) across the top, and page-wide notices.
import {
  GitPullRequestIcon,
  InfoIcon,
  LayoutGridIcon,
  MoonIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PlusIcon,
  ScrollTextIcon,
  SettingsIcon,
  SunIcon,
  TicketIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTheme } from "next-themes"
import * as React from "react"

import { AutoStart } from "@/components/lanes/auto-start"
import { LaneLine } from "@/components/lanes/bits"
import { laneStatus } from "@/components/lanes/lane-parts"
import { FAST_EASE, StatusBeacon } from "@/components/lanes/motion-primitives"
import { useLanes } from "@/components/lanes/provider"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { HoverEffectGroup, HoverEffectItem } from "@/components/ui/card-hover-effect"
import { DottedGlowBackground } from "@/components/ui/dotted-glow-background"
import { LoaderFive, LoaderOne } from "@/components/ui/loader"
import { MovingBorderContainer } from "@/components/ui/moving-border"
import { DesktopSidebar, MobileSidebar, Sidebar, SidebarLink, useSidebar } from "@/components/ui/sidebar"
import { Tooltip } from "@/components/ui/tooltip-card"
import { type ControllerState, type Lane, MAIN_PORT } from "@/lib/lanes/logic"
import { cn } from "@/lib/utils"

function Logo() {
  return (
    <motion.svg
      aria-hidden
      viewBox="0 0 32 32"
      className="size-8 shrink-0 rounded-md bg-asphalt-raised text-marking"
      whileHover="hover"
    >
      <motion.path
        d="M11 5v22M21 5v22"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeDasharray="4 4"
        variants={{ hover: { strokeDashoffset: [0, -16], transition: { duration: 0.65, ease: "linear", repeat: Infinity } } }}
      />
      <path d="M16 5v22" fill="none" stroke="var(--centerline)" strokeWidth="2" />
    </motion.svg>
  )
}

function Brand({ compact }: { compact?: boolean }) {
  return (
    <Link href="/" className="group/brand flex items-center gap-2.5 rounded-md">
      <Logo />
      {!compact && (
        <span className="truncate text-base leading-none font-bold tracking-tight whitespace-nowrap">
          SEMOSS Lanes
        </span>
      )}
    </Link>
  )
}

const NAV = [
  { href: "/", label: "Board", icon: LayoutGridIcon, match: (path: string) => path === "/" || path.startsWith("/lanes") || path === "/new" },
  { href: "/issues", label: "Issues", icon: TicketIcon, match: (path: string) => path.startsWith("/issues") },
  { href: "/reviews", label: "Reviews", icon: GitPullRequestIcon, match: (path: string) => path.startsWith("/reviews") },
  { href: "/logs", label: "Logs", icon: ScrollTextIcon, match: (path: string) => path.startsWith("/logs") },
  { href: "/setup", label: "Setup", icon: SettingsIcon, match: (path: string) => path.startsWith("/setup") },
]

function NewLaneCta({ canCreate, compact }: { canCreate: boolean; compact?: boolean }) {
  if (!canCreate) {
    return (
      <span
        aria-disabled="true"
        className={cn(
          "inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-marking/30 px-3 text-sm font-semibold text-asphalt-muted opacity-60 select-none",
          compact && "size-9 px-0"
        )}
      >
        <PlusIcon className="size-4 shrink-0" />
        {!compact && <span>New lane</span>}
      </span>
    )
  }

  return (
    <MovingBorderContainer
      as={Link}
      href="/new"
      borderRadius="0.5rem"
      duration={3600}
      containerClassName={cn(
        "group/cta inline-flex w-full transition-transform duration-150 hover:scale-[1.01] active:scale-[0.98]",
        compact && "w-9"
      )}
      borderClassName="size-24 bg-[radial-gradient(var(--centerline)_35%,transparent_65%)] opacity-95"
      className={cn(
        "h-8.5 gap-1.5 bg-marking px-3 text-sm font-semibold text-asphalt transition-colors group-hover/cta:bg-asphalt-foreground",
        compact && "px-0"
      )}
      title={compact ? "New lane" : undefined}
      aria-label={compact ? "New lane" : undefined}
    >
      <PlusIcon className="size-4 shrink-0 transition-transform duration-150 group-hover/cta:rotate-90" />
      {!compact && <span className="whitespace-nowrap">New lane</span>}
    </MovingBorderContainer>
  )
}

const emptySubscribe = () => () => {}

function ThemeToggle({ compact }: { compact?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme()
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )
  const dark = mounted && resolvedTheme === "dark"

  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      title="Switch theme (D)"
      className={cn(
        "flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-xs text-asphalt-muted transition-colors hover:bg-asphalt-raised hover:text-asphalt-foreground",
        compact && "justify-center px-0"
      )}
    >
      <span className="relative flex size-4 shrink-0 items-center justify-center">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={dark ? "moon" : "sun"}
            initial={{ opacity: 0, rotate: -45, scale: 0.7 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: 45, scale: 0.7 }}
            transition={{ duration: 0.16 }}
            className="inline-flex"
          >
            {dark ? <MoonIcon className="size-3.5 text-centerline" /> : <SunIcon className="size-3.5 text-centerline" />}
          </motion.span>
        </AnimatePresence>
      </span>
      {!compact && (
        <span className="flex flex-1 items-center justify-between whitespace-nowrap">
          <span>{dark ? "Dark road" : "Light road"}</span>
          <kbd className="rounded bg-asphalt-raised px-1.5 py-0.5 font-mono text-[11px] font-semibold text-asphalt-foreground">
            D
          </kbd>
        </span>
      )}
    </button>
  )
}

function NavList({ state, layoutId }: { state: ControllerState | null; layoutId: string }) {
  const path = usePathname()
  const needsSetup = state !== null && state.toolFound && !state.setup.runtimeBase

  return (
    <nav aria-label="Pages" className="flex flex-col gap-1">
      {NAV.map(({ href, label, icon: Icon, match }) => {
        const here = match(path)
        const count = href === "/" && state ? state.lanes.length : null
        return (
          <SidebarLink
            key={href}
            active={here}
            layoutId={layoutId}
            link={{ href, label, icon: <Icon aria-hidden className="size-4" /> }}
            badge={
              <>
                {count !== null && (
                  <span className="ml-auto rounded bg-asphalt/50 px-1.5 py-0.5 font-mono text-[11px] tabular-nums">
                    {count}
                  </span>
                )}
                {href === "/setup" && needsSetup && (
                  <span aria-label="needs a step" className="ml-auto size-2 rounded-full bg-centerline" />
                )}
              </>
            }
          />
        )
      })}
    </nav>
  )
}

function SidebarChrome({ state }: { state: ControllerState | null }) {
  const { open, setOpen } = useSidebar()
  const canCreate = Boolean(state?.toolFound && state.setup.runtimeBase)

  return (
    <>
      <DesktopSidebar className="border-r border-white/6">
        <div className={cn("flex flex-col gap-6 px-3 py-5", !open && "items-center px-2")}>
          <div className={cn("flex items-center justify-between gap-2 px-1", !open && "flex-col gap-3 px-0")}>
            <Brand compact={!open} />
            <button
              type="button"
              onClick={() => setOpen((prev) => !prev)}
              aria-label={open ? "Collapse sidebar" : "Expand sidebar"}
              title={open ? "Collapse sidebar" : "Expand sidebar"}
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-asphalt-muted transition-colors hover:bg-asphalt-raised hover:text-asphalt-foreground"
            >
              {open ? <PanelLeftCloseIcon className="size-4" /> : <PanelLeftOpenIcon className="size-4" />}
            </button>
          </div>
          <NavList state={state} layoutId="desktop-sidebar-nav" />
          <div className={cn("px-0.5", !open && "px-0")}>
            <NewLaneCta canCreate={canCreate} compact={!open} />
          </div>
        </div>
        <div className={cn("mt-auto flex flex-col gap-2 border-t border-white/8 px-3 py-4 text-xs text-asphalt-muted", !open && "items-center px-2")}>
          {open && state && (
            <p className="truncate px-2 font-mono text-[11px]" title={state.root}>
              {state.root.replace(/^\/Users\/[^/]+/, "~")}
            </p>
          )}
          <ThemeToggle compact={!open} />
        </div>
      </DesktopSidebar>

      <MobileSidebar
        brand={<Brand />}
        action={
          <div className="w-fit">
            <NewLaneCta canCreate={canCreate} />
          </div>
        }
      >
        <div className="flex flex-1 flex-col gap-6">
          <NavList state={state} layoutId="mobile-sidebar-nav" />
          <div className="mt-auto flex flex-col gap-2 border-t border-white/8 pt-4 text-xs text-asphalt-muted">
            {state && (
              <p className="truncate px-2 font-mono text-[11px]" title={state.root}>
                {state.root.replace(/^\/Users\/[^/]+/, "~")}
              </p>
            )}
            <ThemeToggle />
          </div>
        </div>
      </MobileSidebar>
    </>
  )
}

/** The four ports as lanes of a road, seen from above: who is on each right now. */
function Road({ state }: { state: ControllerState }) {
  return (
    <section aria-label="Ports" className="relative overflow-hidden border-b border-white/8 bg-asphalt text-asphalt-foreground">
      <DottedGlowBackground
        gap={16}
        radius={1.15}
        color="rgba(255, 255, 255, 0.14)"
        darkColor="rgba(255, 255, 255, 0.14)"
        glowColor="rgba(235, 198, 72, 0.65)"
        darkGlowColor="rgba(235, 198, 72, 0.65)"
        opacity={0.4}
        speedScale={0.6}
      />
      <HoverEffectGroup
        className="relative z-10 flex items-stretch overflow-x-auto px-2 py-2.5 lg:px-3"
        highlightClassName="bg-asphalt-raised/90 dark:bg-asphalt-raised/90 rounded-md"
      >
        <RoadLane
          id="main"
          port={MAIN_PORT}
          name="Main server"
          word={state.mainUp ? "running" : "stopped"}
          tone={state.mainUp ? "ready" : "off"}
          detail="Primary SEMOSS server. Never modified or restarted by lane actions."
        />
        <div aria-hidden className="center-line mx-1.5 shrink-0" />
        {state.slots.map(({ slot, http, lane: task }, index) => {
          const lane = state.lanes.find((other) => other.task === task)
          const status = lane && laneStatus(lane)
          return (
            <React.Fragment key={slot}>
              {index > 0 && <div aria-hidden className="lane-divider mx-1.5 shrink-0" />}
              {lane && status ? (
                <RoadLane
                  id={`slot-${slot}`}
                  port={http}
                  name={lane.task}
                  href={`/lanes/${lane.task}`}
                  word={status.word.toLowerCase()}
                  tone={status.tone === "ready" ? "ready" : "busy"}
                  lane={lane}
                  detail={status.detail || (lane.job?.lastLine ?? `Port ${http} (slot ${slot})`)}
                />
              ) : (
                <RoadLane
                  id={`slot-${slot}`}
                  port={http}
                  name="free"
                  tone="off"
                  detail={`Open lane slot ${slot} on port ${http}. Ready for a new or parked lane.`}
                />
              )}
            </React.Fragment>
          )
        })}
      </HoverEffectGroup>
    </section>
  )
}

function RoadLane({
  id,
  port,
  name,
  word,
  tone,
  href,
  detail,
  lane,
}: {
  id: string
  port: number
  name: string
  word?: string
  tone: "ready" | "busy" | "off"
  href?: string
  detail: string
  lane?: Lane
}) {
  const branches = lane?.repos.filter((repo) => repo.role === "branch" || repo.role === "attached") ?? []
  const body = (
    <>
      <span className="flex items-center gap-2">
        <StatusBeacon tone={tone} />
        <span className="font-mono text-sm font-semibold tabular-nums">{port}</span>
        {word && (
          <motion.span
            key={word}
            initial={{ opacity: 0, y: -2 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15 }}
            className="text-xs text-asphalt-muted"
          >
            {word}
          </motion.span>
        )}
      </span>
      <span className={cn("truncate text-sm", tone === "off" ? "text-asphalt-muted" : "font-medium")}>{name}</span>
      {tone === "busy" && <LaneLine busy className="mt-0.5" />}
    </>
  )
  const box = "flex min-w-36 h-full flex-col justify-center gap-1 rounded-md px-3 py-1.5"

  const tooltipContent = (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-foreground">{name === "free" ? `Port ${port} free` : name}</span>
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">:{port}</span>
      </div>
      <p className="leading-snug text-muted-foreground">{detail}</p>
      {branches.length > 0 && (
        <div className="flex flex-col gap-0.5 border-t pt-1.5 font-mono text-[11px] text-foreground/85">
          {branches.map((repo) => (
            <span key={repo.name} className="truncate">
              {repo.name}: {repo.branch}
            </span>
          ))}
        </div>
      )}
    </div>
  )

  return (
    <HoverEffectItem id={id} className="min-w-36 flex-1 rounded-md">
      <Tooltip content={tooltipContent} containerClassName="h-full w-full">
        {href ? (
          <Link href={href} className={box} aria-label={`${name} on port ${port}, ${word}`}>
            {body}
          </Link>
        ) : (
          <div className={box}>{body}</div>
        )}
      </Tooltip>
    </HoverEffectItem>
  )
}

function Notices({ state, lost }: { state: ControllerState; lost: boolean }) {
  const path = usePathname()
  const firstLane = state.toolFound && !state.setup.runtimeBase && path !== "/setup"
  const items: { key: string; node: React.ReactNode }[] = []

  if (state.demo) {
    items.push({
      key: "demo",
      node: (
        <Alert role="note">
          <InfoIcon aria-hidden />
          <AlertTitle>Demo data</AlertTitle>
          <AlertDescription>These lanes and issues are stand-ins made by pnpm demo. Nothing here touches your real SEMOSS or GitHub.</AlertDescription>
        </Alert>
      ),
    })
  }
  if (lost) {
    items.push({
      key: "lost",
      node: (
        <Alert>
          <TriangleAlertIcon aria-hidden className="text-busy" />
          <AlertTitle>Lost contact with this page&apos;s server</AlertTitle>
          <AlertDescription>What you see may be out of date. Trying again every few seconds.</AlertDescription>
        </Alert>
      ),
    })
  }
  for (const problem of state.problems) {
    items.push({
      key: `problem-${problem}`,
      node: (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>Something is in the way</AlertTitle>
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ),
    })
  }
  if (firstLane) {
    items.push({
      key: "first-lane",
      node: (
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
      ),
    })
  }

  return (
    <AnimatePresence initial={false}>
      {items.length > 0 && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.2, ease: FAST_EASE }}
          className="overflow-hidden"
        >
          <div className="flex flex-col gap-2 px-4 pt-5 sm:px-8">
            <AnimatePresence initial={false}>
              {items.map((item) => (
                <motion.div
                  key={item.key}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: FAST_EASE }}
                >
                  {item.node}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { state, lost, news } = useLanes()
  const path = usePathname()
  const [sidebarOpen, setSidebarOpen] = React.useState(true)

  return (
    <Sidebar open={sidebarOpen} setOpen={setSidebarOpen} animate>
      <div className="flex min-h-svh flex-col lg:flex-row">
        <SidebarChrome state={state} />
        <div className="flex min-w-0 flex-1 flex-col">
          {state && <Road state={state} />}
          <p role="status" aria-live="polite" className="sr-only">
            {news}
          </p>
          {state && <Notices state={state} lost={lost} />}
          <AutoStart />
          <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8">
            {state ? (
              <motion.div
                key={path}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, ease: FAST_EASE }}
              >
                {children}
              </motion.div>
            ) : (
              <div
                role="status"
                className="relative flex max-w-md flex-col gap-4 overflow-hidden rounded-xl border bg-card p-6 text-sm shadow-xs"
              >
                <DottedGlowBackground
                  gap={16}
                  radius={1.2}
                  color="rgba(100, 100, 110, 0.2)"
                  darkColor="rgba(220, 220, 230, 0.16)"
                  glowColor="rgba(218, 175, 45, 0.55)"
                  opacity={0.45}
                />
                <div className="relative z-10 flex items-center gap-3">
                  {!lost && <LoaderOne />}
                  {lost ? (
                    <p className="text-foreground">Cannot reach this page&apos;s server. Check that it is still running. Trying again every few seconds.</p>
                  ) : (
                    <LoaderFive text="Reading your lanes..." className="text-foreground" />
                  )}
                </div>
                <LaneLine busy={!lost} className="relative z-10" />
              </div>
            )}
          </main>
        </div>
      </div>
    </Sidebar>
  )
}
