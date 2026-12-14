'use client'

import { useEffect, useState } from 'react'
import { ChevronDown, MapPin } from 'lucide-react'
import type { DeliveryLocalityRecord, ServiceAreaRecord } from '../../lib/platform-types'
import LocationSelectionModal, { type ConfirmedMapLocation } from './LocationSelectionModal'

const STORAGE_KEY = 'tazamaachh_location_v1'

export type HeaderLocationSelectorProps = {
  zones: ServiceAreaRecord[]
  localities: DeliveryLocalityRecord[]
  onLocationChange?: (location: ConfirmedMapLocation | null) => void
}

export default function HeaderLocationSelector({
  zones,
  localities,
  onLocationChange,
}: HeaderLocationSelectorProps) {
  const [modalOpen, setModalOpen] = useState(false)
  const [location, setLocation] = useState<ConfirmedMapLocation | null>(null)
  const [unsupportedPin, setUnsupportedPin] = useState<string | null>(null)

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as ConfirmedMapLocation
        if (parsed?.confirmed && parsed?.pin) {
          setLocation(parsed)
          onLocationChange?.(parsed)
        }
      }
    } catch {
      // Ignore malformed localStorage
    }
  }, [onLocationChange])

  const handleConfirm = (confirmed: ConfirmedMapLocation) => {
    setLocation(confirmed)
    setUnsupportedPin(null)
    setModalOpen(false)
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(confirmed))
    } catch {
      // Ignore storage quota errors
    }
    onLocationChange?.(confirmed)
  }

  const label = unsupportedPin
    ? 'Delivery Unavailable'
    : location?.confirmed
      ? `Delivering to ${location.area} — ${location.pin}`
      : 'Select Delivery Location'

  return (
    <>
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        aria-label="Change delivery location"
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
          unsupportedPin
            ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
            : location?.confirmed
              ? 'border-teal-200 bg-teal-50 text-teal-900 hover:bg-teal-100'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-700" />
        <span className="max-w-[180px] truncate sm:max-w-[240px]">{label}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
      </button>

      <LocationSelectionModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        zones={zones}
        localities={localities}
        initialLocation={location}
        onConfirm={handleConfirm}
        onUnsupported={pin => setUnsupportedPin(pin)}
      />
    </>
  )
}
