"use client"

import { motion, useAnimationFrame, useMotionTemplate, useMotionValue, useReducedMotion } from "motion/react"
import * as React from "react"

import { cn } from "@/lib/utils"

export function MovingBorderContainer<T extends React.ElementType = "div">({
  borderRadius = "0.5rem",
  children,
  as,
  containerClassName,
  borderClassName,
  duration = 3200,
  active = true,
  className,
  ...otherProps
}: {
  borderRadius?: string
  children: React.ReactNode
  as?: T
  containerClassName?: string
  borderClassName?: string
  duration?: number
  active?: boolean
  className?: string
} & Omit<React.ComponentPropsWithoutRef<T>, "as" | "children" | "className">) {
  const Component = (as ?? "div") as React.ElementType
  const reduced = useReducedMotion()
  const animateBorder = active && !reduced

  return (
    <Component
      className={cn("relative overflow-hidden bg-transparent p-[1.5px]", containerClassName)}
      style={{ borderRadius }}
      {...otherProps}
    >
      {animateBorder && (
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ borderRadius: `calc(${borderRadius} * 0.96)` }}>
          <MovingBorder duration={duration} rx="18%" ry="18%">
            <div
              className={cn(
                "size-24 bg-[radial-gradient(var(--centerline)_35%,transparent_65%)] opacity-90",
                borderClassName
              )}
            />
          </MovingBorder>
        </div>
      )}

      <div
        className={cn("relative flex h-full w-full items-center justify-center", className)}
        style={{ borderRadius: `calc(${borderRadius} - 1.5px)` }}
      >
        {children}
      </div>
    </Component>
  )
}

// Keep Aceternity's exported Button alias for drop-in compatibility
export function Button(props: React.ComponentProps<typeof MovingBorderContainer<"button">>) {
  return (
    <MovingBorderContainer
      as="button"
      borderRadius="0.5rem"
      containerClassName={cn("inline-flex cursor-pointer transition-transform active:scale-[0.98]", props.containerClassName)}
      className={cn(
        "gap-1.5 bg-asphalt-raised px-3.5 py-2 text-sm font-semibold text-asphalt-foreground transition-colors hover:bg-asphalt-raised/85",
        props.className
      )}
      {...props}
    />
  )
}

export function MovingBorder({
  children,
  duration = 3200,
  rx,
  ry,
  ...otherProps
}: {
  children: React.ReactNode
  duration?: number
  rx?: string
  ry?: string
} & React.SVGProps<SVGSVGElement>) {
  const pathRef = React.useRef<SVGRectElement | null>(null)
  const x = useMotionValue<number>(0)
  const y = useMotionValue<number>(0)
  const opacity = useMotionValue<number>(0)
  const reduced = useReducedMotion()

  useAnimationFrame((time) => {
    if (reduced || document.hidden) return
    const path = pathRef.current
    if (!path || !path.isConnected) return
    try {
      const length = path.getTotalLength()
      if (!length || !Number.isFinite(length)) {
        if (opacity.get() !== 0) opacity.set(0)
        return
      }
      const distance = ((time * (length / duration)) % length + length) % length
      const point = path.getPointAtLength(distance)
      x.set(point.x)
      y.set(point.y)
      if (opacity.get() !== 1) opacity.set(1)
    } catch {
      // Hidden responsive containers have a zero-length SVG rect; wait until visible.
      if (opacity.get() !== 0) opacity.set(0)
    }
  })

  const transform = useMotionTemplate`translateX(${x}px) translateY(${y}px) translateX(-50%) translateY(-50%)`

  return (
    <>
      <svg xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" className="absolute size-full" width="100%" height="100%" {...otherProps}>
        <rect fill="none" width="100%" height="100%" rx={rx} ry={ry} ref={pathRef} />
      </svg>
      <motion.div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          display: "inline-block",
          transform,
          opacity,
        }}
      >
        {children}
      </motion.div>
    </>
  )
}
