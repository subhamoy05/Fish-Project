'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { AlertCircle, Briefcase, Building2, Home, Loader2, MapPin, RefreshCw, X } from 'lucide-react'
import { Text } from '@/lib/i18n'
import type { DeliveryLocalityRecord, ServiceAreaRecord } from '@/lib/platform-types'
import type { CustomerAddressRow } from '@/components/account/CustomerAccountDashboard'
import type { ConfirmedMapLocation } from '@/components/map/LocationSelectionModal'
import DeliveryAlertPopup from '@/components/map/DeliveryAlertPopup'
import { isPostalPin, supportedPins, type PostalAddress } from '@/lib/address-resolution'
import { isValidCoordinates, matchingDeliveryZones } from '@/lib/map-config'
import { normalizeIndianMobile } from '@/business'
import { resolveApprovedLocality } from '@/lib/approved-locality'
import { timedFetch } from '@/lib/timed-fetch'

const CustomerLocationMap = dynamic(() => import('@/components/map/CustomerLocationMap'), {
  ssr: false,
  loading: () => <div role="status" className="grid min-h-56 flex-1 place-items-center"><Loader2 className="animate-spin" /></div>,
})

export type AddressFormModalProps = {
  open: boolean
  onClose: () => void
  zones: ServiceAreaRecord[]
  localities: DeliveryLocalityRecord[]
  editingAddress?: CustomerAddressRow | null
  initialLocation?: ConfirmedMapLocation | null
  customerProfile: { fullName: string; mobile: string }
  onSaved: (saved: CustomerAddressRow, isServiceable: boolean) => void
}

const types = [
  { value: 'Home', icon: Home }, { value: 'Work', icon: Briefcase },
  { value: 'Hotel', icon: Building2 }, { value: 'Other', icon: MapPin },
] as const

export default function AddressFormModal(props: AddressFormModalProps) {
  if (!props.open) return null
  return <AddressPanel key={props.editingAddress?.id || 'new'} {...props} />
}

