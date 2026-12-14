'use client'

import { useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import {
  AlertCircle,
  CheckCircle2,
  LocateFixed,
  MapPin,
  Navigation,
  X,
  Loader2,
} from 'lucide-react'
import type { DeliveryLocalityRecord, ServiceAreaRecord } from '../../lib/platform-types'
import { isPin } from '../../delivery'
import { isValidCoordinates, type GeoJsonPolygon } from '../../lib/map-config'

const CustomerLocationMap = dynamic(() => import('./CustomerLocationMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-64 sm:h-72 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-100 animate-pulse">
      <span className="text-xs font-medium text-slate-500">Loading interactive map...</span>
    </div>
  ),
})

export type ConfirmedMapLocation = {
  zoneId: string
  localityId?: string
  pin: string
  area: string
  latitude: number | null
  longitude: number | null
  gpsAccuracy?: number | null
  confirmed: boolean
  validatedAt: string
}

export type LocationSelectionModalProps = {
  open: boolean
  onClose: () => void
  zones: ServiceAreaRecord[]
  localities: DeliveryLocalityRecord[]
  initialLocation?: ConfirmedMapLocation | null
  onConfirm: (location: ConfirmedMapLocation) => void
  onUnsupported?: (pin: string) => void
}

type GpsState = {
  status: 'idle' | 'loading' | 'success' | 'error'
  error?: string
  lat?: number
  lng?: number
  accuracy?: number
}

const ZONE_CENTERS: Record<string, [number, number]> = {
  '700110': [22.6985, 88.3895], // Sodepur
  '700109': [22.6815, 88.3812], // Agarpara
  '700058': [22.6712, 88.3745], // Kamarhati
  '700056': [22.6585, 88.3765], // Belgharia
}

