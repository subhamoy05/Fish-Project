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
    el?.showModal()
    return () => { el?.close(); requests.current++ }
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

  const inputClass = 'w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 dark:border-slate-600 dark:bg-slate-800 dark:text-white'
  const fieldClass = 'grid min-w-0 gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200'
  function field(title: string, value: string, update: (v: string) => void, required = false) {
    return <label className={fieldClass}><Text>{title}</Text>
      <input className={inputClass} value={value} required={required} onChange={e => update(e.target.value)} />
      {submitted && required && !value.trim() && <small className="text-red-600"><Text>Required</Text></small>}
    </label>
  }

  return <dialog ref={dialog} aria-labelledby="address-panel-title" onCancel={e => { e.preventDefault(); onClose() }}
    onClick={e => { if (e.target === e.currentTarget) onClose() }}
    className="address-panel m-auto max-h-[94dvh] w-[min(940px,96vw)] max-w-none overflow-auto rounded-2xl border-0 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/55 dark:bg-slate-900 dark:text-white max-sm:fixed max-sm:inset-0 max-sm:m-0 max-sm:h-[100dvh] max-sm:max-h-none max-sm:w-full max-sm:rounded-none">
    <div className="grid min-w-0 sm:grid-cols-[1.05fr_1fr]">
      <section className="flex min-w-0 flex-col gap-3 border-b border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900 sm:border-b-0 sm:border-r">
        <div className="flex items-center justify-between">
          <h3 className="m-0 text-base font-semibold"><Text>Select location</Text></h3>
          <button type="button" onClick={onClose} aria-label="Close address panel" className="grid h-10 w-10 place-items-center rounded-lg sm:hidden"><X size={20} /></button>
        </div>
        <CustomerLocationMap selectedLat={point?.lat ?? null} selectedLng={point?.lng ?? null}
          onSelectLocation={selectPoint} onAddress={setFormatted} onPostalAddress={setPostal}
          onMoving={moving => { if (moving) { setPostal(null); setValidation(null); setFormatted(''); setLocationError('') } }}
          onRecenterGps={useGps} locating={locating} heightClassName="h-[min(42dvh,360px)] sm:h-[380px]" />
        <div aria-live="polite" className="flex gap-2 text-sm">
          <MapPin size={18} className="mt-0.5 shrink-0 text-teal-600" />
          <div><strong><Text>Selected location</Text></strong><p className="m-0 text-slate-600 dark:text-slate-300">{formatted || <Text>Search or move the map to your doorstep.</Text>}</p></div>
        </div>
        {gpsError && <p role="alert" className="m-0 text-sm text-amber-700 dark:text-amber-300">{gpsError}</p>}
        {point && !complete && postal && <p role="status" className="m-0 text-sm text-amber-700 dark:text-amber-300"><Text>Address details are incomplete. Adjust the pin or search for a more precise location.</Text></p>}
        {(outside || locationError) && <p role="alert" className="m-0 flex gap-2 text-sm text-red-700 dark:text-red-300"><AlertCircle size={18} className="shrink-0" /><Text>{outside ? 'Sorry, we don’t deliver to this location yet. Please select another delivery address.' : locationError}</Text></p>}
        {point && complete && !verified && !locationError && <p role="status" className="m-0 text-sm"><Text>Checking delivery availability…</Text></p>}
        {verified && <p role="status" className="m-0 text-sm text-teal-700 dark:text-teal-300"><Text>Delivery available</Text></p>}
        {!zones.length && <p role="alert" className="text-sm">Delivery zones are currently unavailable.</p>}
      </section>
      <form onSubmit={save} noValidate className="flex min-w-0 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-700">
          <h2 id="address-panel-title" className="m-0 text-lg font-bold"><Text>{a ? 'Edit delivery address' : 'Enter complete address'}</Text></h2>
          <button type="button" onClick={onClose} aria-label="Close address panel" className="hidden h-10 w-10 place-items-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 sm:grid"><X size={20} /></button>
        </header>
        <div className="grid gap-3 px-5 py-4">
          <fieldset className="m-0 min-w-0 border-0 p-0"><legend className="mb-2 text-sm font-medium"><Text>Save address as</Text></legend>
            <div className="grid grid-cols-4 gap-1.5">
              {types.map(({ value, icon: Icon }) => <button key={value} type="button" aria-pressed={label === value} onClick={() => setLabel(value)}
                className={'flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg border text-xs transition motion-reduce:transition-none ' + (label === value ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200' : 'border-slate-300 dark:border-slate-600')}>
                <Icon size={17} /><Text>{value}</Text>
              </button>)}
            </div>
          </fieldset>
          {field('House / Flat Number', house, setHouse, true)}
          <div className="grid grid-cols-2 gap-2">{field('Floor (Optional)', floor, setFloor)}{field('Tower / Block (Optional)', building, setBuilding)}</div>
          {field('Nearby Landmark (Optional)', landmark, setLandmark)}
          {field('Your Name', name, setName, true)}
          <label className={fieldClass}><Text>Phone Number</Text>
            <span className="flex items-center gap-2"><span className="rounded-lg border border-slate-300 px-3 py-2.5 dark:border-slate-600">+91</span>
            <input type="tel" inputMode="numeric" autoComplete="tel-national" className={inputClass} value={phone}
              onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} aria-invalid={submitted && !phoneValid} /></span>
            {submitted && !phoneValid && <small role="alert" className="text-red-600"><Text>Enter a valid 10-digit Indian mobile number.</Text></small>}
          </label>
          {error && <p role="alert" className="m-0 text-sm text-red-600">{error}</p>}
        </div>
        <footer className="sticky bottom-0 mt-auto border-t border-slate-200 bg-white px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 dark:border-slate-700 dark:bg-slate-900">
          <button type="submit" disabled={!verified || saving} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50 motion-reduce:transition-none">
            {saving && <Loader2 size={18} className="animate-spin motion-reduce:animate-none" />}<Text>{saving ? 'Saving Address…' : 'Save Address'}</Text>
          </button>
        </footer>
      </form>
    </div>
  </dialog>
}
