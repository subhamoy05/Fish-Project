'use client'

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
  Search,
  X,
} from 'lucide-react'
import type { DeliveryLocalityRecord, ServiceAreaRecord } from '@/lib/platform-types'
import type { CustomerAddressRow } from '@/components/account/CustomerAccountDashboard'
import { isPointInGeoJsonPolygon, isValidCoordinates } from '@/lib/map-config'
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

type GeocodeResult = {
  label: string
  street: string
  area: string
  city: string
  state: string
  pin: string
  latitude: number | null
  longitude: number | null
}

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
  const defaultZone = activeZones[0]

  const [label, setLabel] = useState<string>('Home')
  const [houseNo, setHouseNo] = useState('')
  const [floor, setFloor] = useState('')
  const [building, setBuilding] = useState('')
  const [street, setStreet] = useState('')
  const [landmark, setLandmark] = useState('')
  const [locality, setLocality] = useState('')
  const [city, setCity] = useState('Kolkata')
  const [stateName, setStateName] = useState('West Bengal')
  const [pin, setPin] = useState('')
  const [receiverName, setReceiverName] = useState('')
  const [receiverPhone, setReceiverPhone] = useState('')
  const [instructions, setInstructions] = useState('')
  const [latitude, setLatitude] = useState<number | null>(null)
  const [longitude, setLongitude] = useState<number | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<GeocodeResult[]>([])
  const [searching, setSearching] = useState(false)
  const [reversing, setReversing] = useState(false)
  const [reverseLabel, setReverseLabel] = useState('')
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [gpsError, setGpsError] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const modalRef = useRef<HTMLDivElement>(null)

  // Initialize form when opened or editingAddress changes
  useEffect(() => {
    if (!open) return
    setFormError('')
    setGpsError('')
    setGpsStatus('idle')
    setSearchResults([])
    setSearchQuery('')

    if (editingAddress) {
      setLabel(editingAddress.label || 'Home')
      setHouseNo(editingAddress.house_no || '')
      setFloor((editingAddress as Record<string, unknown>).floor as string || '')
      setBuilding(editingAddress.building || '')
      setStreet(editingAddress.street || '')
      setLandmark(editingAddress.landmark || '')
      setLocality(editingAddress.locality || '')
      setCity((editingAddress as Record<string, unknown>).city as string || 'Kolkata')
      setStateName((editingAddress as Record<string, unknown>).state as string || 'West Bengal')
      setPin(editingAddress.pin || '')
      setReceiverName(
        ((editingAddress as Record<string, unknown>).receiver_name as string) || customerProfile.fullName || ''
      )
      setReceiverPhone(
        ((editingAddress as Record<string, unknown>).receiver_phone as string) ||
          customerProfile.mobile.replace(/^\+91/, '') ||
          ''
      )
      setInstructions(editingAddress.instructions || '')
      setLatitude(editingAddress.latitude ?? 22.695)
      setLongitude(editingAddress.longitude ?? 88.39)
      setReverseLabel(editingAddress.address_line || '')
    } else {
      setLabel('Home')
      setHouseNo('')
      setFloor('')
      setBuilding('')
      setStreet('')
      setLandmark('')
      setLocality(defaultZone?.name || '')
      setCity(defaultZone?.city || 'Kolkata')
      setStateName(defaultZone?.state || 'West Bengal')
      setPin(defaultZone?.pin || '')
      setReceiverName(customerProfile.fullName || '')
      setReceiverPhone(customerProfile.mobile.replace(/^\+91/, '') || '')
      setInstructions('')
      setLatitude(22.695)
      setLongitude(88.39)
      setReverseLabel('')
    }
  }, [open, editingAddress, customerProfile, defaultZone])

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

  // Match zone by PIN or coordinates
  const matchedZone = useMemo(() => {
    const cleanPin = pin.trim()
    if (/^\d{6}$/.test(cleanPin)) {
      const byPin = activeZones.find(z => z.pin === cleanPin)
      if (byPin) return byPin
    }
    if (isValidCoordinates(latitude, longitude)) {
      const lat = latitude!
      const lng = longitude!
      return activeZones.find(
        z => z.boundaryGeometry && isPointInGeoJsonPolygon(lat, lng, z.boundaryGeometry)
      )
    }
    return undefined
  }, [activeZones, pin, latitude, longitude])

  const isServiceable = useMemo(() => {
    if (!matchedZone) return false
    if (!isValidCoordinates(latitude, longitude)) return false
    if (matchedZone.boundaryGeometry) {
      return isPointInGeoJsonPolygon(latitude!, longitude!, matchedZone.boundaryGeometry)
    }
    return true
  }, [matchedZone, latitude, longitude])

  const reverseGeocode = async (lat: number, lng: number) => {
    setReversing(true)
    try {
      const res = await timedFetch(`/api/geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`)
      if (!res.ok) return
      const data = (await res.json()) as { result?: GeocodeResult | null }
      if (data.result) {
        setReverseLabel(data.result.label)
        if (data.result.street && !street) setStreet(data.result.street)
        if (data.result.area && !locality) setLocality(data.result.area)
        if (data.result.city) setCity(data.result.city)
        if (data.result.state) setStateName(data.result.state)
        if (data.result.pin && !pin) setPin(data.result.pin)
      }
    } catch {
      // Non-fatal: user can manually enter/correct address
    } finally {
      setReversing(false)
    }
  }

  const handleMapSelect = (lat: number, lng: number) => {
    setLatitude(lat)
    setLongitude(lng)
    void reverseGeocode(lat, lng)
  }

  const handleSearchChange = (value: string) => {
    setSearchQuery(value)
    if (searchTimer.current) clearTimeout(searchTimer.current)
    if (value.trim().length < 3) {
      setSearchResults([])
      return
    }
    searchTimer.current = setTimeout(async () => {
      setSearching(true)
      try {
        const res = await timedFetch(`/api/geocode?q=${encodeURIComponent(value.trim())}`)
        if (res.ok) {
          const data = (await res.json()) as { results?: GeocodeResult[] }
          setSearchResults(data.results ?? [])
        }
      } catch {
        setSearchResults([])
      } finally {
        setSearching(false)
      }
    }, 350)
  }

  const handlePickSearchResult = (item: GeocodeResult) => {
    setSearchResults([])
    setSearchQuery(item.label)
    setReverseLabel(item.label)
    if (item.latitude !== null && item.longitude !== null) {
      setLatitude(item.latitude)
      setLongitude(item.longitude)
    }
    if (item.street) setStreet(item.street)
    if (item.area) setLocality(item.area)
    if (item.city) setCity(item.city)
    if (item.state) setStateName(item.state)
    if (item.pin) setPin(item.pin)
  }

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('error')
      setGpsError('Geolocation is not supported by your browser.')
      return
    }
    setGpsStatus('loading')
    setGpsError('')
    navigator.geolocation.getCurrentPosition(
      pos => {
        setGpsStatus('idle')
        const lat = Number(pos.coords.latitude.toFixed(6))
        const lng = Number(pos.coords.longitude.toFixed(6))
        handleMapSelect(lat, lng)
      },
      err => {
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
      const matchedLoc = localities.find(
        l => l.zoneId === matchedZone?.id && l.name.toLowerCase() === locality.trim().toLowerCase()
      )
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
        className="flex h-[94dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:h-auto sm:max-h-[90vh] sm:max-w-4xl sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-6">
          <div>
            <h2 id="address-modal-title" className="text-base font-semibold text-slate-900 sm:text-lg">
              {editingAddress ? 'Edit Delivery Address' : 'Add New Address'}
            </h2>
            <p className="text-xs text-slate-500">Pin your doorstep on the map for accurate morning delivery</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close address modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body: Desktop split, Mobile stacked */}
        <div className="grid flex-1 overflow-y-auto sm:grid-cols-2 sm:overflow-hidden">
          {/* Left: Interactive Map */}
          <div className="relative flex flex-col border-b border-slate-200 bg-slate-50 sm:border-b-0 sm:border-r">
            {/* Search Bar */}
            <div className="relative z-10 border-b border-slate-200 bg-white p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => handleSearchChange(e.target.value)}
                  placeholder="Search area, street, or landmark..."
                  aria-label="Search delivery location"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
                {searching && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-blue-600" />}
              </div>

              {searchResults.length > 0 && (
                <ul className="absolute left-3 right-3 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                  {searchResults.map((item, idx) => (
                    <li key={idx}>
                      <button
                        type="button"
                        onClick={() => handlePickSearchResult(item)}
                        className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-blue-50"
                      >
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                        <span className="line-clamp-2">{item.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Map Container */}
            <div className="relative h-56 w-full sm:h-auto sm:flex-1">
              <CustomerLocationMap
                selectedLat={latitude}
                selectedLng={longitude}
                onSelectLocation={handleMapSelect}
                boundaries={
                  matchedZone?.boundaryGeometry
                    ? [{ id: matchedZone.id, name: matchedZone.name, polygon: matchedZone.boundaryGeometry, active: matchedZone.active }]
                    : []
                }
                heightClassName="h-full min-h-[220px]"
              />
              <button
                type="button"
                onClick={handleUseGps}
                disabled={gpsStatus === 'loading'}
                className="absolute bottom-3 right-3 z-[400] flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-blue-700 shadow-md transition hover:bg-blue-50 disabled:opacity-60"
              >
                {gpsStatus === 'loading' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="h-3.5 w-3.5" />
                )}
                Use Current Location
              </button>
            </div>

            {/* Selected Address & Serviceability Preview */}
            <div className="border-t border-slate-200 bg-white p-3 text-xs">
              {gpsError && (
                <div className="mb-2 flex items-start gap-1.5 rounded-md bg-amber-50 p-2 text-amber-800">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{gpsError}</span>
                </div>
              )}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">
                    {reversing ? 'Detecting address...' : reverseLabel || 'Tap or drag pin on map'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    You can manually edit any field on the right if geocoding is inaccurate.
                  </p>
                </div>
                {isServiceable ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" /> Serviceable
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                    <AlertCircle className="h-3 w-3" /> Outside Zone
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Address Form */}
          <form onSubmit={handleSubmit} className="flex flex-col sm:overflow-y-auto">
            <div className="flex-1 space-y-3.5 p-4 sm:p-5">
              {formError && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Address Type */}
              <div>
                <span className="mb-1.5 block text-xs font-medium text-slate-700">Save address as</span>
                <div className="grid grid-cols-4 gap-2">
                  {ADDRESS_TYPES.map(t => {
                    const Icon = t.icon
                    const active = label === t.value
                    return (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => setLabel(t.value)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium transition ${
                          active
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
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
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="addr-house" className="mb-1 block text-xs font-medium text-slate-700">
                    House / Flat No. *
                  </label>
                  <input
                    id="addr-house"
                    required
                    value={houseNo}
                    onChange={e => setHouseNo(e.target.value)}
                    placeholder="e.g. 14B, Flat 3A"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="addr-floor" className="mb-1 block text-xs font-medium text-slate-700">
                    Floor (Optional)
                  </label>
                  <input
                    id="addr-floor"
                    value={floor}
                    onChange={e => setFloor(e.target.value)}
                    placeholder="e.g. 2nd Floor"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              {/* Building */}
              <div>
                <label htmlFor="addr-building" className="mb-1 block text-xs font-medium text-slate-700">
                  Building / Tower / Block (Optional)
                </label>
                <input
                  id="addr-building"
                  value={building}
                  onChange={e => setBuilding(e.target.value)}
                  placeholder="e.g. Ganga Residency, Block C"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              {/* Street & Landmark */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="addr-street" className="mb-1 block text-xs font-medium text-slate-700">
                    Street / Area *
                  </label>
                  <input
                    id="addr-street"
                    required
                    value={street}
                    onChange={e => setStreet(e.target.value)}
                    placeholder="e.g. B.T. Road, Sodepur"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="addr-landmark" className="mb-1 block text-xs font-medium text-slate-700">
                    Nearby Landmark
                  </label>
                  <input
                    id="addr-landmark"
                    value={landmark}
                    onChange={e => setLandmark(e.target.value)}
                    placeholder="e.g. Near Sodepur Station"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              {/* City, State, PIN */}
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="addr-city" className="mb-1 block text-xs font-medium text-slate-700">
                    City
                  </label>
                  <input
                    id="addr-city"
                    value={city}
                    onChange={e => setCity(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="addr-state" className="mb-1 block text-xs font-medium text-slate-700">
                    State
                  </label>
                  <input
                    id="addr-state"
                    value={stateName}
                    onChange={e => setStateName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="addr-pin" className="mb-1 block text-xs font-medium text-slate-700">
                    PIN Code *
                  </label>
                  <input
                    id="addr-pin"
                    required
                    maxLength={6}
                    value={pin}
                    onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="700110"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              {/* Receiver Name & Phone */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="addr-receiver-name" className="mb-1 block text-xs font-medium text-slate-700">
                    Receiver Name
                  </label>
                  <input
                    id="addr-receiver-name"
                    value={receiverName}
                    onChange={e => setReceiverName(e.target.value)}
                    placeholder="Full name"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="addr-receiver-phone" className="mb-1 block text-xs font-medium text-slate-700">
                    Receiver Phone
                  </label>
                  <input
                    id="addr-receiver-phone"
                    type="tel"
                    value={receiverPhone}
                    onChange={e => setReceiverPhone(e.target.value)}
                    placeholder="10-digit mobile"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              {/* Delivery Instructions */}
              <div>
                <label htmlFor="addr-instructions" className="mb-1 block text-xs font-medium text-slate-700">
                  Delivery Instructions (Optional)
                </label>
                <input
                  id="addr-instructions"
                  value={instructions}
                  onChange={e => setInstructions(e.target.value)}
                  placeholder="e.g. Ring bell twice, leave at gate"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </div>

            {/* Sticky Save Footer */}
            <div className="sticky bottom-0 border-t border-slate-200 bg-white p-4">
              <button
                type="submit"
                disabled={saving}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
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
