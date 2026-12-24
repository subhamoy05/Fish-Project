'use client'

import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { AlertCircle, Briefcase, Building2, Home, Loader2, MapPin, X } from 'lucide-react'
import { Text } from '@/lib/i18n'
import type { DeliveryLocalityRecord, ServiceAreaRecord } from '@/lib/platform-types'
import type { CustomerAddressRow } from '@/components/account/CustomerAccountDashboard'
import type { PostalAddress } from '@/lib/address-resolution'
import { isPointInGeoJsonPolygon, isValidCoordinates } from '@/lib/map-config'
import { normalizeIndianMobile } from '@/business'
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

function AddressPanel({ onClose, zones, editingAddress: a, customerProfile, onSaved }: AddressFormModalProps) {
  const [label, setLabel] = useState(a?.label || 'Home')
  const [house, setHouse] = useState(a?.house_no || '')
  const [floor, setFloor] = useState(String((a as Record<string, unknown> | null)?.floor || ''))
  const [building, setBuilding] = useState(a?.building || '')
  const [landmark, setLandmark] = useState(a?.landmark || '')
  const [name, setName] = useState(String((a as Record<string, unknown> | null)?.receiver_name || customerProfile.fullName || ''))
  const [phone, setPhone] = useState(() => String((a as Record<string, unknown> | null)?.receiver_phone || customerProfile.mobile || '').replace(/^\+91/, '').replace(/\D/g, '').slice(-10))
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(
    isValidCoordinates(a?.latitude, a?.longitude) ? { lat: a!.latitude!, lng: a!.longitude! } : null
  )
  const [postal, setPostal] = useState<PostalAddress | null>(null)
  const [formatted, setFormatted] = useState('')
  const [validation, setValidation] = useState<{ key: string; zoneId: string; localityId: string | null } | null>(null)
  const [locationError, setLocationError] = useState('')
  const [gpsError, setGpsError] = useState('')
  const [locating, setLocating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const gpsRequest = useRef(0)
  const key = point && postal ? JSON.stringify([point.lat, point.lng, postal]) : ''
  const complete = Boolean(postal?.road && postal.locality && postal.municipality && postal.state && /^\d{6}$/.test(postal.pin || ''))
  const verified = Boolean(key && validation?.key === key)
  const outside = Boolean(point && zones.length && !zones.some(z => z.active && !z.archived &&
    isPointInGeoJsonPolygon(point.lat, point.lng, z.boundaryGeometry)))
  const phoneValid = Boolean(normalizeIndianMobile(phone) && /^\d{10}$/.test(phone))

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
    if (!point || !postal || !complete) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void fetch('/api/delivery/validate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ latitude: point.lat, longitude: point.lng, pin: postal.pin, localityName: postal.locality }),
        signal: controller.signal,
      }).then(async res => {
        if (!res.ok) throw Error()
        return res.json() as Promise<{ eligible: boolean; zoneId?: string; localityId?: string | null; code?: string }>
      }).then(data => {
        if (controller.signal.aborted) return
        if (data.eligible && data.zoneId) {
          setValidation({ key, zoneId: data.zoneId, localityId: data.localityId ?? null })
          setLocationError('')
        } else {
          setLocationError('Sorry, we don’t deliver to this location yet. Please select another delivery address.')
        }
      }).catch(() => {
        if (!controller.signal.aborted) setLocationError('Unable to verify delivery availability. Move the pin or search again.')
      })
    }, 350)
    return () => { clearTimeout(timer); controller.abort() }
  }, [point, postal, complete, key])

  function selectPoint(lat: number, lng: number) {
    gpsRequest.current++
    setLocating(false)
    if (point?.lat === lat && point.lng === lng) return
    setPoint({ lat, lng }); setPostal(null); setFormatted(''); setValidation(null); setLocationError(''); setGpsError('')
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
    if (!verified || !point || !postal || !validation || !house.trim() || !name.trim() || !phoneValid || saving) return
    setSaving(true)
    try {
      const res = await timedFetch('/api/customer/addresses', {
        method: a ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: a?.id, label, houseNo: house.trim(), floor: floor.trim(), building: building.trim(),
          landmark: landmark.trim(), receiverName: name.trim(), receiverPhone: phone,
          street: postal.road, locality: postal.locality, city: postal.municipality, state: postal.state,
          pin: postal.pin, latitude: point.lat, longitude: point.lng, serviceAreaId: validation.zoneId,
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

  const addressTitle = postal?.locality || (formatted ? formatted.split(',')[0] : '') || ''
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
              onSelectLocation={selectPoint}
              onAddress={setFormatted}
              onPostalAddress={setPostal}
              onMoving={moving => { if (moving) { setPostal(null); setValidation(null); setFormatted(''); setLocationError('') } }}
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
            {point && !complete && postal && (
              <p role="status" className="address-panel-alert is-warning">
                <Text>Address details are incomplete. Adjust the pin or search for a more precise location.</Text>
              </p>
            )}
            {(outside || locationError) && (
              <p role="alert" className="address-panel-alert is-error">
                <AlertCircle size={15} className="shrink-0" aria-hidden />
                <span><Text>{outside ? 'Sorry, we don’t deliver to this location yet. Please select another delivery address.' : locationError}</Text></span>
              </p>
            )}
            {point && complete && !verified && !locationError && (
              <p role="status" className="address-panel-alert is-muted"><Text>Checking delivery availability…</Text></p>
            )}
            {!zones.length && (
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
            {field('Floor (Optional)', floor, setFloor, { placeholder: 'Floor (optional)' })}
            {field('Tower / Block (Optional)', building, setBuilding, { placeholder: 'Tower / Block (optional)' })}
            {field('Nearby Landmark (Optional)', landmark, setLandmark, { placeholder: 'Nearby landmark (optional)' })}
            {field('Your Name', name, setName, { required: true, placeholder: 'Receiver full name' })}

            <label className="address-panel-field">
              <span className="address-panel-label">
                <Text>Phone Number</Text>
                <span className="address-panel-required" aria-hidden>*</span>
              </span>
              <span className="address-panel-phone-row">
                <span className="address-panel-country-code">+91</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="10-digit mobile number"
                  className="address-panel-input"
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
    </dialog>
  )
}