function AddressPanel({ onClose, zones, localities, editingAddress: a, initialLocation, customerProfile, onSaved }: AddressFormModalProps) {
  const [label, setLabel] = useState(a?.label || 'Home')
  const [house, setHouse] = useState(a?.house_no || '')
  const [floor, setFloor] = useState(String((a as Record<string, unknown> | null)?.floor || ''))
  const [building, setBuilding] = useState(a?.building || '')
  const [landmark, setLandmark] = useState(a?.landmark || '')
  const [name, setName] = useState(String((a as Record<string, unknown> | null)?.receiver_name || customerProfile.fullName || ''))
  const [phone, setPhone] = useState(() => String((a as Record<string, unknown> | null)?.receiver_phone || customerProfile.mobile || '').replace(/^\+91/, '').replace(/\D/g, '').slice(-10))
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(() => {
    if (isValidCoordinates(a?.latitude, a?.longitude)) return { lat: a!.latitude!, lng: a!.longitude! }
    if (isValidCoordinates(initialLocation?.latitude, initialLocation?.longitude)) return { lat: initialLocation!.latitude!, lng: initialLocation!.longitude! }
    return null
  })
  const [postal, setPostal] = useState<PostalAddress | null>(null)
  const [formatted, setFormatted] = useState(() => {
    if (a?.address_line) return a.address_line
    if (initialLocation?.confirmed && initialLocation.area) {
      return initialLocation.pin ? `${initialLocation.area}, ${initialLocation.pin}` : initialLocation.area
    }
    return ''
  })
  const [preferredZoneId, setPreferredZoneId] = useState(a?.service_area_id || initialLocation?.zoneId || '')
  const [preferredLocalityId, setPreferredLocalityId] = useState(
    String(a?.confirmed_locality_key || a?.locality_id || initialLocation?.localityId || '')
  )
  const [validation, setValidation] = useState<{ key: string; zoneId: string; localityId: string | null } | null>(null)
  const [locationError, setLocationError] = useState('')
  const [validationNetworkError, setValidationNetworkError] = useState(false)
  const [dismissedAlertKey, setDismissedAlertKey] = useState('')
  const [retryTick, setRetryTick] = useState(0)
  const [refreshCount, setRefreshCount] = useState(0)
  const [live, setLive] = useState<{ source: ServiceAreaRecord[]; zones: ServiceAreaRecord[]; localities: DeliveryLocalityRecord[]; failure?: string } | null>(null)
  const [gpsError, setGpsError] = useState('')
  const [locating, setLocating] = useState(false)
  const [moving, setMoving] = useState(false)
  const [saving, setSaving] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const gpsRequest = useRef(0)

  const fresh = live?.source === zones ? live : null
  const activeZones = useMemo(() => (fresh?.zones ?? zones).filter(z => z.active && !z.archived), [fresh, zones])
  const allLocalities = useMemo(() => fresh?.localities ?? localities, [fresh, localities])
  const boundaries = useMemo(() => activeZones.flatMap(z => z.boundaryGeometry
    ? [{ id: z.id, name: z.name, polygon: z.boundaryGeometry, active: true }] : []), [activeZones])
  const matches = useMemo(() => point ? matchingDeliveryZones(point.lat, point.lng, activeZones) : [], [activeZones, point])
  const zone = matches.find(z => z.id === preferredZoneId) ?? (matches.length === 1 ? matches[0] : undefined)
  const zonePins = useMemo(() => zone ? supportedPins(zone) : [], [zone])
  const resolvedPin = useMemo(() => {
    if (postal?.pin && isPostalPin(postal.pin) && (!zonePins.length || zonePins.includes(postal.pin))) return postal.pin
    if (initialLocation?.pin && isPostalPin(initialLocation.pin) && initialLocation.zoneId === zone?.id && (!zonePins.length || zonePins.includes(initialLocation.pin))) return initialLocation.pin
    if (a?.pin && isPostalPin(a.pin) && (!zonePins.length || zonePins.includes(a.pin))) return a.pin
    return zonePins.length === 1 ? zonePins[0] : (postal?.pin || a?.pin || initialLocation?.pin || '')
  }, [postal, initialLocation, a, zone, zonePins])
  const localityOptions = useMemo(
    () => allLocalities.filter(l => l.zoneId === zone?.id && l.active && !l.archived),
    [allLocalities, zone?.id]
  )
  const resolvedLocality = preferredLocalityId
    ? resolveApprovedLocality(allLocalities, zone?.id ?? '', preferredLocalityId, a?.locality, resolvedPin)
    : localityOptions.length === 1 ? localityOptions[0] : undefined
  const outside = Boolean(point && activeZones.length > 0 && !matches.length)
  const key = point && zone && isPostalPin(resolvedPin)
    ? JSON.stringify([point.lat, point.lng, zone.id, resolvedPin, resolvedLocality?.id ?? null])
    : ''
  const verified = Boolean(key && validation?.key === key)
  const phoneValid = Boolean(normalizeIndianMobile(phone) && /^\d{10}$/.test(phone))

  useEffect(() => {
    let request: AbortController | undefined
    function refresh() {
      request?.abort()
      const controller = new AbortController()
      request = controller
      void fetch('/api/delivery/validate', { cache: 'no-store', signal: controller.signal })
        .then(async res => {
          const data = await res.json()
          if (!res.ok) {
            if (!controller.signal.aborted) setLive({ source: zones, zones: [], localities: [], failure: data.error || 'Delivery areas are unavailable. Please try again.' })
            return
          }
          if (!Array.isArray(data.zones) || !Array.isArray(data.localities)) throw Error()
          if (!controller.signal.aborted) setLive({ source: zones, zones: data.zones, localities: data.localities })
        }).catch(() => {
          if (!controller.signal.aborted) setLive({ source: zones, zones: [], localities: [], failure: 'Unable to load delivery areas. Please check your connection and try again.' })
        })
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => { request?.abort(); window.removeEventListener('focus', refresh) }
  }, [zones, refreshCount])

  useEffect(() => {
    const el = dialog.current
    const requests = gpsRequest
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    el?.showModal()
    return () => {
      el?.close()
      document.body.style.overflow = prevOverflow
      requests.current++
    }
  }, [])

  useEffect(() => {
    if (!point || !zone || !isPostalPin(resolvedPin) || moving) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void timedFetch('/api/delivery/validate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneId: zone.id,
          pin: resolvedPin,
          localityId: resolvedLocality?.id,
          latitude: point.lat,
          longitude: point.lng,
        }),
        signal: controller.signal,
      }).then(async res => {
        const data = await res.json().catch(() => ({})) as { eligible?: boolean; zoneId?: string; localityId?: string | null; reason?: string }
        if (!res.ok) {
          if (!controller.signal.aborted) {
            setValidationNetworkError(true)
            setLocationError(data.reason || 'Unable to verify delivery availability right now.')
          }
          return
        }
        if (controller.signal.aborted) return
        setValidationNetworkError(false)
        if (data.eligible && data.zoneId) {
          setValidation({ key, zoneId: data.zoneId, localityId: data.localityId ?? resolvedLocality?.id ?? null })
          setLocationError('')
        } else {
          setValidation(null)
          setLocationError(data.reason || 'Sorry, we don’t deliver to this location yet. Please select another delivery address.')
        }
      }).catch(() => {
        if (!controller.signal.aborted) {
          setValidationNetworkError(true)
          setLocationError('Unable to verify delivery availability. Check your connection and retry.')
        }
      })
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [point, zone, resolvedPin, resolvedLocality?.id, moving, key, retryTick])

  function selectPoint(lat: number, lng: number) {
    gpsRequest.current++
    setLocating(false)
    if (point?.lat === lat && point.lng === lng) return
    setPoint({ lat, lng }); setPostal(null); setFormatted(''); setValidation(null); setLocationError(''); setValidationNetworkError(false); setGpsError('')
  }

  function useGps() {
    if (!navigator.geolocation) { setGpsError('Location is unavailable in this browser. Search or move the pin.'); return }
    const request = ++gpsRequest.current
    setLocating(true); setGpsError('')
    navigator.geolocation.getCurrentPosition(pos => {
      if (request !== gpsRequest.current) return
      setLocating(false)
      selectPoint(Number(pos.coords.latitude.toFixed(6)), Number(pos.coords.longitude.toFixed(6)))
    }, () => {
      if (request !== gpsRequest.current) return
      setLocating(false); setGpsError('Location permission denied or unavailable. Search or move the pin instead.')
    }, { timeout: 10000, maximumAge: 30000, enableHighAccuracy: true })
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSubmitted(true); setError('')
    if (!verified || !point || !zone || !validation || !house.trim() || !name.trim() || !phoneValid || saving) return
    setSaving(true)
    const street = postal?.road || a?.street || formatted || zone.name
    const locality = postal?.locality || resolvedLocality?.name || zone.name
    const city = postal?.municipality || String((a as Record<string, unknown> | null)?.city || '') || zone.city || ''
    const state = postal?.state || String((a as Record<string, unknown> | null)?.state || '') || zone.state || ''
    try {
      const res = await timedFetch('/api/customer/addresses', {
        method: a ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: a?.id, label, houseNo: house.trim(), floor: floor.trim(), building: building.trim(),
          landmark: landmark.trim(), receiverName: name.trim(), receiverPhone: phone,
          street, locality, city, state,
          pin: resolvedPin, latitude: point.lat, longitude: point.lng, serviceAreaId: validation.zoneId,
          localityId: validation.localityId, isDefault: a?.is_default ?? false, instructions: a?.instructions || '',
        }),
      })
      const data = await res.json().catch(() => ({})) as { address?: CustomerAddressRow; error?: string }
      if (!res.ok || !data.address) { setError(data.error || 'Could not save address. Please try again.'); return }
      onSaved(data.address, true); onClose()
    } catch { setError('Network error while saving address. Please try again.') }
    finally { setSaving(false) }
  }

  function field(title: string, value: string, update: (v: string) => void, options?: { required?: boolean; placeholder?: string }) {
    const required = Boolean(options?.required)
    return (
      <label className="address-panel-field">
        <span className="address-panel-label">
          <Text>{title}</Text>
          {required && <span className="address-panel-required" aria-hidden>*</span>}
        </span>
        <input
          className="address-panel-input"
          value={value}
          required={required}
          placeholder={options?.placeholder || ''}
          onChange={e => update(e.target.value)}
        />
        {submitted && required && !value.trim() && (
          <small role="alert" className="address-panel-validation"><Text>Required</Text></small>
        )}
      </label>
    )
  }

  const addressTitle = zone ? `${zone.name}${resolvedPin ? ` · ${resolvedPin}` : ''}` : (postal?.locality || (formatted ? formatted.split(',')[0] : '') || '')
  const addressDescription = formatted || ''

  return (
    <dialog
      ref={dialog}
      aria-labelledby="address-panel-title"
      onCancel={e => { e.preventDefault(); onClose() }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      className="address-panel"
    >
      <div className="address-panel-shell">
        <section className="address-panel-map-col">
          <div className="address-panel-mobile-header">
            <h2 className="address-panel-heading-mobile">
              <Text>{a ? 'Edit delivery address' : 'Enter complete address'}</Text>
            </h2>
            <button type="button" onClick={onClose} aria-label="Close address panel" className="address-panel-close">
              <X size={20} />
            </button>
          </div>
          <div className="address-panel-map-canvas">
            <CustomerLocationMap
              selectedLat={point?.lat ?? null}
              selectedLng={point?.lng ?? null}
              boundaries={boundaries}
              onSelectLocation={selectPoint}
              onAddress={setFormatted}
              onPostalAddress={setPostal}
              onMoving={value => {
                setMoving(value)
                if (value) { setPostal(null); setValidation(null); setFormatted(''); setLocationError(''); setValidationNetworkError(false) }
              }}
              onRecenterGps={useGps}
              locating={locating}
              floatingSearch
              heightClassName="h-full"
            />
          </div>
          <div aria-live="polite" className="address-panel-preview">
            <p className="address-panel-preview-eyebrow"><Text>Delivering your order to</Text></p>
            <div className="address-panel-preview-row">
              <MapPin size={18} className="address-panel-preview-pin" aria-hidden />
              <div className="address-panel-preview-copy">
                <strong className="address-panel-preview-title">
                  {addressTitle || <Text>Select your delivery location</Text>}
                </strong>
                <p className="address-panel-preview-desc">
                  {addressDescription || <Text>Search or move the map to your doorstep.</Text>}
                </p>
              </div>
            </div>
            {gpsError && <p role="alert" className="address-panel-alert is-warning">{gpsError}</p>}
            {fresh?.failure && (
              <p role="alert" className="address-panel-alert is-warning">
                <span>{fresh.failure}</span>
                <button type="button" className="ml-2 inline-flex items-center gap-1 underline" onClick={() => { setLive(null); setRefreshCount(n => n + 1) }}>
                  <RefreshCw size={12} aria-hidden /> Retry
                </button>
              </p>
            )}
            {point && zone && isPostalPin(resolvedPin) && !verified && !locationError && !outside && (
              <p role="status" className="address-panel-alert is-muted"><Text>Checking delivery availability…</Text></p>
            )}
            {!activeZones.length && !fresh?.failure && (
              <p role="alert" className="address-panel-alert is-error">Delivery zones are currently unavailable.</p>
            )}
          </div>
        </section>

        <form onSubmit={save} noValidate className="address-panel-form-col">
          <header className="address-panel-header">
            <h2 id="address-panel-title" className="address-panel-title">
              <Text>{a ? 'Edit delivery address' : 'Enter complete address'}</Text>
            </h2>
            <button type="button" onClick={onClose} aria-label="Close address panel" className="address-panel-close">
              <X size={20} />
            </button>
          </header>

          <div className="address-panel-body">
            <fieldset className="address-panel-types-group">
              <legend className="address-panel-legend"><Text>Save address as</Text></legend>
              <div className="address-panel-types">
                {types.map(({ value, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={label === value}
                    onClick={() => setLabel(value)}
                    className={`address-panel-type-btn ${label === value ? 'is-selected' : ''}`}
                  >
                    <Icon size={15} aria-hidden />
                    <span><Text>{value}</Text></span>
                  </button>
                ))}
              </div>
            </fieldset>

            {field('House / Flat Number', house, setHouse, { required: true, placeholder: 'Flat / House no. / Street' })}
            <div className="address-panel-row-2">
              {field('Floor (Optional)', floor, setFloor, { placeholder: 'Floor (optional)' })}
              {field('Tower / Block (Optional)', building, setBuilding, { placeholder: 'Tower / Block (optional)' })}
            </div>
            {field('Nearby Landmark (Optional)', landmark, setLandmark, { placeholder: 'Nearby landmark (optional)' })}
            <div className="address-panel-row-2">
              {field('Your Name', name, setName, { required: true, placeholder: 'Receiver full name' })}

              <label className="address-panel-field">
                <span className="address-panel-label">
                  <Text>Phone Number</Text>
                  <span className="address-panel-required" aria-hidden>*</span>
                </span>
                <span className="address-panel-phone-box">
                  <span className="address-panel-phone-prefix" aria-hidden>+91</span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="10-digit mobile"
                    className="address-panel-phone-input"
                    value={phone}
                    onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    aria-invalid={submitted && !phoneValid}
                  />
                </span>
                {submitted && !phoneValid && (
                  <small role="alert" className="address-panel-validation">
                    <Text>Enter a valid 10-digit Indian mobile number.</Text>
                  </small>
                )}
              </label>
            </div>

            {error && <p role="alert" className="address-panel-alert is-error">{error}</p>}
          </div>

          <footer className="address-panel-footer">
            <button type="submit" disabled={!verified || saving} className="address-panel-save-btn">
              {saving && <Loader2 size={18} className="animate-spin motion-reduce:animate-none" />}
              <span><Text>{saving ? 'Saving Address…' : 'Save Address'}</Text></span>
            </button>
          </footer>
        </form>
      </div>
      {(() => {
        const alertVariant = !moving && outside
          ? 'unavailable'
          : !moving && validationNetworkError && locationError
            ? 'verification_failed'
            : !moving && locationError
              ? 'unavailable'
              : null
        const alertKey = alertVariant && point ? `${alertVariant}:${point.lat},${point.lng}:${locationError}` : ''
        const showAlert = Boolean(alertVariant && alertKey && dismissedAlertKey !== alertKey)
        return (
          <DeliveryAlertPopup
            open={showAlert}
            variant={alertVariant ?? 'unavailable'}
            onPrimary={() => {
              setDismissedAlertKey(alertKey)
              if (alertVariant === 'verification_failed') {
                setLocationError('')
                setValidationNetworkError(false)
                setRetryTick(n => n + 1)
              }
            }}
            onSecondary={() => setDismissedAlertKey(alertKey)}
          />
        )
      })()}
    </dialog>
  )
}
