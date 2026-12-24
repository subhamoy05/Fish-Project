'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { AlertCircle, CheckCircle2, MapPin, Navigation, X } from 'lucide-react'
import { timedFetch } from '@/lib/timed-fetch'
import { LocationLoader, BusyLabel } from '@/components/loading'
import type { DeliveryLocalityRecord, ServiceAreaRecord } from '@/lib/platform-types'
import { isValidCoordinates, isValidPolygon, nearAreaBoundary, matchingDeliveryZones } from '@/lib/map-config'
import { isPostalPin, supportedPins } from '@/lib/address-resolution'

const CustomerLocationMap = dynamic(() => import('./CustomerLocationMap'), {
  ssr: false,
  loading: () => <div className="location-map-skeleton"><LocationLoader /></div>,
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

type GpsState = { status: 'idle' | 'loading' | 'success' | 'error'; lat?: number; lng?: number; accuracy?: number; message?: string }

export default function LocationSelectionModal({ open, onClose, zones, localities, initialLocation, onConfirm }: LocationSelectionModalProps) {
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(
    isValidCoordinates(initialLocation?.latitude, initialLocation?.longitude)
      ? { lat: initialLocation!.latitude!, lng: initialLocation!.longitude! } : null
  )
  const [preferred, setPreferred] = useState(initialLocation?.zoneId || '')
  const [localityId, setLocalityId] = useState(initialLocation?.localityId || '')
  const [pinChoice, setPinChoice] = useState({ zoneId: initialLocation?.zoneId || '', pin: initialLocation?.pin || '' })
  const [address, setAddress] = useState('')
  const [gps, setGps] = useState<GpsState>({ status: 'idle' })
  const [checking, setChecking] = useState(false)
  const [moving, setMoving] = useState(false)
  const [error, setError] = useState('')
  const [refreshCount, setRefreshCount] = useState(0)
  const [live, setLive] = useState<{ source: ServiceAreaRecord[]; zones: ServiceAreaRecord[]; localities: DeliveryLocalityRecord[]; failure?: string } | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const gpsRequest = useRef(0)
  const submitting = useRef(false)
  const validation = useRef<AbortController | null>(null)
  const fresh = live?.source === zones ? live : null
  const active = useMemo(() => (fresh?.zones ?? []).filter(z => z.active && !z.archived), [fresh])
  const boundaries = useMemo(() => active.flatMap(z => z.boundaryGeometry
    ? [{ id: z.id, name: z.name, polygon: z.boundaryGeometry, active: true }] : []), [active])
  const matches = useMemo(() => point ? matchingDeliveryZones(point.lat, point.lng, active) : [], [active, point])
  const zone = matches.find(z => z.id === preferred) ?? (matches.length === 1 ? matches[0] : undefined)
  const pins = zone ? supportedPins(zone) : []
  const pin = pinChoice.zoneId === zone?.id ? pinChoice.pin : pins.length === 1 ? pins[0] : ''
  const options = (fresh?.localities ?? localities).filter(l => l.zoneId === zone?.id && l.active && !l.archived)
  const locality = options.find(l => l.id === localityId) ?? (options.length === 1 ? options[0] : undefined)
  const configurationMissing = !!fresh && !fresh.failure && !active.some(z => isValidPolygon(z.boundaryGeometry))
  const reason = !fresh ? 'Loading delivery areas…' : fresh.failure ? fresh.failure
    : !active.some(z => isValidPolygon(z.boundaryGeometry)) ? 'Delivery boundaries are not configured. Please contact support.'
    : gps.status === 'loading' ? 'Waiting for your current location.'
    : moving ? 'Wait for the map to stop moving.' : !point ? 'Move the map or use your current location first.'
    : !matches.length ? 'Outside the configured delivery area.'
    : !zone ? 'Choose the delivery area for this boundary.'
    : zone.coverage === 'localities' && !locality ? 'Choose your locality to continue.' : ''
  const confirmationReason = reason || (zone && !isPostalPin(pin) ? 'Confirm your six-digit postal PIN code.' :
    zone && !pins.includes(pin) ? 'This PIN is not approved for the selected delivery area.' : '')
  const nearBoundary = !!point && active.some(z => isValidPolygon(z.boundaryGeometry) &&
    nearAreaBoundary(point.lat, point.lng, z.boundaryGeometry, Math.min(200, Math.max(30, gps.accuracy ?? 0))))

  useEffect(() => {
    if (!open) return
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
  }, [open, zones, refreshCount])

  useEffect(() => {
    const el = dialog.current
    const requests = gpsRequest
    if (open && el && !el.open) el.showModal()
    return () => { el?.close(); requests.current++; validation.current?.abort() }
  }, [open])

  if (!open) return null

  function select(lat: number, lng: number) {
    gpsRequest.current++
    setPoint(previous => previous?.lat === lat && previous.lng === lng ? previous : { lat, lng })
    setAddress('')
    setError('')
    if (gps.status === 'loading') setGps({ status: 'idle' })
  }
  function locate() {
    if (!navigator.geolocation || !window.isSecureContext) {
      setGps({ status: 'error', message: 'GPS requires a supported browser and secure connection. Move the map manually.' })
      return
    }
    const request = ++gpsRequest.current
    setGps({ status: 'loading' })
    navigator.geolocation.getCurrentPosition(p => {
      if (request !== gpsRequest.current) return
      const lat = +p.coords.latitude.toFixed(6), lng = +p.coords.longitude.toFixed(6)
      const accuracy = Math.round(p.coords.accuracy)
      setGps({ status: 'success', lat, lng, accuracy, message: accuracy > 500 ? 'Low GPS accuracy. Adjust the map to your doorstep.' : undefined })
      setPoint({ lat, lng }); setAddress(''); setError('')
    }, e => {
      if (request !== gpsRequest.current) return
      setGps({ status: 'error', message: e.code === e.PERMISSION_DENIED
        ? 'Location permission denied. Move the map manually.'
        : e.code === e.TIMEOUT ? 'Location request timed out. Try again or move the map.'
        : 'GPS unavailable. Move the map manually.' })
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 })
  }
  async function confirm() {
    if (submitting.current || confirmationReason || !point || !zone) return
    submitting.current = true
    setChecking(true); setError('')
    const controller = new AbortController()
    validation.current = controller
    try {
      const res = await timedFetch('/api/delivery/validate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ zoneId: zone.id, pin, localityId: locality?.id, latitude: point.lat, longitude: point.lng }),
      })
      const result = await res.json()
      if (controller.signal.aborted) return
      if (!res.ok || !result.eligible) { setError(result.reason || 'This location could not be confirmed.'); return }
      if (result.zoneId && result.zoneId !== zone.id) { setError('Delivery boundaries changed. Reopen the selector to confirm the updated area.'); return }
      onConfirm({ zoneId: zone.id, localityId: locality?.id, pin, area: zone.name,
        latitude: point.lat, longitude: point.lng, gpsAccuracy: gps.accuracy ?? null,
        confirmed: true, validatedAt: new Date().toISOString() })
      onClose()
    } catch {
      if (!controller.signal.aborted) setError('Unable to confirm location. Check your connection and try again.')
    } finally { submitting.current = false; setChecking(false) }
  }
  return <dialog ref={dialog} className="delivery-map-dialog" aria-labelledby="location-modal-title"
    onCancel={e => { e.preventDefault(); onClose() }}
    onClick={e => { if (e.target === e.currentTarget) onClose() }}>
    <div className="delivery-location-panel">
      <header className="delivery-location-header">
        <div><h2 id="location-modal-title"><MapPin size={17} /> {<LocalizedText>{"Select Delivery Location"}</LocalizedText>}</h2>
          <p>Choose your doorstep for delivery.</p></div>
        <button type="button" aria-label="Close location selector" onClick={onClose}><X size={19} /></button>
      </header>
      <div className="delivery-location-body" inert={checking}>
        <CustomerLocationMap selectedLat={point?.lat ?? null} selectedLng={point?.lng ?? null}
          gpsLat={gps.lat} gpsLng={gps.lng} gpsAccuracy={gps.accuracy} boundaries={boundaries}
          onSelectLocation={select} onAddress={setAddress} onMoving={value => {
            setMoving(value)
            if (value && gps.status === 'loading') { gpsRequest.current++; setGps({ status: 'idle' }) }
          }} onRecenterGps={locate} locating={gps.status === 'loading'} heightClassName="location-map-sized" />
        {gps.status === 'loading' && <p role="status">Detecting your location…</p>}
        {gps.message && <p role="status" className="location-notice"><AlertCircle size={15} />{gps.message}</p>}
        {matches.length > 1 && <label className="location-field">Delivery area
          <select value={zone?.id || ''} onChange={e => setPreferred(e.target.value)}>
            <option value="">Choose area</option>{matches.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select></label>}
        {zone?.coverage === 'localities' && options.length > 1 && <label className="location-field">Locality
          <select value={locality?.id || ''} onChange={e => setLocalityId(e.target.value)}>
            <option value="">Choose locality</option>{options.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select></label>}
        {zone && <label className="location-field">Confirm postal PIN
          <input value={pin} inputMode="numeric" maxLength={6} list="zone-postal-pins"
            onChange={e => setPinChoice({ zoneId: zone.id, pin: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
          <datalist id="zone-postal-pins">{pins.map(p => <option key={p} value={p} />)}</datalist>
          {pins.length > 1 && <small>Confirm the PIN for your postal address.</small>}
        </label>}
        <section className="location-summary" aria-live="polite" data-status={!point ? 'adjust' : !matches.length ? 'outside' : confirmationReason ? 'adjust' : 'available'}>
          <div className="location-summary-title">{!reason ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
            <strong>{!reason ? 'Delivery available in your area' : !fresh ? 'Loading delivery areas' : fresh.failure ? 'Delivery areas unavailable' : configurationMissing ? 'Delivery areas not configured' : point && !matches.length ? 'Outside delivery area' : 'Adjust your location'}</strong></div>
          {zone && <p><strong>Delivery area: {zone.name}</strong>{pin && ` · PIN ${pin}`}</p>}
          {address && <p>Postal lookup: {address}</p>}
          {(configurationMissing || fresh?.failure) && <button type="button" className="underline" onClick={() => {
            setLive(null); setRefreshCount(n => n + 1)
          }}>Reload delivery areas</button>}
          {gps.accuracy != null && <p>GPS accuracy ±{gps.accuracy} m</p>}
        </section>
        {nearBoundary && <p role="status" className="location-notice">Near a delivery boundary. Adjust the pin to your exact doorstep.</p>}
        {error && <p role="alert" className="location-notice">{error}</p>}
      </div>
      <footer className="delivery-map-footer">
        {confirmationReason && <p id="location-confirm-reason">{confirmationReason}</p>}
        <button type="button" onClick={() => void confirm()} disabled={checking || !!confirmationReason}
          aria-describedby={confirmationReason ? 'location-confirm-reason' : undefined}>
          <Navigation size={16} /><BusyLabel busy={checking}>{<LocalizedText>{"Confirm Location"}</LocalizedText>}</BusyLabel>
        </button>
      </footer>
    </div>
  </dialog>
}
