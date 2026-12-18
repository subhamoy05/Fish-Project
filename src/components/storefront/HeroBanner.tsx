'use client'

import { motion } from 'framer-motion'
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react'
import { useAnimationVisibility } from './useAnimationVisibility'

interface HeroBannerProps {
  deliveryLabel: string
  acceptingOrders?: boolean
  onShopClick: () => void
  heroImageSrc?: string
}

export function HeroBanner({
  deliveryLabel,
  acceptingOrders = true,
  onShopClick,
  heroImageSrc = '/hero-fish.png',
}: HeroBannerProps) {
  const { ref, isPaused } = useAnimationVisibility<HTMLElement>()

  return (
    <section
      ref={ref}
      data-paused={isPaused ? 'true' : 'false'}
      aria-label="TazaMachh Fresh Fish Delivery"
      className="relative overflow-hidden border-b border-[#DCE7F0] bg-[#EAF6FF]"
    >
      {/* Subtle moving ice-blue background highlight */}
      <div
        className="animate-ice-drift pointer-events-none absolute -top-24 right-0 h-72 w-72 rounded-full bg-[#00A8E8]/10 blur-3xl"
        aria-hidden="true"
      />

      <div className="mx-auto grid max-w-[1440px] grid-cols-1 items-center gap-6 px-4 py-7 sm:px-6 md:min-h-[300px] md:grid-cols-12 md:py-8 lg:min-h-[330px] lg:px-10">
        {/* Left composition */}
        <div className="md:col-span-7 lg:col-span-6">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="inline-flex items-center gap-2 rounded-full border border-[#DCE7F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#003B73] shadow-xs"
          >
            {acceptingOrders && (
              <span
                className="animate-availability-pulse inline-block h-2 w-2 rounded-full bg-[#15803D]"
                aria-hidden="true"
              />
            )}
            <Sparkles size={13} className="text-[#0066CC]" aria-hidden="true" />
            <span>{deliveryLabel}</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="mt-3 text-3xl font-extrabold tracking-tight text-[#102A43] sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]"
          >
            Order Today.{' '}
            <span className="text-[#0066CC]">Fresh Tomorrow.</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#64748B] sm:text-base"
          >
            Your favourite fresh fish, delivered straight to your doorstep during the next
            available morning delivery.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="mt-5 flex flex-wrap items-center gap-4"
          >
            <button
              type="button"
              onClick={onShopClick}
              className="relative inline-flex min-h-[44px] items-center gap-2 overflow-hidden rounded-[10px] bg-[#0066CC] px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#0052A3] active:scale-[0.98]"
            >
              <span
                className="animate-light-sweep pointer-events-none absolute inset-y-0 w-1/3 bg-white/30"
                aria-hidden="true"
              />
              <span>Shop Fresh Fish</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>

            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
              <CheckCircle2 size={15} aria-hidden="true" />
              Hygienically Cleaned &amp; Custom Cut
            </span>
          </motion.div>
        </div>

        {/* Right composition */}
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
          className="relative flex items-center justify-center md:col-span-5 lg:col-span-6"
        >
          <div className="animate-hero-float relative w-full max-w-[440px] overflow-hidden rounded-2xl border border-[#DCE7F0] bg-white p-2 shadow-sm">
            <img
              src={heroImageSrc}
              alt="Freshly sourced Indian fish arranged on crushed ice"
              width={640}
              height={400}
              className="h-48 w-full rounded-xl object-cover sm:h-56 md:h-60"
            />
            {/* Slowly rotating verified freshness seal */}
            <div
              className="animate-seal-spin pointer-events-none absolute right-4 bottom-4 flex h-14 w-14 items-center justify-center rounded-full border border-[#0066CC]/30 bg-white/95 text-[9px] font-extrabold uppercase tracking-wider text-[#003B73] shadow-sm"
              aria-hidden="true"
            >
              <span className="text-center leading-tight">100%<br />Fresh</span>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}
