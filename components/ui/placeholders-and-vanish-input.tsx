"use client"

import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import * as React from "react"

import { cn } from "@/lib/utils"

type PixelDot = {
  x: number
  y: number
  r: number
  color: string
}

export function PlaceholdersAndVanishInput({
  placeholders,
  onChange,
  onSubmit,
  className,
  inputClassName,
  ariaLabel,
  invalid,
  submitLabel = "Open",
}: {
  placeholders: string[]
  onChange?: (value: string) => void
  /** Return false to keep the text in the input (for example on a validation error). */
  onSubmit: (value: string) => boolean | void
  className?: string
  inputClassName?: string
  ariaLabel?: string
  invalid?: boolean
  submitLabel?: string
}) {
  const reduced = useReducedMotion()
  const [currentPlaceholder, setCurrentPlaceholder] = React.useState(0)
  const [value, setValue] = React.useState("")
  const [animating, setAnimating] = React.useState(false)

  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const particlesRef = React.useRef<PixelDot[]>([])
  const inputRef = React.useRef<HTMLInputElement>(null)
  const rafRef = React.useRef<number>(0)

  React.useEffect(() => {
    if (placeholders.length <= 1 || reduced) return
    let interval: ReturnType<typeof setInterval> | null = null

    const start = () => {
      if (interval) clearInterval(interval)
      interval = setInterval(() => {
        setCurrentPlaceholder((prev) => (prev + 1) % placeholders.length)
      }, 3400)
    }

    const onVisibility = () => {
      if (document.visibilityState !== "visible") {
        if (interval) {
          clearInterval(interval)
          interval = null
        }
      } else {
        start()
      }
    }

    start()
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      if (interval) clearInterval(interval)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [placeholders, reduced])

  React.useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const drawText = React.useCallback((text: string) => {
    if (!inputRef.current || !canvasRef.current) return 0
    const canvas = canvasRef.current
    const ctx = canvas.getContext("2d")
    if (!ctx) return 0

    const width = 800
    const height = 120
    canvas.width = width
    canvas.height = height
    ctx.clearRect(0, 0, width, height)

    const computed = getComputedStyle(inputRef.current)
    const fontSize = parseFloat(computed.getPropertyValue("font-size")) || 13
    ctx.font = `${fontSize * 2}px ${computed.fontFamily}`
    ctx.fillStyle = computed.color || "#888888"
    ctx.fillText(text, 12, 46)

    const imageData = ctx.getImageData(0, 0, width, height)
    const data = imageData.data
    const dots: PixelDot[] = []
    let maxX = 0

    for (let y = 0; y < height; y += 2) {
      const row = 4 * y * width
      for (let x = 0; x < width; x += 2) {
        const idx = row + 4 * x
        if (data[idx + 3] > 32) {
          if (x > maxX) maxX = x
          dots.push({
            x,
            y,
            r: 1.5,
            color: `rgba(${data[idx]}, ${data[idx + 1]}, ${data[idx + 2]}, ${data[idx + 3] / 255})`,
          })
        }
      }
    }

    particlesRef.current = dots
    return maxX
  }, [])

  const vanish = React.useCallback(
    (text: string) => {
      if (reduced || !text) {
        setValue("")
        onChange?.("")
        return
      }
      const maxX = drawText(text)
      if (!particlesRef.current.length) {
        setValue("")
        onChange?.("")
        return
      }
      setAnimating(true)

      const step = (pos: number) => {
        rafRef.current = requestAnimationFrame(() => {
          const next: PixelDot[] = []
          for (const dot of particlesRef.current) {
            if (dot.x < pos) {
              next.push(dot)
            } else {
              dot.r -= 0.08 * Math.random() + 0.03
              if (dot.r <= 0) continue
              dot.x += Math.random() > 0.45 ? 1.2 : -0.8
              dot.y += (Math.random() - 0.5) * 2
              next.push(dot)
            }
          }
          particlesRef.current = next
          const ctx = canvasRef.current?.getContext("2d")
          if (ctx) {
            ctx.clearRect(0, 0, 800, 120)
            for (const dot of next) {
              ctx.fillStyle = dot.color
              ctx.fillRect(dot.x, dot.y, dot.r, dot.r)
            }
          }
          if (next.length > 0) {
            step(pos - 16)
          } else {
            setValue("")
            onChange?.("")
            setAnimating(false)
          }
        })
      }
      step(maxX)
    },
    [drawText, onChange, reduced]
  )

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (animating) return
    const trimmed = value.trim()
    if (!trimmed) return
    const accepted = onSubmit(trimmed)
    if (accepted !== false) {
      vanish(value)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        "relative flex h-9 w-full items-center overflow-hidden rounded-md border border-foreground/35 bg-background transition-[border-color,box-shadow] duration-200 focus-within:border-foreground focus-within:ring-3 focus-within:ring-foreground/15 dark:bg-input/30",
        invalid && "border-destructive focus-within:border-destructive focus-within:ring-destructive/20",
        className
      )}
    >
      <canvas
        ref={canvasRef}
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-1 left-2 origin-top-left scale-50",
          animating ? "opacity-100" : "opacity-0"
        )}
      />
      <input
        ref={inputRef}
        type="text"
        aria-label={ariaLabel}
        aria-invalid={invalid ? true : undefined}
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => {
          if (animating) return
          setValue(event.target.value)
          onChange?.(event.target.value)
        }}
        className={cn(
          "relative z-10 h-full w-full bg-transparent pr-10 pl-3 font-mono text-[13px] text-foreground outline-none",
          animating && "text-transparent",
          inputClassName
        )}
      />

      <button
        type="submit"
        disabled={!value.trim() || animating}
        aria-label={submitLabel}
        className="absolute top-1/2 right-1.5 z-20 flex size-6.5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm bg-primary text-primary-foreground transition-all duration-150 hover:bg-primary/85 disabled:cursor-default disabled:bg-muted disabled:text-muted-foreground"
      >
        <motion.svg
          aria-hidden
          xmlns="http://www.w3.org/2000/svg"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-3.5"
        >
          <motion.path
            d="M5 12l14 0"
            initial={{ strokeDasharray: "50%", strokeDashoffset: "50%" }}
            animate={{ strokeDashoffset: value.trim() ? 0 : "50%" }}
            transition={{ duration: 0.25, ease: "easeOut" }}
          />
          <path d="M13 18l6 -6" />
          <path d="M13 6l6 6" />
        </motion.svg>
      </button>

      <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center pr-10 pl-3">
        <AnimatePresence mode="wait">
          {!value && !animating && (
            <motion.p
              key={`placeholder-${currentPlaceholder}`}
              initial={{ y: 5, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -10, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full truncate text-left font-sans text-sm text-muted-foreground"
            >
              {placeholders[currentPlaceholder] ?? ""}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </form>
  )
}
