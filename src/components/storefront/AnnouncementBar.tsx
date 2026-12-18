'use client'

import { useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { useAnimationVisibility } from './useAnimationVisibility'

interface AnnouncementBarProps {
  messages?: string[]
}

const DEFAULT_MESSAGES = [
  'Freshly Sourced Fish',
  'Morning Delivery',
  'Hygienic Packaging',
  'Choose Your Preferred Cut',
  'Transparent Pricing',
]

export function AnnouncementBar({ messages = DEFAULT_MESSAGES }: AnnouncementBarProps) {
  const { ref, isPaused } = useAnimationVisibility<HTMLDivElement>()
  const [paused, setPaused] = useState(false)
  const items = messages.length > 0 ? messages : DEFAULT_MESSAGES

  return (
    <div
      ref={ref}
      className="relative flex h-9 items-center justify-between bg-[#003B73] px-3 text-xs font-medium text-white sm:px-6"
      data-paused={paused || isPaused ? 'true' : 'false'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div
        className="flex-1 overflow-hidden"
        aria-label={items.join('. ')}
      >
        <div className="animate-ocean-marquee flex w-max items-center whitespace-nowrap">
          {[0, 1].map((copy) => (
            <div
              key={copy}
              className="flex items-center"
              aria-hidden={copy === 1}
            >
              {items.map((msg, idx) => (
                <span key={`${copy}-${idx}`} className="inline-flex items-center">
                  <span className="px-3 tracking-wide">{msg}</span>
                  <span
                    className="inline-block h-1.5 w-1.5 rounded-full bg-[#00A8E8]"
                    aria-hidden="true"
                  />
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setPaused((prev) => !prev)}
        aria-label={paused ? 'Play announcement bar' : 'Pause announcement bar'}
        className="ml-2 inline-flex h-7 min-w-[28px] shrink-0 items-center justify-center rounded border border-white/20 bg-white/10 px-2 text-[11px] font-semibold text-white transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white"
      >
        {paused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />}
      </button>
    </div>
  )
}
