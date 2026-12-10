"use client"

import { AnimatePresence, motion } from "motion/react"
import * as React from "react"
import { createPortal } from "react-dom"

import { cn } from "@/lib/utils"

const emptySubscribe = () => () => {}

/** Floating pointer-aware tooltip card rendered in a portal so overflow containers never clip it. */
export function Tooltip({
  content,
  children,
  containerClassName,
  contentClassName,
}: {
  content: React.ReactNode
  children: React.ReactNode
  containerClassName?: string
  contentClassName?: string
}) {
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )
  const [visible, setVisible] = React.useState(false)
  const [coords, setCoords] = React.useState({ x: 0, y: 0 })

  function place(clientX: number, clientY: number) {
    const width = 248
    const height = 112
    const margin = 14
    const x =
      clientX + margin + width > window.innerWidth
        ? Math.max(margin, clientX - width - margin)
        : Math.max(margin, clientX + margin)
    const y =
      clientY + margin + height > window.innerHeight
        ? Math.max(margin, clientY - height - margin)
        : Math.max(margin, clientY + margin)
    setCoords({ x, y })
  }

  return (
    <div
      className={cn("relative", containerClassName)}
      onMouseEnter={(event) => {
        place(event.clientX, event.clientY)
        setVisible(true)
      }}
      onMouseMove={(event) => {
        if (visible) place(event.clientX, event.clientY)
      }}
      onMouseLeave={() => setVisible(false)}
      onFocus={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        place(rect.left + rect.width * 0.5, rect.bottom)
        setVisible(true)
      }}
      onBlur={() => setVisible(false)}
    >
      {children}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {visible && (
              <motion.div
                role="tooltip"
                initial={{ opacity: 0, scale: 0.96, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 2 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                style={{ left: coords.x, top: coords.y }}
                className={cn(
                  "pointer-events-none fixed z-50 w-60 rounded-lg border bg-popover/95 p-3 text-xs text-popover-foreground shadow-lg backdrop-blur-sm",
                  contentClassName
                )}
              >
                {content}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  )
}
