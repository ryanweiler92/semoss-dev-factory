"use client"

import { motion, useReducedMotion } from "motion/react"
import * as React from "react"

import { cn } from "@/lib/utils"

type Direction = "TOP" | "LEFT" | "BOTTOM" | "RIGHT"

const DIRECTIONS: Direction[] = ["TOP", "LEFT", "BOTTOM", "RIGHT"]

const MOVING_MAP: Record<Direction, string> = {
  TOP: "radial-gradient(28% 55% at 50% 0%, var(--centerline) 0%, transparent 100%)",
  LEFT: "radial-gradient(24% 48% at 0% 50%, var(--centerline) 0%, transparent 100%)",
  BOTTOM: "radial-gradient(28% 55% at 50% 100%, var(--centerline) 0%, transparent 100%)",
  RIGHT: "radial-gradient(24% 48% at 100% 50%, var(--centerline) 0%, transparent 100%)",
}

const HIGHLIGHT = "radial-gradient(80% 180% at 50% 50%, var(--ready) 0%, var(--centerline) 55%, transparent 100%)"

export function HoverBorderGradient<T extends React.ElementType = "button">({
  children,
  containerClassName,
  className,
  as,
  duration = 1.1,
  clockwise = true,
  disabled,
  ...props
}: {
  children: React.ReactNode
  as?: T
  containerClassName?: string
  className?: string
  duration?: number
  clockwise?: boolean
  disabled?: boolean
} & Omit<React.ComponentPropsWithoutRef<T>, "as" | "children" | "className">) {
  const Tag = (as ?? "button") as React.ElementType
  const reduced = useReducedMotion()
  const [hovered, setHovered] = React.useState(false)
  const [direction, setDirection] = React.useState<Direction>("TOP")

  React.useEffect(() => {
    if (hovered || disabled || reduced) return
    const interval = setInterval(() => {
      if (document.hidden) return
      setDirection((prev) => {
        const index = DIRECTIONS.indexOf(prev)
        const next = clockwise
          ? (index - 1 + DIRECTIONS.length) % DIRECTIONS.length
          : (index + 1) % DIRECTIONS.length
        return DIRECTIONS[next]
      })
    }, duration * 1000)
    return () => clearInterval(interval)
  }, [hovered, disabled, reduced, duration, clockwise])

  return (
    <Tag
      disabled={disabled}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={cn(
        "group/hbg relative inline-flex w-fit cursor-pointer items-center justify-center overflow-hidden rounded-md border border-border/80 bg-asphalt/15 p-[1.5px] transition-transform duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 dark:bg-white/10",
        containerClassName
      )}
      {...props}
    >
      <div
        className={cn(
          "relative z-10 inline-flex h-8 w-auto items-center justify-center gap-1.5 rounded-[calc(0.375rem-1.5px)] bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors group-hover/hbg:bg-primary/92 [&_svg]:size-4 [&_svg]:shrink-0",
          className
        )}
      >
        {children}
      </div>
      {!disabled && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-0 rounded-[inherit]"
          style={{ filter: "blur(1.5px)" }}
          initial={{ background: MOVING_MAP[direction] }}
          animate={{
            background: hovered ? HIGHLIGHT : MOVING_MAP[direction],
          }}
          transition={{ ease: "linear", duration: reduced ? 0 : duration }}
        />
      )}
      <div aria-hidden className="pointer-events-none absolute inset-[1.5px] z-[1] rounded-[calc(0.375rem-1.5px)] bg-primary" />
    </Tag>
  )
}
