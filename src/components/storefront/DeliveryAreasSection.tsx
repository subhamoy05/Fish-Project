'use client'

import { MapPin } from 'lucide-react'
import { useAnimationVisibility } from './useAnimationVisibility'

interface DeliveryAreasSectionProps {
  areas?: string[]
  onSelectArea: (area: string) => void
}

const DEFAULT_AREAS = ['Sodepur', 'Agarpara', 'Kamarhati', 'Belgharia']

export function DeliveryAreasSection({
  areas = DEFAULT_AREAS,
  onSelectArea,
}: DeliveryAreasSectionProps) {
  const { ref, isPaused } = useAnimationVisibility<HTMLElement>()
  const list = areas.length > 0 ? areas : DEFAULT_AREAS

  return (
    <section
      ref={ref}
      id="delivery-areas"
      data-paused={isPaused ? 'true' : 'false'}
      className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 lg:px-10"
    >
      <div className="mb-6">
        <h2 className="text-xl font-bold text-[#102A43] sm:text-2xl">
          Fresh Fish Delivery Near You
        </h2>
        <p className="mt-1 text-sm text-[#64748B]">
          Select your area to check next-morning delivery availability.
        </p>
        {DEFAULT_AREAS.every(area => list.includes(area)) && <p lang="bn" className="mt-2 text-sm text-[#475569]">
          সোদপুর, আগরপাড়া, কামারহাটি ও বেলঘরিয়ায় সকালে বাড়িতে তাজা মাছ সরবরাহ।
        </p>}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {list.map((area) => (
          <button
            key={area}
            type="button"
            onClick={() => onSelectArea(area)}
            className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[#DCE7F0] bg-white px-4 py-3 text-sm font-semibold text-[#102A43] transition hover:border-[#0066CC] hover:bg-[#EAF6FF] hover:text-[#003B73]"
          >
            <MapPin size={16} className="text-[#0066CC]" aria-hidden="true" />
            <span>{area}</span>
          </button>
        ))}
      </div>

      {/* Decorative location marquee */}
      <div
        className="mt-6 overflow-hidden rounded-lg border border-[#DCE7F0] bg-[#EAF6FF]/60 py-2"
        aria-hidden="true"
      >
        <div className="animate-ocean-marquee flex w-max items-center whitespace-nowrap">
          {[0, 1].map((copy) => (
            <div key={copy} className="flex items-center">
              {list.map((area) => (
                <span
                  key={`${copy}-${area}`}
                  className="inline-flex items-center gap-1.5 px-5 text-xs font-semibold text-[#003B73]"
                >
                  <MapPin size={13} className="text-[#0066CC]" />
                  <span>{area}</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