export default function LocationSelectionModal({
  open,
  onClose,
  zones,
  localities,
  initialLocation,
  onConfirm,
  onUnsupported,
}: LocationSelectionModalProps) {
  const activeZones = useMemo(
    () => zones.filter(z => z.active && !z.archived),
    [zones]
  )

  const [pin, setPin] = useState(initialLocation?.pin || '')
  const [selectedZoneId, setSelectedZoneId] = useState(initialLocation?.zoneId || '')
  const [selectedLocalityId, setSelectedLocalityId] = useState(initialLocation?.localityId || '')
  const [selectedLat, setSelectedLat] = useState<number | null>(initialLocation?.latitude ?? null)
  const [selectedLng, setSelectedLng] = useState<number | null>(initialLocation?.longitude ?? null)
  const [gps, setGps] = useState<GpsState>({ status: 'idle' })
  const [unsupportedPin, setUnsupportedPin] = useState<string | null>(null)
  const [showAvailableAreas, setShowAvailableAreas] = useState(false)

  useEffect(() => {
    if (open && initialLocation) {
      setPin(initialLocation.pin || '')
      setSelectedZoneId(initialLocation.zoneId || '')
      setSelectedLocalityId(initialLocation.localityId || '')
      setSelectedLat(initialLocation.latitude ?? null)
      setSelectedLng(initialLocation.longitude ?? null)
      setUnsupportedPin(null)
    }
  }, [open, initialLocation])

  const matchedZone = useMemo(() => {
    if (selectedZoneId) {
      return activeZones.find(z => z.id === selectedZoneId)
    }
    if (isPin(pin)) {
      return activeZones.find(z => z.pin === pin.trim())
    }
    return undefined
  }, [activeZones, selectedZoneId, pin])

  const zoneLocalities = useMemo(() => {
    if (!matchedZone) return []
    return localities.filter(l => l.zoneId === matchedZone.id && l.active && !l.archived)
  }, [localities, matchedZone])

  const boundaries = useMemo(() => {
    return activeZones
      .filter(z => (z as ServiceAreaRecord & { boundaryGeometry?: GeoJsonPolygon }).boundaryGeometry)
      .map(z => ({
        id: z.id,
        name: z.name,
        polygon: (z as ServiceAreaRecord & { boundaryGeometry?: GeoJsonPolygon }).boundaryGeometry!,
        active: z.active,
      }))
  }, [activeZones])

  if (!open) return null

  const handleQuickSelectZone = (zone: ServiceAreaRecord) => {
    setUnsupportedPin(null)
    setSelectedZoneId(zone.id)
    setPin(zone.pin)
    const locs = localities.filter(l => l.zoneId === zone.id && l.active && !l.archived)
    setSelectedLocalityId(locs[0]?.id || '')
    const center = ZONE_CENTERS[zone.pin]
    if (center && selectedLat === null && selectedLng === null) {
      setSelectedLat(center[0])
      setSelectedLng(center[1])
    }
  }

  const handlePinChange = (value: string) => {
    const cleaned = value.replace(/\D/g, '').slice(0, 6)
    setPin(cleaned)
    setUnsupportedPin(null)

    if (cleaned.length === 6) {
      const found = activeZones.find(z => z.pin === cleaned)
      if (found) {
        setSelectedZoneId(found.id)
        const locs = localities.filter(l => l.zoneId === found.id && l.active && !l.archived)
        setSelectedLocalityId(locs[0]?.id || '')
        const center = ZONE_CENTERS[found.pin]
        if (center) {
          setSelectedLat(center[0])
          setSelectedLng(center[1])
        }
      } else {
        setSelectedZoneId('')
        setSelectedLocalityId('')
        setUnsupportedPin(cleaned)
        onUnsupported?.(cleaned)
      }
    } else {
      setSelectedZoneId('')
      setSelectedLocalityId('')
    }
  }

  const handleUseCurrentLocation = () => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setGps({
        status: 'error',
        error: 'Geolocation is not supported by your browser. Please select your pin on the map.',
      })
      return
    }

    if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost') {
      setGps({
        status: 'error',
        error: 'GPS location requires a secure HTTPS connection. Please place the pin manually on the map.',
      })
      return
    }

    setGps({ status: 'loading' })

    navigator.geolocation.getCurrentPosition(
      position => {
        const lat = Number(position.coords.latitude.toFixed(6))
        const lng = Number(position.coords.longitude.toFixed(6))
        const accuracy = Math.round(position.coords.accuracy || 0)

        setGps({
          status: 'success',
          lat,
          lng,
          accuracy,
          error:
            accuracy > 500
              ? `Low GPS accuracy (~${accuracy}m). Please drag the pin to your exact doorstep.`
              : undefined,
        })
        setSelectedLat(lat)
        setSelectedLng(lng)
      },
      err => {
        let message = 'Unable to retrieve your GPS location. Please place the pin manually.'
        if (err.code === err.PERMISSION_DENIED) {
          message =
            'Location permission was denied. Enable location access in your browser settings or place the pin manually on the map.'
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          message = 'GPS signal is unavailable. Please select your location manually on the map.'
        } else if (err.code === err.TIMEOUT) {
          message = 'Location request timed out. Please try again or place the pin manually.'
        }
        setGps({ status: 'error', error: message })
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    )
  }

  const handleConfirm = () => {
    if (!matchedZone) {
      if (isPin(pin)) {
        setUnsupportedPin(pin)
        onUnsupported?.(pin)
      }
      return
    }

    const locality = zoneLocalities.find(l => l.id === selectedLocalityId)
    if (matchedZone.coverage === 'localities' && !locality) {
      return
    }

    const finalLat = isValidCoordinates(selectedLat, selectedLng)
      ? selectedLat
      : ZONE_CENTERS[matchedZone.pin]?.[0] ?? null
    const finalLng = isValidCoordinates(selectedLat, selectedLng)
      ? selectedLng
      : ZONE_CENTERS[matchedZone.pin]?.[1] ?? null

    onConfirm({
      zoneId: matchedZone.id,
      localityId: locality?.id,
      pin: matchedZone.pin,
      area: locality?.name ?? matchedZone.name,
      latitude: finalLat,
      longitude: finalLng,
      gpsAccuracy: gps.accuracy ?? null,
      confirmed: true,
      validatedAt: new Date().toISOString(),
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-modal-title"
    >
      <div className="relative flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="location-modal-title" className="text-lg font-bold text-slate-900">
              Where should we deliver your fresh fish?
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Select your exact delivery location for fresh fish delivery tomorrow morning.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location selector"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {unsupportedPin ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <MapPin className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900">
                We&apos;re not in your area yet!
              </h3>
              <p className="text-sm text-slate-600">
                We currently deliver fresh fish to selected locations in Sodepur, Agarpara,
                Kamarhati, and Belgharia.
              </p>

              {showAvailableAreas && (
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  {activeZones.map(z => (
                    <button
                      key={z.id}
                      type="button"
                      onClick={() => handleQuickSelectZone(z)}
                      className="rounded-full border border-teal-200 bg-white px-3 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-50"
                    >
                      {z.name} — {z.pin}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setUnsupportedPin(null)
                    setPin('')
                  }}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
                >
                  Change Location
                </button>
                <button
                  type="button"
                  onClick={() => setShowAvailableAreas(prev => !prev)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  View Available Areas
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
                >
                  Continue Browsing
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Quick-select delivery areas */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Quick-Select Delivery Areas
                  </span>
                  <button
                    type="button"
                    onClick={handleUseCurrentLocation}
                    disabled={gps.status === 'loading'}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 ring-1 ring-teal-200 hover:bg-teal-100 disabled:opacity-60"
                  >
                    {gps.status === 'loading' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <LocateFixed className="h-3.5 w-3.5" />
                    )}
                    <span>Use My Current Location</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeZones.map(zone => {
                    const selected = matchedZone?.id === zone.id
                    return (
                      <button
                        key={zone.id}
                        type="button"
                        onClick={() => handleQuickSelectZone(zone)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                          selected
                            ? 'bg-teal-700 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {zone.name} ({zone.pin})
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* GPS status feedback */}
              {gps.status === 'error' && gps.error && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{gps.error}</span>
                </div>
              )}

              {gps.status === 'success' && (
                <div className="flex items-start gap-2 rounded-lg border border-teal-200 bg-teal-50 p-3 text-xs text-teal-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    GPS detected{gps.accuracy ? ` (±${gps.accuracy}m)` : ''}.{' '}
                    {gps.error || 'Drag the pin to your exact doorstep and select your PIN code.'}
                  </span>
                </div>
              )}

              {/* Interactive Map */}
              <CustomerLocationMap
                selectedLat={selectedLat}
                selectedLng={selectedLng}
                gpsLat={gps.lat ?? null}
                gpsLng={gps.lng ?? null}
                gpsAccuracy={gps.accuracy ?? null}
                boundaries={boundaries}
                onSelectLocation={(lat, lng) => {
                  setSelectedLat(lat)
                  setSelectedLng(lng)
                }}
                onRecenterGps={handleUseCurrentLocation}
              />

              {/* Manual PIN & Locality selectors */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="modal-pin-input" className="block text-xs font-semibold text-slate-700 mb-1">
                    PIN Code
                  </label>
                  <input
                    id="modal-pin-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pin}
                    onChange={e => handlePinChange(e.target.value)}
                    placeholder="e.g. 700109"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label htmlFor="modal-zone-select" className="block text-xs font-semibold text-slate-700 mb-1">
                    Delivery Area
                  </label>
                  <select
                    id="modal-zone-select"
                    value={matchedZone?.id || ''}
                    onChange={e => {
                      const z = activeZones.find(item => item.id === e.target.value)
                      if (z) handleQuickSelectZone(z)
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                  >
                    <option value="">Select area</option>
                    {activeZones.map(z => (
                      <option key={z.id} value={z.id}>
                        {z.name} ({z.pin})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="modal-locality-select" className="block text-xs font-semibold text-slate-700 mb-1">
                    Locality
                  </label>
                  <select
                    id="modal-locality-select"
                    value={selectedLocalityId}
                    onChange={e => setSelectedLocalityId(e.target.value)}
                    disabled={!matchedZone}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600 disabled:bg-slate-100"
                  >
                    <option value="">Select locality</option>
                    {zoneLocalities.map(loc => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        {!unsupportedPin && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200/70"
            >
              Continue Browsing
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!matchedZone || (matchedZone.coverage === 'localities' && !selectedLocalityId)}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Navigation className="h-4 w-4" />
              <span>Confirm Location</span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
