'use client'

import { timedFetch } from '@/lib/timed-fetch'
import { LocationLoader, BusyLabel } from '@/components/loading'
import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import {
  AlertCircle,
  CheckCircle2,
  LocateFixed,
  MapPin,
  Navigation,
  X,
} from 'lucide-react'
import type { DeliveryLocalityRecord, ServiceAreaRecord } from '../../lib/platform-types'
import { isPin } from '../../delivery'
import { isPointInGeoJsonPolygon, isValidCoordinates, type GeoJsonPolygon } from '../../lib/map-config'

const CustomerLocationMap = dynamic(() => import('./CustomerLocationMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-44 sm:h-48 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50">
      <LocationLoader />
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
}

type GpsState = {
  status: 'idle' | 'loading' | 'success' | 'error'
  error?: string
  lat?: number
  lng?: number
  accuracy?: number
}

export default function LocationSelectionModal({
  open,
  onClose,
  zones,
  localities,
  initialLocation,
  onConfirm,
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
  const [mapOpen, setMapOpen] = useState(false)
  const gpsRequest = useRef(0)
  const [gps, setGps] = useState<GpsState>({ status: 'idle' })
  const [unsupportedPin, setUnsupportedPin] = useState<string | null>(null)
  const [showAvailableAreas, setShowAvailableAreas] = useState(false)
  const [checking, setChecking] = useState(false)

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

  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element=dialog.current
    if(open) element?.showModal()
    return ()=>element?.close()
  },[open])

  if (!open) return null

  const handleQuickSelectZone = (zone: ServiceAreaRecord) => {
    setUnsupportedPin(null)
    setSelectedZoneId(zone.id)
    setPin(zone.pin)
    const locs = localities.filter(l => l.zoneId === zone.id && l.active && !l.archived)
    setSelectedLocalityId(locs.length === 1 ? locs[0].id : '')

  }

  const selectPoint = (lat: number, lng: number) => {
    setSelectedLat(lat)
    setSelectedLng(lng)
    const matches = activeZones.filter(z => isPointInGeoJsonPolygon(lat, lng, z.boundaryGeometry))
    const zone = matches.find(z => z.id === selectedZoneId) ?? (matches.length === 1 ? matches[0] : undefined)
    if (zone) {
      setSelectedZoneId(zone.id)
      setPin(zone.pin)
      const locs = localities.filter(l => l.zoneId === zone.id && l.active && !l.archived)
      setSelectedLocalityId(locs.length === 1 ? locs[0].id : '')
      setUnsupportedPin(null)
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
        setSelectedLocalityId(locs.length === 1 ? locs[0].id : '')

      } else {
        setSelectedZoneId('')
        setSelectedLocalityId('')
        setUnsupportedPin(cleaned)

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

    if (!window.isSecureContext) {
      setGps({
        status: 'error',
        error: 'GPS location requires a secure HTTPS connection. Please place the pin manually on the map.',
      })
      return
    }

    setGps({ status: 'loading' })

    const request = ++gpsRequest.current
    navigator.geolocation.getCurrentPosition(
      position => {
        if (request !== gpsRequest.current) return
        setMapOpen(true)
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
        selectPoint(lat, lng)
      },
      err => {
        if (request !== gpsRequest.current) return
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

  const handleConfirm = async () => {
    if (!matchedZone) {
      if (isPin(pin)) {
        setUnsupportedPin(pin)
      }
      return
    }

    const locality = zoneLocalities.find(l => l.id === selectedLocalityId)
    if (matchedZone.coverage === 'localities' && !locality) {
      return
    }

    if (!isValidCoordinates(selectedLat, selectedLng)) return
    setChecking(true)
    try {
      const response = await timedFetch('/api/delivery/validate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zoneId: matchedZone.id, pin, localityId: selectedLocalityId, latitude: selectedLat, longitude: selectedLng }),
      })
      const result = await response.json()
      if (response.ok && result.eligible === false) {
        setUnsupportedPin(pin)
        return
      }
      if (!response.ok || !result.eligible) throw new Error(result.reason || 'Unable to confirm location.')
    } catch (error) {
      setGps({status: 'error', error: error instanceof Error ? error.message : 'Unable to confirm location.'})
      return
    } finally {
      setChecking(false)
    }
    onConfirm({
      zoneId: matchedZone.id,
      localityId: locality?.id,
      pin: matchedZone.pin,
      area: locality?.name ?? matchedZone.name,
      latitude: selectedLat,
      longitude: selectedLng,
      gpsAccuracy: gps.accuracy ?? null,
      confirmed: true,
      validatedAt: new Date().toISOString(),
    })
  }

  return (
    <dialog ref={dialog} onCancel={onClose}
      className="delivery-map-dialog m-0 h-dvh max-h-none w-screen max-w-none border-0 fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-modal-title"
    >
      <div className="relative flex max-h-[90dvh] w-full max-w-[470px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xl shadow-slate-950/20">
        {/* Header */}
        <div className="shrink-0 flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-teal-700">
              <MapPin className="h-4 w-4 shrink-0" />
              <h2 id="location-modal-title" className="text-[15px] font-bold tracking-tight text-slate-900">
                Select Delivery Location
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Pin your doorstep to confirm fresh fish delivery coverage.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location selector"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3.5 sm:px-5 space-y-3">
          {unsupportedPin ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-center space-y-2.5">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <MapPin className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                We’re not delivering to your location yet. RojFresh is expanding soon!
              </h3>
              <p className="text-xs text-slate-600">
                Try another address or check the available delivery areas.
              </p>

              {showAvailableAreas && (
                <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                  {activeZones.map(z => (
                    <button
                      key={z.id}
                      type="button"
                      onClick={() => handleQuickSelectZone(z)}
                      className="rounded-full border border-teal-200 bg-white px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-50"
                    >
                      {z.name} — {z.pin}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1.5">
                <button
                  type="button"
                  onClick={() => handlePinChange('')}
                  className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Change Location
                </button>
                <button
                  type="button"
                  onClick={() => setShowAvailableAreas(prev => !prev)}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  View Available Areas
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Continue Browsing
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Use Current Location */}
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={gps.status === 'loading'}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-teal-200 bg-teal-50/80 px-3.5 py-2.5 text-xs font-semibold text-teal-800 transition hover:bg-teal-100/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-60"
              >
                {gps.status === 'loading' ? (
                  <LocationLoader />
                ) : (
                  <LocateFixed className="h-4 w-4 text-teal-700" />
                )}
                <span>Use My Current Location</span>
              </button>

              {/* GPS status feedback */}
              {gps.status === 'error' && gps.error && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{gps.error}</span>
                </div>
              )}

              {gps.status === 'success' && (
                <div className="flex items-start gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-800">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>
                    GPS detected{gps.accuracy ? ` (±${gps.accuracy}m)` : ''}.{' '}
                    {gps.error || 'Drag the pin to your exact doorstep.'}
                  </span>
                </div>
              )}

              {/* Compact Interactive Map */}
              {mapOpen ? <CustomerLocationMap
                heightClassName="h-44 sm:h-48"
                selectedLat={selectedLat}
                selectedLng={selectedLng}
                gpsLat={gps.lat ?? null}
                gpsLng={gps.lng ?? null}
                gpsAccuracy={gps.accuracy ?? null}
                boundaries={boundaries}
                onSelectLocation={(lat, lng) => {
                  gpsRequest.current++
                  if (gps.status === 'loading') setGps({ status: 'idle' })
                  selectPoint(lat, lng)
                }}
                onRecenterGps={gps.lat !== undefined && gps.lng !== undefined ? () => {
                  selectPoint(gps.lat!, gps.lng!)
                } : undefined}
              /> : (
                <button type="button" className="btn secondary full" onClick={() => setMapOpen(true)}>
                  Select Location on Map
                </button>
              )}

              {/* Quick-select delivery areas */}
              <div>
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Delivery Areas
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {activeZones.map(zone => {
                    const selected = matchedZone?.id === zone.id
                    return (
                      <button
                        key={zone.id}
                        type="button"
                        onClick={() => handleQuickSelectZone(zone)}
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                          selected
                            ? 'bg-teal-700 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-700 hover:bg-teal-50 hover:text-teal-800'
                        }`}
                      >
                        {zone.name}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Selected delivery area summary */}
              {matchedZone && (
                <div className="flex items-start gap-2.5 rounded-xl border border-teal-100 bg-teal-50/60 px-3 py-2.5">
                  <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white">
                    <MapPin className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900">
                      {matchedZone.name}
                      <span className="ml-1.5 font-medium text-teal-700">{matchedZone.pin}</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      Delivery ₹{matchedZone.deliveryFeePaise / 100}
                      {matchedZone.freeDeliveryAbovePaise != null && ` · Free above ₹${matchedZone.freeDeliveryAbovePaise / 100}`}
                      {matchedZone.minimumOrderPaise > 0 && ` · Min order ₹${matchedZone.minimumOrderPaise / 100}`}
                    </p>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!unsupportedPin && (
          <div className="delivery-map-footer shrink-0 flex items-center justify-between gap-2.5 border-t border-slate-100 bg-slate-50/80 px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Continue Browsing
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={checking || !isValidCoordinates(selectedLat, selectedLng) || !matchedZone || (matchedZone.coverage === 'localities' && !selectedLocalityId)}
              className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-semibold text-white shadow-sm shadow-teal-900/15 transition hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Navigation className="h-3.5 w-3.5" />
              <span><BusyLabel busy={checking}>Confirm Location</BusyLabel></span>
            </button>
          </div>
        )}
      </div>
    </dialog>
  )
}
