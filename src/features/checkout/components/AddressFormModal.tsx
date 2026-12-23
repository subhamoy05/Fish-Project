'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import {
  AlertCircle,
  Briefcase,
  Building2,
  CheckCircle2,
  Home,
  Loader2,
  LocateFixed,
  MapPin,
  X,
} from 'lucide-react'
import type { DeliveryLocalityRecord, ServiceAreaRecord } from '@/lib/platform-types'
import type { CustomerAddressRow } from '@/components/account/CustomerAccountDashboard'
import { isPointInGeoJsonPolygon, isValidCoordinates } from '@/lib/map-config'
import { supportedPins } from '@/lib/address-resolution'
import { timedFetch } from '@/lib/timed-fetch'

const CustomerLocationMap = dynamic(() => import('@/components/map/CustomerLocationMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[240px] w-full items-center justify-center bg-slate-100 text-xs text-slate-500">
      <Loader2 className="mr-2 h-4 w-4 animate-spin text-blue-600" />
      Loading map...
    </div>
  ),
})

export type AddressFormModalProps = {
  open: boolean
  onClose: () => void
  zones: ServiceAreaRecord[]
  localities: DeliveryLocalityRecord[]
  editingAddress?: CustomerAddressRow | null
  customerProfile: { fullName: string; mobile: string }
  onSaved: (saved: CustomerAddressRow, isServiceable: boolean) => void
}

const ADDRESS_TYPES = [
  { value: 'Home', label: 'Home', icon: Home },
  { value: 'Work', label: 'Work', icon: Briefcase },
  { value: 'Hotel', label: 'Hotel', icon: Building2 },
  { value: 'Other', label: 'Other', icon: MapPin },
] as const

