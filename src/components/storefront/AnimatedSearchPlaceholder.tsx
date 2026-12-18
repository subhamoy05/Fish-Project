'use client'

import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'

const SEARCH_PHRASES = [
  'Search for Rohu',
  'Search for Hilsa',
  'Search for Katla',
  'Search for Prawns',
  'Search for রুই',
  'Search for fresh fish',
]

interface AnimatedSearchPlaceholderProps {
  active: boolean
}

export function AnimatedSearchPlaceholder({ active }: AnimatedSearchPlaceholderProps) {
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % SEARCH_PHRASES.length)
    }, 3000)
    return () => window.clearInterval(timer)
  }, [active])

  if (!active) return null

  return (
    <div
      className="pointer-events-none absolute inset-y-0 left-10 right-10 flex items-center overflow-hidden"
      aria-hidden="true"
    >
      <AnimatePresence mode="wait">
        <motion.span
          key={SEARCH_PHRASES[index]}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="truncate text-sm text-[#64748B]"
        >
          {SEARCH_PHRASES[index]}
        </motion.span>
      </AnimatePresence>
    </div>
  )
}
