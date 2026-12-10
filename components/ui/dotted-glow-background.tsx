"use client"

import { useReducedMotion } from "motion/react"
import * as React from "react"

type DottedGlowBackgroundProps = {
  className?: string
  gap?: number
  radius?: number
  color?: string
  darkColor?: string
  glowColor?: string
  darkGlowColor?: string
  colorLightVar?: string
  colorDarkVar?: string
  glowColorLightVar?: string
  glowColorDarkVar?: string
  opacity?: number
  backgroundOpacity?: number
  speedMin?: number
  speedMax?: number
  speedScale?: number
}

function resolveCssVariable(el: Element, variableName?: string): string | null {
  if (!variableName) return null
  const normalized = variableName.startsWith("--") ? variableName : `--${variableName}`
  const fromEl = getComputedStyle(el).getPropertyValue(normalized).trim()
  if (fromEl) return fromEl
  return getComputedStyle(document.documentElement).getPropertyValue(normalized).trim() || null
}

function detectDarkMode(): boolean {
  const root = document.documentElement
  if (root.classList.contains("dark")) return true
  if (root.classList.contains("light")) return false
  return Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches)
}

export function DottedGlowBackground({
  className,
  gap = 14,
  radius = 1.5,
  color = "rgba(255,255,255,0.22)",
  darkColor,
  glowColor = "rgba(234, 197, 79, 0.75)",
  darkGlowColor,
  colorLightVar,
  colorDarkVar,
  glowColorLightVar,
  glowColorDarkVar,
  opacity = 0.55,
  backgroundOpacity = 0,
  speedMin = 0.35,
  speedMax = 1.1,
  speedScale = 0.85,
}: DottedGlowBackgroundProps) {
  const reduced = useReducedMotion()
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null)
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const colorsRef = React.useRef({ dot: color, glow: glowColor })

  React.useEffect(() => {
    const el = canvasRef.current
    const container = containerRef.current
    if (!el || !container) return
    const ctx = el.getContext("2d")
    if (!ctx) return

    let raf = 0
    let stopped = false
    let isVisible = true
    const dpr = Math.min(Math.max(1, window.devicePixelRatio || 1), 2)

    const resolveColors = () => {
      const isDark = detectDarkMode()
      if (isDark) {
        colorsRef.current = {
          dot: resolveCssVariable(container, colorDarkVar) || darkColor || color,
          glow: resolveCssVariable(container, glowColorDarkVar) || darkGlowColor || glowColor,
        }
      } else {
        colorsRef.current = {
          dot: resolveCssVariable(container, colorLightVar) || color,
          glow: resolveCssVariable(container, glowColorLightVar) || glowColor,
        }
      }
    }

    let dots: { x: number; y: number; phase: number; speed: number }[] = []

    const resizeAndBuild = () => {
      const { width, height } = container.getBoundingClientRect()
      const w = Math.max(1, Math.floor(width))
      const h = Math.max(1, Math.floor(height))
      el.width = Math.max(1, Math.floor(w * dpr))
      el.height = Math.max(1, Math.floor(h * dpr))
      el.style.width = `${w}px`
      el.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      dots = []
      const cols = Math.ceil(w / gap) + 2
      const rows = Math.ceil(h / gap) + 2
      const min = Math.min(speedMin, speedMax)
      const max = Math.max(speedMin, speedMax)
      const span = Math.max(max - min, 0)
      for (let i = -1; i < cols; i++) {
        for (let j = -1; j < rows; j++) {
          const x = i * gap + (j % 2 === 0 ? 0 : gap * 0.5)
          const y = j * gap
          dots.push({
            x,
            y,
            phase: Math.random() * Math.PI * 2,
            speed: min + Math.random() * span,
          })
        }
      }
    }

    const renderFrame = (now: number) => {
      const { width, height } = container.getBoundingClientRect()
      if (width <= 0 || height <= 0) return
      ctx.clearRect(0, 0, el.width, el.height)

      if (backgroundOpacity > 0) {
        ctx.globalAlpha = opacity
        const grad = ctx.createRadialGradient(
          width * 0.5,
          height * 0.4,
          Math.min(width, height) * 0.1,
          width * 0.5,
          height * 0.5,
          Math.max(width, height) * 0.7
        )
        grad.addColorStop(0, "rgba(0,0,0,0)")
        grad.addColorStop(1, `rgba(0,0,0,${Math.min(Math.max(backgroundOpacity, 0), 1)})`)
        ctx.fillStyle = grad
        ctx.fillRect(0, 0, width, height)
      }

      ctx.save()
      ctx.fillStyle = colorsRef.current.dot
      const time = reduced ? 0 : (now / 1000) * Math.max(speedScale, 0)
      for (const dot of dots) {
        const mod = (time * dot.speed + dot.phase) % 2
        const lin = mod < 1 ? mod : 2 - mod
        const alpha = reduced ? 0.42 : 0.22 + 0.58 * lin

        if (!reduced && alpha > 0.62) {
          const glow = (alpha - 0.62) / 0.38
          ctx.shadowColor = colorsRef.current.glow
          ctx.shadowBlur = 5 * glow
        } else {
          ctx.shadowColor = "transparent"
          ctx.shadowBlur = 0
        }

        ctx.globalAlpha = alpha * opacity
        ctx.beginPath()
        ctx.arc(dot.x, dot.y, radius, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }

    const tick = (now: number) => {
      if (stopped) return
      if (!isVisible || document.hidden) {
        raf = 0
        return
      }
      renderFrame(now)
      if (!reduced) {
        raf = requestAnimationFrame(tick)
      }
    }

    const startLoop = () => {
      if (stopped || raf || !isVisible || document.hidden) return
      if (reduced) {
        renderFrame(performance.now())
      } else {
        raf = requestAnimationFrame(tick)
      }
    }

    resolveColors()
    resizeAndBuild()
    startLoop()

    const ro = new ResizeObserver(() => {
      resizeAndBuild()
      if (reduced) renderFrame(performance.now())
    })
    ro.observe(container)

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true
        if (isVisible) startLoop()
      },
      { threshold: 0.05 }
    )
    io.observe(container)

    const mo = new MutationObserver(() => {
      resolveColors()
      if (reduced) renderFrame(performance.now())
    })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] })

    const onVisibility = () => {
      if (!document.hidden) startLoop()
    }
    document.addEventListener("visibilitychange", onVisibility)

    return () => {
      stopped = true
      if (raf) cancelAnimationFrame(raf)
      document.removeEventListener("visibilitychange", onVisibility)
      ro.disconnect()
      io.disconnect()
      mo.disconnect()
    }
  }, [
    gap,
    radius,
    color,
    darkColor,
    glowColor,
    darkGlowColor,
    colorLightVar,
    colorDarkVar,
    glowColorLightVar,
    glowColorDarkVar,
    opacity,
    backgroundOpacity,
    speedMin,
    speedMax,
    speedScale,
    reduced,
  ])

  return (
    <div
      ref={containerRef}
      aria-hidden
      className={className}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
    >
      <canvas ref={canvasRef} style={{ display: "block", width: "100%", height: "100%" }} />
    </div>
  )
}
