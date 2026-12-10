"use client"

import { animate, useReducedMotion } from "motion/react"
import * as React from "react"

import { cn } from "@/lib/utils"

type GlowingVariant = "lanes" | "ready" | "busy" | "problem" | "white" | "default"

interface GlowingEffectProps {
  blur?: number
  inactiveZone?: number
  proximity?: number
  spread?: number
  variant?: GlowingVariant
  glow?: boolean
  className?: string
  disabled?: boolean
  movementDuration?: number
  borderWidth?: number
}

// Highway-tuned radial/conic border palettes so cards glow in the app's own colors
const GRADIENTS: Record<GlowingVariant, string> = {
  lanes: `radial-gradient(circle, var(--centerline) 10%, transparent 22%),
    radial-gradient(circle at 40% 40%, var(--busy) 6%, transparent 18%),
    radial-gradient(circle at 60% 60%, var(--ready) 8%, transparent 20%),
    repeating-conic-gradient(
      from 236.84deg at 50% 50%,
      var(--centerline) 0%,
      var(--ready) calc(33% / var(--repeating-conic-gradient-times)),
      var(--busy) calc(66% / var(--repeating-conic-gradient-times)),
      var(--centerline) calc(100% / var(--repeating-conic-gradient-times))
    )`,
  ready: `radial-gradient(circle, var(--ready) 12%, transparent 24%),
    radial-gradient(circle at 50% 50%, var(--centerline) 6%, transparent 18%),
    repeating-conic-gradient(
      from 236.84deg at 50% 50%,
      var(--ready) 0%,
      var(--centerline) calc(50% / var(--repeating-conic-gradient-times)),
      var(--ready) calc(100% / var(--repeating-conic-gradient-times))
    )`,
  busy: `radial-gradient(circle, var(--busy) 12%, transparent 24%),
    radial-gradient(circle at 50% 50%, var(--centerline) 8%, transparent 20%),
    repeating-conic-gradient(
      from 236.84deg at 50% 50%,
      var(--busy) 0%,
      var(--centerline) calc(50% / var(--repeating-conic-gradient-times)),
      var(--busy) calc(100% / var(--repeating-conic-gradient-times))
    )`,
  problem: `radial-gradient(circle, var(--destructive) 12%, transparent 24%),
    radial-gradient(circle at 50% 50%, var(--busy) 6%, transparent 18%),
    repeating-conic-gradient(
      from 236.84deg at 50% 50%,
      var(--destructive) 0%,
      var(--busy) calc(50% / var(--repeating-conic-gradient-times)),
      var(--destructive) calc(100% / var(--repeating-conic-gradient-times))
    )`,
  white: `repeating-conic-gradient(
    from 236.84deg at 50% 50%,
    var(--foreground),
    var(--foreground) calc(25% / var(--repeating-conic-gradient-times))
  )`,
  default: `radial-gradient(circle, #dd7bbb 10%, #dd7bbb00 20%),
    radial-gradient(circle at 40% 40%, #d79f1e 5%, #d79f1e00 15%),
    radial-gradient(circle at 60% 60%, #5a922c 10%, #5a922c00 20%),
    radial-gradient(circle at 40% 60%, #4c7894 10%, #4c789400 20%),
    repeating-conic-gradient(
      from 236.84deg at 50% 50%,
      #dd7bbb 0%,
      #d79f1e calc(25% / var(--repeating-conic-gradient-times)),
      #5a922c calc(50% / var(--repeating-conic-gradient-times)),
      #4c7894 calc(75% / var(--repeating-conic-gradient-times)),
      #dd7bbb calc(100% / var(--repeating-conic-gradient-times))
    )`,
}

