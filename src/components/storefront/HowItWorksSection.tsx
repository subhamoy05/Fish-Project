'use client'

import { useState } from 'react'
import { Pause, Play, Truck } from 'lucide-react'
import { useAnimationVisibility } from './useAnimationVisibility'

const STEPS = [
  {
    number: '01',
    title: 'Choose Your Fish',
    description: 'Select your favourite fish, weight, and available cut.',
  },
  {
    number: '02',
    title: 'Place Your Order',
    description: 'Confirm your delivery address and order.',
  },
  {
    number: '03',
    title: 'Fresh Morning Delivery',
    description: 'Receive your fish during the confirmed delivery schedule.',
  },
]

export function HowItWorksSection() {
  const { ref, isPaused } = useAnimationVisibility<HTMLElement>()
  const [paused, setPaused] = useState(false)

  return (
    <section
      ref={ref}
      id="how-it-works"
      className="border-y border-[#DCE7F0] bg-[#F5F8FC] py-12"
      data-paused={paused || isPaused ? 'true' : 'false'}
    >
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#102A43] sm:text-2xl">
              How TazaMachh Works
            </h2>
            <p className="mt-1 text-sm text-[#64748B]">
              Three simple steps from selection to your kitchen.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPaused((prev) => !prev)}
            aria-label={paused ? 'Play delivery illustration' : 'Pause delivery illustration'}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DCE7F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#102A43] transition hover:border-[#0066CC]"
          >
            {paused ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
            <span>{paused ? 'Play' : 'Pause'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {STEPS.map((step) => (
            <div
              key={step.number}
              className="rounded-xl border border-[#DCE7F0] bg-white p-5"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#EAF6FF] text-xs font-extrabold text-[#0066CC]">
                {step.number}
              </span>
              <h3 className="mt-3 text-base font-bold text-[#102A43]">{step.title}</h3>
              <p className="mt-1.5 text-sm text-[#64748B]">{step.description}</p>
            </div>
          ))}
        </div>

        {/* Decorative SVG/CSS delivery vehicle moving along a dashed route */}
        <div
          className="relative mt-6 overflow-hidden rounded-xl border border-[#DCE7F0] bg-white px-4 py-4"
          aria-hidden="true"
        >
          <div className="relative h-10 w-full">
            <svg
              className="absolute inset-x-0 top-1/2 h-2 w-full -translate-y-1/2"
              preserveAspectRatio="none"
            >
              <line
                x1="0"
                y1="4"
                x2="100%"
                y2="4"
                stroke="#00A8E8"
                strokeWidth="2"
                strokeDasharray="8 8"
                className="animate-route-dash"
              />
            </svg>
            <div className="animate-truck-drive absolute top-1/2 left-0 -translate-y-1/2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#0066CC]/30 bg-[#EAF6FF] px-3 py-1 text-xs font-bold text-[#003B73] shadow-xs">
                <Truck size={15} className="text-[#0066CC]" />
                <span>TazaMachh Morning Delivery</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
