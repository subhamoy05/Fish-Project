'use client'

import { StoreImage } from '@/components/shared/StoreImage'
import { useState } from 'react'
import { ArrowRight, Pause, Play } from 'lucide-react'
import { useAnimationVisibility } from './useAnimationVisibility'

export interface PromoBannerItem {
  id: string
  title: string
  subtitle: string
  ctaLabel: string
  imageSrc: string
  imageAlt: string
  badgeText?: string
  onAction: () => void
}

interface PromotionalBannerProps {
  items: PromoBannerItem[]
}

export function PromotionalBanner({ items }: PromotionalBannerProps) {
  const { ref, isPaused } = useAnimationVisibility<HTMLElement>()
  const [manualPaused, setManualPaused] = useState(false)

  if (items.length === 0) return null

  return (
    <section
      ref={ref}
      data-paused={manualPaused || isPaused ? 'true' : 'false'}
      aria-label="Promotional collections"
      className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10"
    >
      <div className="mb-4 flex items-center justify-end">
        <button
          type="button"
          onClick={() => setManualPaused((prev) => !prev)}
          aria-label={manualPaused ? 'Play banner animations' : 'Pause banner animations'}
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[#DCE7F0] bg-white px-2.5 py-1 text-xs font-semibold text-[#64748B] transition hover:border-[#0066CC] hover:text-[#102A43]"
        >
          {manualPaused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />}
          <span>{manualPaused ? 'Play' : 'Pause'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {items.map((item) => (
          <div
            key={item.id}
            className="relative flex items-center justify-between gap-3 overflow-hidden rounded-xl border border-[#DCE7F0] bg-[#EAF6FF] p-4 sm:p-5"
          >
            {/* Subtle diagonal light sweep every 6-8s */}
            <div
              className="animate-light-sweep pointer-events-none absolute inset-y-0 w-1/3 bg-white/40"
              aria-hidden="true"
            />

            <div className="relative z-10 flex flex-col items-start">
              {item.badgeText && (
                <span className="mb-2 inline-block rounded-md bg-[#15803D] px-2 py-0.5 text-[11px] font-bold tracking-wide text-white">
                  {item.badgeText}
                </span>
              )}
              <h3 className="text-base font-bold text-[#102A43] sm:text-lg">{item.title}</h3>
              <p className="mt-1 text-xs text-[#64748B] sm:text-sm">{item.subtitle}</p>
              <button
                type="button"
                onClick={item.onAction}
                className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0066CC] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#0052A3]"
              >
                <span>{item.ctaLabel}</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>

            <div className="animate-hero-float relative z-10 h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-[#DCE7F0] bg-white sm:h-28 sm:w-28">
              <StoreImage
                src={item.imageSrc}
                alt={item.imageAlt}
                width={160}
                height={160}
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
