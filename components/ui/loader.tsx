"use client"

import { motion, useReducedMotion } from "motion/react"
import * as React from "react"

import { cn } from "@/lib/utils"

export function LoaderOne({ className }: { className?: string }) {
  const reduced = useReducedMotion()
  const transition = (index: number) => ({
    duration: 0.85,
    repeat: Infinity,
    repeatType: "loop" as const,
    delay: index * 0.16,
    ease: "easeInOut" as const,
  })

  return (
    <div aria-hidden className={cn("inline-flex items-center gap-1.5", className)}>
      {[0, 1, 2].map((index) => (
        <motion.span
          key={index}
          initial={{ y: 0, opacity: 0.45 }}
          animate={reduced ? { opacity: 0.7 } : { y: [0, -4, 0], opacity: [0.45, 1, 0.45] }}
          transition={transition(index)}
          className="size-2 rounded-full bg-centerline"
        />
      ))}
    </div>
  )
}

export function LoaderTwo({ className }: { className?: string }) {
  const reduced = useReducedMotion()
  const transition = (delay: number) => ({
    duration: 1.4,
    repeat: Infinity,
    repeatType: "loop" as const,
    delay,
    ease: "easeInOut" as const,
  })

  return (
    <div aria-hidden className={cn("inline-flex items-center", className)}>
      {[0, 0.25, 0.5].map((delay, index) => (
        <motion.span
          key={index}
          initial={{ x: 0 }}
          animate={reduced ? undefined : { x: [0, 12, 0] }}
          transition={transition(delay)}
          className={cn(
            "size-2.5 rounded-full bg-foreground/30",
            index === 1 && "-translate-x-1 bg-busy/70",
            index === 2 && "-translate-x-2 bg-centerline"
          )}
        />
      ))}
    </div>
  )
}

export function LoaderThree({ className }: { className?: string }) {
  const reduced = useReducedMotion()
  return (
    <motion.svg
      aria-hidden
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-7 text-foreground", className)}
    >
      <motion.path
        initial={{ pathLength: reduced ? 1 : 0, fill: "transparent" }}
        animate={reduced ? { pathLength: 1 } : { pathLength: 1, fill: "var(--centerline)" }}
        transition={{
          duration: 1.6,
          ease: "easeInOut",
          repeat: Infinity,
          repeatType: "reverse",
        }}
        d="M13 3l0 7l6 0l-8 11l0 -7l-6 0l8 -11"
      />
    </motion.svg>
  )
}

export function LoaderFive({ text, className }: { text: string; className?: string }) {
  const reduced = useReducedMotion()
  if (reduced) {
    return <span className={cn("text-sm font-medium text-muted-foreground", className)}>{text}</span>
  }
  return (
    <span className={cn("inline-flex flex-wrap text-sm font-medium text-muted-foreground", className)}>
      {text.split("").map((char, index) => (
        <motion.span
          key={index}
          className="inline-block whitespace-pre"
          initial={{ opacity: 0.45 }}
          animate={{ opacity: [0.45, 1, 0.45] }}
          transition={{
            duration: 0.6,
            repeat: Infinity,
            repeatType: "loop",
            delay: index * 0.03,
            ease: "easeInOut",
            repeatDelay: 1.4,
          }}
        >
          {char}
        </motion.span>
      ))}
    </span>
  )
}
