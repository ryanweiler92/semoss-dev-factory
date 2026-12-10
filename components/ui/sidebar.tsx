"use client"

import { MenuIcon, XIcon } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import Link from "next/link"
import * as React from "react"

import { cn } from "@/lib/utils"

interface SidebarLinkItem {
  label: string
  href: string
  icon: React.ReactNode
}

interface SidebarContextProps {
  open: boolean
  setOpen: React.Dispatch<React.SetStateAction<boolean>>
  mobileOpen: boolean
  setMobileOpen: React.Dispatch<React.SetStateAction<boolean>>
  animate: boolean
}

const SidebarContext = React.createContext<SidebarContextProps | undefined>(undefined)

export function useSidebar() {
  const context = React.useContext(SidebarContext)
  if (!context) {
    throw new Error("useSidebar must be used within a SidebarProvider")
  }
  return context
}

export function SidebarProvider({
  children,
  open: openProp,
  setOpen: setOpenProp,
  animate = true,
}: {
  children: React.ReactNode
  open?: boolean
  setOpen?: React.Dispatch<React.SetStateAction<boolean>>
  animate?: boolean
}) {
  const [openState, setOpenState] = React.useState(true)
  const [mobileOpen, setMobileOpen] = React.useState(false)

  const open = openProp !== undefined ? openProp : openState
  const setOpen = setOpenProp !== undefined ? setOpenProp : setOpenState

  return (
    <SidebarContext.Provider value={{ open, setOpen, mobileOpen, setMobileOpen, animate }}>
      {children}
    </SidebarContext.Provider>
  )
}

export function Sidebar({
  children,
  open,
  setOpen,
  animate = false,
}: {
  children: React.ReactNode
  open?: boolean
  setOpen?: React.Dispatch<React.SetStateAction<boolean>>
  animate?: boolean
}) {
  return (
    <SidebarProvider open={open} setOpen={setOpen} animate={animate}>
      {children}
    </SidebarProvider>
  )
}

export function DesktopSidebar({
  className,
  children,
  ...props
}: React.ComponentProps<typeof motion.aside>) {
  const { open, animate } = useSidebar()
  return (
    <motion.aside
      className={cn(
        "hidden bg-asphalt text-asphalt-foreground lg:sticky lg:top-0 lg:flex lg:h-svh lg:flex-col lg:shrink-0",
        className
      )}
      animate={animate ? { width: open ? "14.5rem" : "4.25rem" } : undefined}
      transition={{ type: "spring", stiffness: 360, damping: 34 }}
      {...props}
    >
      {children}
    </motion.aside>
  )
}

export function MobileSidebar({
  brand,
  action,
  className,
  children,
}: {
  brand: React.ReactNode
  action?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  const { mobileOpen, setMobileOpen } = useSidebar()

  React.useEffect(() => {
    if (!mobileOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [mobileOpen, setMobileOpen])

  return (
    <div className={cn("bg-asphalt text-asphalt-foreground lg:hidden", className)}>
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
            className="inline-flex size-8 items-center justify-center rounded-md text-asphalt-foreground transition-colors hover:bg-asphalt-raised"
          >
            <MenuIcon className="size-4" />
          </button>
          {brand}
        </div>
        {action}
      </div>
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px]"
            />
            <motion.aside
              aria-label="Mobile navigation"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 36 }}
              className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-asphalt px-4 py-5 text-asphalt-foreground shadow-2xl"
            >
              <div className="mb-6 flex items-center justify-between">
                {brand}
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex size-8 items-center justify-center rounded-md text-asphalt-muted transition-colors hover:bg-asphalt-raised hover:text-asphalt-foreground"
                >
                  <XIcon className="size-4" />
                </button>
              </div>
              <div className="flex flex-1 flex-col" onClick={() => setMobileOpen(false)}>
                {children}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

export function SidebarLink({
  link,
  active,
  layoutId = "sidebar-active-item",
  badge,
  className,
}: {
  link: SidebarLinkItem
  active?: boolean
  layoutId?: string
  badge?: React.ReactNode
  className?: string
}) {
  const { open, animate } = useSidebar()
  const showLabel = !animate || open

  return (
    <Link
      href={link.href}
      aria-current={active ? "page" : undefined}
      title={!showLabel ? link.label : undefined}
      className={cn(
        "group/sidebar relative flex h-9 shrink-0 items-center gap-2.5 rounded-md px-3 text-sm font-medium text-asphalt-muted transition-colors duration-150 hover:text-asphalt-foreground",
        active && "text-asphalt-foreground",
        !showLabel && "justify-center px-0",
        className
      )}
    >
      {active && (
        <motion.span
          aria-hidden
          layoutId={layoutId}
          transition={{ type: "spring", stiffness: 460, damping: 36 }}
          className="absolute inset-0 rounded-md bg-asphalt-raised"
        />
      )}
      {active && (
        <motion.span
          aria-hidden
          layoutId={`${layoutId}-bar`}
          transition={{ type: "spring", stiffness: 460, damping: 36 }}
          className="absolute inset-y-1.5 left-0 z-10 w-0.75 rounded-full bg-centerline"
        />
      )}
      <span className="relative z-10 shrink-0 transition-transform duration-150 group-hover/sidebar:scale-105">
        {link.icon}
      </span>
      <AnimatePresence initial={false}>
        {showLabel && (
          <motion.span
            initial={{ opacity: 0, width: 0 }}
            animate={{ opacity: 1, width: "auto" }}
            exit={{ opacity: 0, width: 0 }}
            transition={{ duration: 0.15 }}
            className="relative z-10 inline-flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap transition-transform duration-150 group-hover/sidebar:translate-x-0.5"
          >
            <span>{link.label}</span>
            {badge}
          </motion.span>
        )}
      </AnimatePresence>
    </Link>
  )
}
