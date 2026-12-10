"use client"

import type { VariantProps } from "class-variance-authority"
import { CheckIcon, Loader2Icon } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import * as React from "react"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type ButtonStatus = "idle" | "loading" | "success"

interface StatefulButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick">,
    VariantProps<typeof buttonVariants> {
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void | boolean | Promise<void | boolean>
  /** External status override when the caller owns async state */
  status?: ButtonStatus
  /** Optional icon rendered in the idle state */
  icon?: React.ReactNode
  /** Label shown briefly on success (defaults to children) */
  successLabel?: React.ReactNode
  /** Duration in ms to show success state for uncontrolled async clicks */
  successDuration?: number
}

export function StatefulButton({
  className,
  variant = "default",
  size = "default",
  children,
  onClick,
  status: controlledStatus,
  icon,
  successLabel,
  successDuration = 1600,
  disabled,
  type = "button",
  ...props
}: StatefulButtonProps) {
  const [internal, setInternal] = React.useState<ButtonStatus>("idle")
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const status = controlledStatus ?? internal

  React.useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  async function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    if (!onClick || disabled || status === "loading") return
    if (controlledStatus !== undefined) {
      await onClick(event)
      return
    }
    if (timer.current) clearTimeout(timer.current)
    setInternal("loading")
    try {
      const result = await onClick(event)
      // returning false signals an error handled by caller: return cleanly to idle
      if (result === false) {
        setInternal("idle")
        return
      }
      setInternal("success")
      timer.current = setTimeout(() => setInternal("idle"), successDuration)
    } catch {
      setInternal("idle")
    }
  }

  const iconOnly = size === "icon" || size === "icon-sm" || size === "icon-xs" || size === "icon-lg"

  const {
    onDrag,
    onDragStart,
    onDragEnd,
    onAnimationStart,
    onAnimationEnd,
    ...rest
  } = props
  void onDrag
  void onDragStart
  void onDragEnd
  void onAnimationStart
  void onAnimationEnd

  return (
    <motion.button
      type={type}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
      disabled={disabled || status === "loading"}
      onClick={handleClick}
      className={cn(
        buttonVariants({ variant, size }),
        status === "success" && variant === "outline" && "border-ready/60 text-ready",
        status === "success" && variant === "ghost" && "text-ready",
        className
      )}
      {...rest}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {status === "loading" ? (
          <motion.span
            key="loading"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ duration: 0.14 }}
            className="inline-flex shrink-0 items-center"
          >
            <Loader2Icon aria-hidden className="animate-spin" />
          </motion.span>
        ) : status === "success" ? (
          <motion.span
            key="success"
            initial={{ opacity: 0, scale: 0.5, rotate: -20 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ type: "spring", stiffness: 520, damping: 28 }}
            className="inline-flex shrink-0 items-center text-ready"
          >
            <CheckIcon aria-hidden />
          </motion.span>
        ) : icon ? (
          <motion.span
            key="idle-icon"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: 0.12 }}
            className="inline-flex shrink-0 items-center"
          >
            {icon}
          </motion.span>
        ) : null}
      </AnimatePresence>
      {!iconOnly && (
        <span className="inline-flex items-center gap-1.5">
          {status === "success" && successLabel !== undefined ? successLabel : children}
        </span>
      )}
    </motion.button>
  )
}

export { StatefulButton as Button }
