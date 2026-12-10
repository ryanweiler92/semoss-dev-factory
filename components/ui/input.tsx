"use client"

import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"
import * as React from "react"

// Aceternity-style cursor-tracking radial edge glow applied directly to the input border
function Input({ className, type, onMouseMove, onMouseEnter, onMouseLeave, ...props }: React.ComponentProps<"input">) {
  const [hovered, setHovered] = React.useState(false)
  const [pos, setPos] = React.useState({ x: 0, y: 0 })

  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      data-glow={hovered || undefined}
      onMouseEnter={(event) => {
        setHovered(true)
        onMouseEnter?.(event)
      }}
      onMouseLeave={(event) => {
        setHovered(false)
        onMouseLeave?.(event)
      }}
      onMouseMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        setPos({ x: event.clientX - rect.left, y: event.clientY - rect.top })
        onMouseMove?.(event)
      }}
      style={
        hovered
          ? ({
              "--input-mx": `${pos.x}px`,
              "--input-my": `${pos.y}px`,
            } as React.CSSProperties)
          : undefined
      }
      className={cn(
        "aceternity-input h-9 w-full min-w-0 rounded-md border border-foreground/35 bg-background px-3 text-base transition-[border-color,box-shadow] duration-150 outline-none placeholder:text-muted-foreground focus-visible:border-foreground focus-visible:ring-3 focus-visible:ring-foreground/15 disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-foreground/70 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30",
        className
      )}
      {...props}
    />
  )
}

export { Input }