export default function AddressFormModal({
  open,
  onClose,
  zones,
  localities,
  editingAddress,
  customerProfile,
  onSaved,
}: AddressFormModalProps) {
  const activeZones = useMemo(() => zones.filter(z => z.active && !z.archived), [zones])
  const [areaId, setAreaId] = useState(editingAddress?.service_area_id ?? '')
  const [approvedLocalityId, setApprovedLocalityId] = useState(() => String(
    (editingAddress as Record<string, unknown> | null)?.confirmed_locality_key || ''
  ))
  const defaultZone = activeZones[0]

  const [label, setLabel] = useState<string>(() => editingAddress?.label || 'Home')
  const [houseNo, setHouseNo] = useState(() => editingAddress?.house_no || '')
  const [floor, setFloor] = useState(() => ((editingAddress as Record<string, unknown> | null)?.floor as string) || '')
  const [building, setBuilding] = useState(() => editingAddress?.building || '')
  const [street, setStreet] = useState(() => editingAddress?.street || '')
  const [landmark, setLandmark] = useState(() => editingAddress?.landmark || '')
  const [locality, setLocality] = useState(() => editingAddress?.locality || '')
  const [city, setCity] = useState(() => ((editingAddress as Record<string, unknown> | null)?.city as string) || defaultZone?.city || 'Kolkata')
  const [stateName, setStateName] = useState(() => ((editingAddress as Record<string, unknown> | null)?.state as string) || defaultZone?.state || 'West Bengal')
  const [pin, setPin] = useState(() => editingAddress?.pin || '')
  const [receiverName, setReceiverName] = useState(() => ((editingAddress as Record<string, unknown> | null)?.receiver_name as string) || customerProfile.fullName || '')
  const [receiverPhone, setReceiverPhone] = useState(() => ((editingAddress as Record<string, unknown> | null)?.receiver_phone as string) || customerProfile.mobile.replace(/^\+91/, '') || '')
  const [instructions, setInstructions] = useState(() => editingAddress?.instructions || '')
  const [latitude, setLatitude] = useState<number | null>(() => editingAddress?.latitude ?? null)
  const [longitude, setLongitude] = useState<number | null>(() => editingAddress?.longitude ?? null)

  const [mapOpen, setMapOpen] = useState(false)
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [gpsError, setGpsError] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const gpsRequest = useRef(0)
  const suggested = useRef<{ street?: string; locality?: string }>({})
  const modalRef = useRef<HTMLDivElement>(null)

  // Escape key handler
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  // Coordinates determine serviceability. A PIN can be shared by neighboring areas.
  const matchedZone = useMemo(() => {
    if (isValidCoordinates(latitude, longitude)) {
      const lat = latitude!
      const lng = longitude!
      const matches = activeZones.filter(
        z => z.boundaryGeometry && isPointInGeoJsonPolygon(lat, lng, z.boundaryGeometry)
      )
      return matches.find(z => z.id === areaId) ?? (matches.length === 1 ? matches[0] : undefined)
    }
    return undefined
  }, [activeZones, areaId, latitude, longitude])

  const isServiceable = useMemo(() => {
    if (!matchedZone) return false
    if (!isValidCoordinates(latitude, longitude)) return false
    if (matchedZone.boundaryGeometry) {
      return isPointInGeoJsonPolygon(latitude!, longitude!, matchedZone.boundaryGeometry)
    }
    return false
  }, [matchedZone, latitude, longitude])
  const approvedLocalities = localities.filter(l => l.zoneId === matchedZone?.id && l.active && !l.archived)

  const handleMapSelect = (lat: number, lng: number) => {
    gpsRequest.current++
    const previous = suggested.current
    setStreet(value => value === previous.street ? '' : value)
    setLocality(value => value === previous.locality ? '' : value)
    suggested.current = {}
    setGpsStatus('idle')
    setGpsError('')
    setLatitude(lat)
    setLongitude(lng)
    const matches = activeZones.filter(z => isPointInGeoJsonPolygon(lat, lng, z.boundaryGeometry))
    const zone = matches.find(z => z.id === areaId) ?? (matches.length === 1 ? matches[0] : undefined)
    if (zone) {
      if (zone.id !== areaId) setApprovedLocalityId('')
      setAreaId(zone.id)
      const pins = supportedPins(zone)
      setPin(previous => pins.includes(previous) ? previous : pins.length === 1 ? pins[0] : '')
    }
  }

  const handleUseGps = () => {
    setMapOpen(true)
    if (!navigator.geolocation) {
      setGpsStatus('error')
      setGpsError('Geolocation is not supported by your browser.')
      return
    }
    setGpsStatus('loading')
    setGpsError('')
    const request = ++gpsRequest.current
    navigator.geolocation.getCurrentPosition(
      pos => {
        if (request !== gpsRequest.current) return
        setGpsStatus('idle')
        const lat = Number(pos.coords.latitude.toFixed(6))
        const lng = Number(pos.coords.longitude.toFixed(6))
        handleMapSelect(lat, lng)
      },
      err => {
        if (request !== gpsRequest.current) return
        setGpsStatus('error')
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Location permission denied. Please search or move the pin manually.')
        } else if (err.code === err.TIMEOUT) {
          setGpsError('Location request timed out. Please try again or move the pin.')
        } else {
          setGpsError('Unable to detect your location. Please pin it on the map.')
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError('')

    if (!houseNo.trim() || !street.trim()) {
      setFormError('House/Flat number and Street/Area are required.')
      return
    }
    if (!/^\d{6}$/.test(pin.trim())) {
      setFormError('Enter a valid 6-digit PIN code.')
      return
    }
    if (!isValidCoordinates(latitude, longitude)) {
      setFormError('Please select a valid location pin on the map.')
      return
    }

    setSaving(true)
    try {
      const matchedLoc = approvedLocalities.find(l => l.id === approvedLocalityId) ??
        (approvedLocalities.length === 1 ? approvedLocalities[0] : undefined)
      const payload = {
        id: editingAddress?.id,
        label,
        houseNo: houseNo.trim(),
        floor: floor.trim(),
        building: building.trim(),
        street: street.trim(),
        landmark: landmark.trim(),
        locality: locality.trim() || matchedZone?.name || '',
        city: city.trim(),
        state: stateName.trim(),
        pin: pin.trim(),
        receiverName: receiverName.trim(),
        receiverPhone: receiverPhone.trim(),
        instructions: instructions.trim(),
        serviceAreaId: matchedZone?.id ?? null,
        localityId: matchedLoc?.id ?? null,
        latitude,
        longitude,
        isDefault: editingAddress?.is_default ?? false,
      }

      const res = await timedFetch('/api/customer/addresses', {
        method: editingAddress ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = (await res.json().catch(() => ({}))) as { address?: CustomerAddressRow; error?: string }
      if (!res.ok || !data.address) {
        setFormError(data.error || 'Could not save address. Please check your details.')
        return
      }

      onSaved(data.address, isServiceable)
      onClose()
    } catch {
      setFormError('Network error while saving address. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/55 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="address-modal-title"
      onClick={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={modalRef}
        className="flex h-[94dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:h-[580px] sm:max-h-[90vh] sm:max-w-[820px] sm:rounded-xl"
      >
        {/* Body: Desktop split, Mobile stacked */}
        <div className="flex flex-1 flex-col overflow-hidden sm:grid sm:grid-cols-[1.05fr_1fr]">
          {/* Left: Interactive Map */}
          <div className="relative flex h-[36dvh] shrink-0 flex-col border-b border-slate-200 bg-slate-100 sm:h-full sm:border-b-0 sm:border-r">
            {/* Map Container */}
            <div className="relative h-full w-full flex-1">
              {mapOpen ? <CustomerLocationMap
                selectedLat={latitude}
                selectedLng={longitude}
                onSelectLocation={handleMapSelect}
                onPostalAddress={address => {
                  const previous = suggested.current
                  if (address.road) setStreet(value => !value || value === previous.street ? address.road! : value)
                  if (address.locality) setLocality(value => !value || value === previous.locality ? address.locality! : value)
                  if (address.municipality) setCity(value => value || address.municipality!)
                  if (address.state) setStateName(value => value || address.state!)
                  if (address.landmark) setLandmark(value => value || address.landmark!)
                  suggested.current = { street: address.road, locality: address.locality }
                }}
                boundaries={
                  matchedZone?.boundaryGeometry
                    ? [{ id: matchedZone.id, name: matchedZone.name, polygon: matchedZone.boundaryGeometry, active: matchedZone.active }]
                    : []
                }
                heightClassName="h-full w-full"
              /> : (
                <button type="button" className="btn secondary full" onClick={() => setMapOpen(true)}>
                  Select Location on Map
                </button>
              )}
              <button
                type="button"
                onClick={handleUseGps}
                disabled={gpsStatus === 'loading'}
                className="absolute bottom-6 left-2 z-[400] flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 shadow-md transition hover:bg-blue-50 disabled:opacity-60"
              >
                {gpsStatus === 'loading' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="h-3.5 w-3.5" />
                )}
                Go to current location
              </button>
            </div>

            {/* Selected Address & Serviceability Preview */}
            <div className="border-t border-slate-200 bg-white px-3 py-1">
              {gpsError && (
                <div className="mb-1.5 flex items-start gap-1.5 rounded-md bg-amber-50 p-1.5 text-[11px] text-amber-800">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{gpsError}</span>
                </div>
              )}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-slate-500">Delivering your order to</p>
                  <p className="mt-0.5 truncate text-[12px] font-semibold text-slate-900">
                    {latitude == null ? 'Tap your doorstep or use GPS' : 'Doorstep selected'}
                  </p>
                </div>
                {isServiceable ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" /> {<LocalizedText>{"Serviceable"}</LocalizedText>}
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                    <AlertCircle className="h-3 w-3" /> Outside Zone
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Address Form */}
          <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
            {/* Compact Header */}
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <h2 id="address-modal-title" className="!m-0 !text-[15px] !font-bold !leading-snug text-slate-900">
                {editingAddress ? 'Edit delivery address' : 'Enter complete address'}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close address modal"
                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
              {formError && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-[12px] text-rose-700">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Address Type */}
              <div>
                <span className="mb-1 block text-[11px] font-medium text-slate-500">Save address as *</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {ADDRESS_TYPES.map(t => {
                    const Icon = t.icon
                    const active = label === t.value
                    return (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => setLabel(t.value)}
                        className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[12px] font-medium transition ${
                          active
                            ? 'border-[#0c831f] bg-emerald-50 text-[#0c831f]'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {t.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* House & Floor */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="addr-house" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                    House / Flat No. *
                  </label>
                  <input
                    id="addr-house"
                    required
                    value={houseNo}
                    onChange={e => setHouseNo(e.target.value)}
                    placeholder="e.g. 14B, Flat 3A"
                    className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="addr-floor" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                    Floor (Optional)
                  </label>
                  <input
                    id="addr-floor"
                    value={floor}
                    onChange={e => setFloor(e.target.value)}
                    placeholder="e.g. 2nd Floor"
                    className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              {/* Building */}
              <div>
                <label htmlFor="addr-building" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                  Tower / Block / Building (Optional)
                </label>
                <input
                  id="addr-building"
                  value={building}
                  onChange={e => setBuilding(e.target.value)}
                  placeholder="e.g. Ganga Residency, Block C"
                  className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600/20"
                />
              </div>

              {/* Street & Landmark */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="addr-street" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                    Street / Area *
                  </label>
                  <input
                    id="addr-street"
                    required
                    value={street}
                    onChange={e => setStreet(e.target.value)}
                    placeholder="B.T. Road, Sodepur"
                    className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="addr-landmark" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                    Nearby Landmark
                  </label>
                  <input
                    id="addr-landmark"
                    value={landmark}
                    onChange={e => setLandmark(e.target.value)}
                    placeholder="Near Sodepur Station"
                    className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              <label className="block text-xs">Delivery area
                <select className="block w-full rounded border p-2" value={matchedZone?.id ?? ''}
                  onChange={event => {
                    const zone = activeZones.find(z => z.id === event.target.value)
                    if (!zone) return
                    setAreaId(zone.id)
                  }}>
                  <option value="" disabled>Select area</option>
                  {activeZones.map(zone => <option value={zone.id} key={zone.id}>{zone.name} · {zone.pin}</option>)}
                </select>
              </label>
              <label className="block text-xs">Postal locality
                <input className="block w-full rounded border p-2" value={locality} onChange={e => setLocality(e.target.value)} />
              </label>
              {matchedZone?.coverage === 'localities' && approvedLocalities.length > 1 && <label className="block text-xs">
                Approved delivery locality
                <select className="block w-full rounded border p-2" value={approvedLocalityId} onChange={e => setApprovedLocalityId(e.target.value)}>
                  <option value="">Select locality</option>
                  {approvedLocalities.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </label>}

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="addr-city" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                    City
                  </label>
                  <input
                    id="addr-city"
                    value={city}
                    onChange={e => setCity(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-[13px] text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="addr-state" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                    State
                  </label>
                  <input
                    id="addr-state"
                    value={stateName}
                    onChange={e => setStateName(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-[13px] text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="addr-pin" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                    PIN Code *
                  </label>
                  <input
                    id="addr-pin"
                    required
                    maxLength={6}
                    value={pin}
                    onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="700110"
                    className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-[13px] text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              {/* Receiver Name & Phone */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="addr-receiver-name" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                    Your name *
                  </label>
                  <input
                    id="addr-receiver-name"
                    value={receiverName}
                    onChange={e => setReceiverName(e.target.value)}
                    placeholder="Full name"
                    className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-[13px] text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="addr-receiver-phone" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                    {<LocalizedText>{"Phone number"}</LocalizedText>}
                  </label>
                  <input
                    id="addr-receiver-phone"
                    type="tel"
                    value={receiverPhone}
                    onChange={e => setReceiverPhone(e.target.value)}
                    placeholder="10-digit mobile"
                    className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-[13px] text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              {/* Delivery Instructions */}
              <div>
                <label htmlFor="addr-instructions" className="mb-0.5 block text-[11px] font-medium text-slate-600">
                  Delivery Instructions (Optional)
                </label>
                <input
                  id="addr-instructions"
                  value={instructions}
                  onChange={e => setInstructions(e.target.value)}
                  placeholder="e.g. Ring bell twice, leave at gate"
                  className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600/20"
                />
              </div>
            </div>

            {/* Sticky Save Footer */}
            <div className="sticky bottom-0 border-t border-slate-200 bg-white px-4 py-3">
              <button
                type="submit"
                disabled={saving}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#0c831f] px-4 text-[13px] font-bold text-white shadow-sm transition hover:bg-[#0a6d19] disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? 'Saving Address...' : 'Save Address'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
