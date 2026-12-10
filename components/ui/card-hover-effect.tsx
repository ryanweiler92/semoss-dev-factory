"use client"

import { AnimatePresence, motion } from "motion/react"
import * as React from "react"

import { cn } from "@/lib/utils"

type HoverContextValue = {
  hoveredId: string | null
  setHoveredId: (id: string | null) => void
  layoutId: string
  highlightClassName?: string
}

const HoverEffectContext = React.createContext<HoverContextValue | null>(null)

/** Wraps any list, grid, or strip so Aceternity's sliding hover background glides between items. */
export function HoverEffectGroup({
  children,
  className,
  highlightClassName,
  as: Tag = "div",
  ...props
}: {
  children: React.ReactNode
  className?: string
  highlightClassName?: string
  as?: React.ElementType
} & React.HTMLAttributes<HTMLElement>) {
  const [hoveredId, setHoveredId] = React.useState<string | null>(null)
  const layoutId = React.useId()

  return (
    <HoverEffectContext.Provider value={{ hoveredId, setHoveredId, layoutId, highlightClassName }}>
      <Tag className={className} onMouseLeave={() => setHoveredId(null)} {...props}>
        {children}
      </Tag>
    </HoverEffectContext.Provider>
  )
}

export function HoverEffectItem({
  id,
  children,
  className,
  highlightClassName,
  as: Tag = "div",
  ...props
}: {
  id: string
  children: React.ReactNode
  className?: string
  highlightClassName?: string
  as?: React.ElementType
} & React.HTMLAttributes<HTMLElement>) {
  const ctx = React.useContext(HoverEffectContext)
  const active = ctx?.hoveredId === id

  return (
    <Tag
      className={cn("relative", className)}
      onMouseEnter={() => ctx?.setHoveredId(id)}
      onFocus={() => ctx?.setHoveredId(id)}
      {...props}
    >
      <AnimatePresence>
        {active && ctx && (
          <motion.span
            aria-hidden
            layoutId={ctx.layoutId}
            className={cn(
              "pointer-events-none absolute inset-0 rounded-[inherit] bg-muted/75 dark:bg-muted/50",
              ctx.highlightClassName,
              highlightClassName
            )}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.14 } }}
            exit={{ opacity: 0, transition: { duration: 0.14, delay: 0.04 } }}
            transition={{ type: "spring", stiffness: 460, damping: 36 }}
          />
        )}
      </AnimatePresence>
      <div className="relative z-10 h-full">{children}</div>
    </Tag>
  )
}

// Keep Aceternity's original HoverEffect grid export for drop-in compatibility
export function HoverEffect({
  items,
  className,
}: {
  items: { title: string; description: string; link: string }[]
  className?: string
}) {
  return (
    <HoverEffectGroup className={cn("grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3", className)}>
      {items.map((item) => (
        <HoverEffectItem key={item.link} id={item.link} className="rounded-xl p-1.5">
          <a href={item.link} className="block h-full rounded-lg border bg-card p-4 text-card-foreground">
            <h4 className="font-semibold tracking-tight">{item.title}</h4>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.description}</p>
          </a>
        </HoverEffectItem>
      ))}
    </HoverEffectGroup>
  )
}