const GlowingEffect = React.memo(
  ({
    blur = 0,
    inactiveZone = 0.01,
    proximity = 56,
    spread = 32,
    variant = "lanes",
    glow = false,
    className,
    movementDuration = 1.4,
    borderWidth = 1.5,
    disabled = false,
  }: GlowingEffectProps) => {
    const reduced = useReducedMotion()
    const isDisabled = disabled || Boolean(reduced)
    const containerRef = React.useRef<HTMLDivElement>(null)
    const lastPosition = React.useRef({ x: 0, y: 0 })
    const animationFrameRef = React.useRef<number>(0)

    const handleMove = React.useCallback(
      (e?: MouseEvent | { x: number; y: number }) => {
        if (!containerRef.current) return

        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current)
        }

        animationFrameRef.current = requestAnimationFrame(() => {
          const element = containerRef.current
          if (!element) return

          const { left, top, width, height } = element.getBoundingClientRect()
          const mouseX = e?.x ?? lastPosition.current.x
          const mouseY = e?.y ?? lastPosition.current.y

          if (e) {
            lastPosition.current = { x: mouseX, y: mouseY }
          }

          const centerX = left + width * 0.5
          const centerY = top + height * 0.5
          const distanceFromCenter = Math.hypot(mouseX - centerX, mouseY - centerY)
          const inactiveRadius = 0.5 * Math.min(width, height) * inactiveZone

          if (distanceFromCenter < inactiveRadius) {
            element.style.setProperty("--active", "0")
            return
          }

          const isActive =
            mouseX > left - proximity &&
            mouseX < left + width + proximity &&
            mouseY > top - proximity &&
            mouseY < top + height + proximity

          element.style.setProperty("--active", isActive ? "1" : "0")

          if (!isActive) return

          const currentAngle = parseFloat(element.style.getPropertyValue("--start")) || 0
          const targetAngle = (180 * Math.atan2(mouseY - centerY, mouseX - centerX)) / Math.PI + 90
          const angleDiff = ((targetAngle - currentAngle + 180) % 360) - 180
          const newAngle = currentAngle + angleDiff

          animate(currentAngle, newAngle, {
            duration: movementDuration,
            ease: [0.16, 1, 0.3, 1],
            onUpdate: (value) => {
              element.style.setProperty("--start", String(value))
            },
          })
        })
      },
      [inactiveZone, proximity, movementDuration]
    )

    React.useEffect(() => {
      if (isDisabled) return

      const handleScroll = () => handleMove()
      const handlePointerMove = (e: PointerEvent) => handleMove(e)

      window.addEventListener("scroll", handleScroll, { passive: true })
      document.body.addEventListener("pointermove", handlePointerMove, { passive: true })

      return () => {
        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current)
        }
        window.removeEventListener("scroll", handleScroll)
        document.body.removeEventListener("pointermove", handlePointerMove)
      }
    }, [handleMove, isDisabled])

    return (
      <div
        ref={containerRef}
        aria-hidden
        style={
          {
            "--blur": `${blur}px`,
            "--spread": spread,
            "--start": "0",
            "--active": glow ? "0.65" : "0",
            "--glowingeffect-border-width": `${borderWidth}px`,
            "--repeating-conic-gradient-times": "5",
            "--gradient": GRADIENTS[variant],
          } as React.CSSProperties
        }
        className={cn(
          "pointer-events-none absolute inset-0 rounded-[inherit] opacity-100 transition-opacity",
          blur > 0 && "blur-[var(--blur)]",
          className,
          isDisabled && "hidden"
        )}
      >
        <div
          className={cn(
            "glow rounded-[inherit]",
            'after:content-[""] after:absolute after:inset-[calc(-1*var(--glowingeffect-border-width))] after:rounded-[inherit]',
            "after:[border:var(--glowingeffect-border-width)_solid_transparent]",
            "after:[background:var(--gradient)] after:[background-attachment:fixed]",
            "after:opacity-[var(--active)] after:transition-opacity after:duration-300",
            "after:[mask-clip:padding-box,border-box]",
            "after:[mask-composite:intersect]",
            "after:[mask-image:linear-gradient(#0000,#0000),conic-gradient(from_calc((var(--start)-var(--spread))*1deg),#00000000_0deg,#fff,#00000000_calc(var(--spread)*2deg))]"
          )}
        />
      </div>
    )
  }
)

GlowingEffect.displayName = "GlowingEffect"

export { GlowingEffect }
export type { GlowingEffectProps, GlowingVariant }
