"use client"

// Shared Motion choreography primitives so transitions feel cohesive across every page.
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import * as React from "react"

import { GlowingEffect, type GlowingVariant } from "@/components/ui/glowing-effect"
import { cn } from "@/lib/utils"

export const FAST_EASE = [0.16, 1, 0.3, 1] as const

/** Crisp page entrance that keeps content legible immediately without making the user wait. */
export function PageEnter({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: FAST_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  )
}

/** Smooth height + opacity disclosure for log blocks, job panels, and optional form sections. */
export function ExpandCollapse({ open, children, className }: { open: boolean; children: React.ReactNode; className?: string }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.2, ease: FAST_EASE }}
          className={cn("overflow-hidden", className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Animated status beacon dot with a subtle sonar ring for live ready/busy states. */
export function StatusBeacon({
  tone,
  className,
}: {
  tone: "ready" | "busy" | "problem" | "off"
  className?: string
}) {
  const reduced = useReducedMotion()
  const active = (tone === "ready" || tone === "busy") && !reduced

  return (
    <span aria-hidden className={cn("relative inline-flex size-2.5 shrink-0 items-center justify-center", className)}>
      {active && (
        <motion.span
          className={cn(
            "absolute inline-flex size-full rounded-full opacity-75",
            tone === "ready" ? "bg-ready" : "bg-busy"
          )}
          animate={{ scale: [1, 2.1], opacity: [0.65, 0] }}
          transition={{ duration: tone === "busy" ? 1.3 : 2.2, repeat: Infinity, ease: "easeOut" }}
        />
      )}
      <span
        className={cn(
          "relative inline-flex size-2 rounded-full",
          tone === "ready"
            ? "bg-ready"
            : tone === "busy"
              ? "bg-busy"
              : tone === "problem"
                ? "bg-destructive"
                : "border border-asphalt-muted"
        )}
      />
    </span>
  )
}

/** Card surface enhanced with Aceternity's cursor-tracking GlowingEffect border. */
export function GlowCard({
  children,
  className,
  variant = "lanes",
  glow = false,
  spread = 36,
  proximity = 64,
  as: Tag = "div",
  ...props
}: {
  children: React.ReactNode
  className?: string
  variant?: GlowingVariant
  glow?: boolean
  spread?: number
  proximity?: number
  as?: React.ElementType
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag
      className={cn(
        "relative rounded-xl border bg-card text-card-foreground transition-shadow duration-200 hover:shadow-sm",
        className
      )}
      {...props}
    >
      <GlowingEffect spread={spread} proximity={proximity} variant={variant} glow={glow} borderWidth={1.5} />
      <div className="relative z-10 overflow-hidden rounded-[inherit]">{children}</div>
    </Tag>
  )
}
