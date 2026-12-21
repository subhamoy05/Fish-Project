'use client'

import { StoreImage } from '@/components/shared/StoreImage'
import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { useAnimationVisibility } from './useAnimationVisibility'

export interface CollectionSlide {
  id: string
  title: string
  subtitle: string
  imageSrc: string
  imageAlt: string
  onSelect: () => void
}

interface PremiumCollectionCarouselProps {
  collections: CollectionSlide[]
}

export function PremiumCollectionCarousel({ collections }: PremiumCollectionCarouselProps) {
  const { ref, isPaused } = useAnimationVisibility<HTMLElement>()
  const [manualPaused, setManualPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const trackRef = useRef<HTMLDivElement | null>(null)

  if (collections.length === 0) return null

  const paused = manualPaused || isPaused || hovered

  const scrollByCard = (direction: -1 | 1) => {
    if (!trackRef.current) return
    trackRef.current.scrollBy({ left: direction * 320, behavior: 'smooth' })
  }

  return (
    <section
      ref={ref}
      data-paused={paused ? 'true' : 'false'}
      aria-label="Premium fish collections"
      className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      onTouchStart={() => setHovered(true)}
    >
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#102A43] sm:text-2xl">
            Curated Fish Collections
          </h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Explore seasonal favourites and family packs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scrollByCard(-1)}
            aria-label="Previous collection"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE7F0] bg-white text-[#102A43] transition hover:border-[#0066CC]"
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollByCard(1)}
            aria-label="Next collection"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE7F0] bg-white text-[#102A43] transition hover:border-[#0066CC]"
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setManualPaused((prev) => !prev)}
            aria-label={manualPaused ? 'Play collection carousel' : 'Pause collection carousel'}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE7F0] bg-white px-3 text-xs font-semibold text-[#102A43] transition hover:border-[#0066CC]"
          >
            {manualPaused ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
            <span>{manualPaused ? 'Play' : 'Pause'}</span>
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        className="flex gap-4 overflow-x-auto pb-2 scroll-smooth"
        style={{ scrollbarWidth: 'thin' }}
      >
        {collections.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onSelect}
            className="group relative w-72 shrink-0 overflow-hidden rounded-xl border border-[#DCE7F0] bg-white text-left transition hover:border-[#0066CC]"
          >
            <div className="h-44 w-full overflow-hidden bg-[#F5F8FC]">
              <StoreImage
                src={item.imageSrc}
                alt={item.imageAlt}
                width={320}
                height={200}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            </div>
            <div className="p-4">
              <h3 className="text-base font-bold text-[#102A43]">{item.title}</h3>
              <p className="mt-1 text-xs text-[#64748B]">{item.subtitle}</p>
            </div>
          </button>
        ))}
      </div>
    </section>
  )
}
