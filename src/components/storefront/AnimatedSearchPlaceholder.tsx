'use client'

import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'

const DEFAULT_PHRASES = [
  'Fresh Fish',
  'Rohu',
  'Hilsa',
  'Katla',
  'Prawns',
  'Seafood',
]

interface AnimatedSearchPlaceholderProps {
  active: boolean
  items?: string[]
}

export function AnimatedSearchPlaceholder({ active, items }: AnimatedSearchPlaceholderProps) {
  const phrases = useMemo(() => {
    const cleaned = (items ?? [])
      .map((item) => item.trim())
      .filter(Boolean)
    const unique = Array.from(new Set(cleaned))
    const source = unique.length > 0 ? unique : DEFAULT_PHRASES
    return source.map((name) => `Search for ${name}...`)
  }, [items])

  const [index, setIndex] = useState(0)
  const safeIndex = phrases.length > 0 ? index % phrases.length : 0

  useEffect(() => {
    if (!active || phrases.length <= 1) return
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % phrases.length)
    }, 2000)
    return () => window.clearInterval(timer)
  }, [active, phrases.length])

  if (!active || phrases.length === 0) return null

  return (
    <div
      className="pointer-events-none absolute inset-y-0 left-0 right-10 flex items-center overflow-hidden"
      aria-hidden="true"
    >
      <AnimatePresence mode="wait">
        <motion.span
          key={phrases[safeIndex]}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="inline-flex min-w-0 items-center truncate text-sm text-[#607183]"
        >
          <span className="truncate">{phrases[safeIndex]}</span>
          <span className="ml-0.5 inline-block h-4 w-[1.5px] shrink-0 animate-pulse bg-[#607183]/70" />
        </motion.span>
      </AnimatePresence>
    </div>
  )
}
