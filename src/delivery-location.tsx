import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, ChevronDown, LocateFixed, MapPin, Search, Truck } from 'lucide-react'
import { Overlay } from './ui'
import type {
  DeliveryCapacityOverrideRecord,
  DeliveryClosureRecord,
  DeliveryLocalityRecord,
  OperatingSettingsConfig,
  ServiceAreaRecord,
} from './lib/platform-types'
import { dateLabel, money } from './store'
import { isPin, shiftDate } from './delivery'

export type LiveDestination = {
  zoneId: string
  localityId?: string
  pin: string
  area: string
  confirmed: boolean
  validatedAt: string
}

export type LocationChoice = LiveDestination | { pin: string; unsupported: true } | null

export type LiveDeliveryContext = {
  zones: ServiceAreaRecord[]
  localities: DeliveryLocalityRecord[]
  closures: DeliveryClosureRecord[]
  capacityOverrides: DeliveryCapacityOverrideRecord[]
  operating: OperatingSettingsConfig
  bookedByDateAndZone: Record<string, number>
  bookedByDateTotal: Record<string, number>
}

export type ResolvedArea = {
  zone: ServiceAreaRecord
  locality?: DeliveryLocalityRecord
  area: string
}

export function resolveLiveDestination(
  ctx: LiveDeliveryContext,
  selection: LocationChoice
): ResolvedArea | undefined {
  if (!selection || !('confirmed' in selection) || !selection.confirmed) return undefined
  const zone = ctx.zones.find(z => z.id === selection.zoneId && z.pin === selection.pin && z.active && !z.archived)
  if (!zone) return undefined
  const activeLocalities = ctx.localities.filter(l => l.zoneId === zone.id && l.active && !l.archived)
  const locality = selection.localityId
    ? activeLocalities.find(l => l.id === selection.localityId)
    : undefined
  if (zone.coverage === 'localities' && !locality) return undefined
  return { zone, locality, area: locality?.name ?? zone.name }
}

export function formatWindowLabel(start = '07:00', end = '11:00') {
  const fmt = (time: string) => {
    const [h, m] = time.split(':').map(Number)
    return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`
  }
  return `${fmt(start)} – ${fmt(end)} IST`
}

export function computeLiveSchedule(
  ctx: LiveDeliveryContext,
  now: Date,
  resolved?: ResolvedArea
) {
  const cutoff = resolved?.zone.cutoffTime ?? ctx.operating.cutoff
  const start = resolved?.zone.windowStart ?? ctx.operating.deliveryStart
  const end = resolved?.zone.windowEnd ?? ctx.operating.deliveryEnd
  const windowText = formatWindowLabel(start, end)

  const istNow = new Date(now.getTime() + 330 * 60000)
  const [ch, cm] = cutoff.split(':').map(Number)
  const boundary = new Date(istNow)
  boundary.setUTCHours(ch || 22, cm || 0, 0, 0)
  const passed = istNow.getTime() >= boundary.getTime()
  if (passed) boundary.setUTCDate(boundary.getUTCDate() + 1)
  const remaining = Math.max(0, Math.ceil((boundary.getTime() - istNow.getTime()) / 1000))
  const today = istNow.toISOString().slice(0, 10)
  const firstCandidate = shiftDate(today, passed ? 2 : 1)

  if (!resolved) {
    return { today, remaining, window: windowText, dates: [] as string[], reason: 'Select an eligible delivery location.' }
  }
  if (!ctx.operating.storeOpen || ctx.operating.suspended) {
    return { today, remaining, window: windowText, dates: [] as string[], reason: 'Delivery is temporarily unavailable.' }
  }

  const dates: string[] = []
  let firstReason = ''
  for (let offset = 0; offset < 30 && dates.length < 7; offset++) {
    const dateStr = shiftDate(firstCandidate, offset)
    const weekday = new Date(dateStr + 'T00:00:00Z').getUTCDay()
    const closure = ctx.closures.find(
      item =>
        item.active &&
        item.start <= dateStr &&
        item.end >= dateStr &&
        (!item.zoneId || item.zoneId === resolved.zone.id) &&
        (!item.localityId || !resolved.locality || item.localityId === resolved.locality.id)
    )
    const zoneLimit =
      ctx.capacityOverrides.find(o => o.zoneId === resolved.zone.id && o.date === dateStr)?.limit ??
      resolved.zone.dailyCapacity
    const zoneBooked = ctx.bookedByDateAndZone[`${dateStr}:${resolved.zone.id}`] ?? 0
    const totalBooked = ctx.bookedByDateTotal[dateStr] ?? 0

    let reason = ''
    if (closure) reason = closure.reason
    else if (ctx.operating.holidays.includes(dateStr)) reason = 'Holiday closure'
    else if (!ctx.operating.weekdays.includes(weekday)) reason = 'No deliveries scheduled'
    else if (zoneLimit === 0 || (zoneLimit > 0 && zoneBooked >= zoneLimit)) reason = 'Delivery slots are full'
    else if (ctx.operating.dailyCapacity > 0 && totalBooked >= ctx.operating.dailyCapacity) reason = 'Daily capacity reached'

    if (reason) {
      if (offset === 0) firstReason = reason
      continue
    }
    dates.push(dateStr)
  }

  return {
    today,
    remaining,
    window: windowText,
    dates,
    reason: dates.length ? firstReason : firstReason || 'No delivery appointments are currently available.',
  }
}

export function computeLiveCharge(subtotalRupees: number, zone?: ServiceAreaRecord) {
  const amount = Math.round(subtotalRupees * 100) / 100
  if (!zone) {
    return { amount, fee: 0, total: amount, savings: 0, minimumRemaining: 0 }
  }
  const feeRupees = zone.deliveryFeePaise / 100
  const minRupees = zone.minimumOrderPaise / 100
  const freeAtRupees = zone.freeDeliveryAbovePaise != null ? zone.freeDeliveryAbovePaise / 100 : null
  const qualifies = freeAtRupees !== null && amount >= freeAtRupees
  const fee = amount > 0 && !qualifies ? feeRupees : 0
  return {
    amount,
    fee,
    total: Math.round((amount + fee) * 100) / 100,
    savings: amount > 0 && qualifies ? feeRupees : 0,
    minimumRemaining: Math.max(0, Math.round((minRupees - amount) * 100) / 100),
  }
}

export function HeaderLocationSelector({
  selection,
  resolved,
  open,
}: {
  selection: LocationChoice
  resolved: ResolvedArea | undefined
  open: () => void
}) {
  return (
    <button
      className="location-control delivery-header"
      aria-label={
        resolved
          ? `Delivering to ${resolved.area} · ${resolved.zone.pin} · Change location`
          : selection
          ? 'Delivery unavailable · Change location'
          : 'Select Delivery Location'
      }
      onClick={open}
    >
      <MapPin size={19} />
      <span>
        <strong>
          {resolved ? `Delivering to ${resolved.area}` : selection ? 'Delivery Unavailable' : 'Select Delivery Location'}
        </strong>
        <small>{resolved ? `${resolved.zone.pin} · Change` : selection ? 'Change location' : ''}</small>
      </span>
      <ChevronDown size={14} />
    </button>
  )
}

export function DeliveryLocationModal({
  open,
  close,
  selection,
  confirm,
  deliveryCtx,
  time,
}: {
  open: boolean
  close: () => void
  selection: LocationChoice
  confirm: (choice: LocationChoice) => void
  deliveryCtx: LiveDeliveryContext
  time: Date
}) {
  const [pin, setPin] = useState(selection?.pin ?? '')
  const [query, setQuery] = useState('')
  const [checkedPin, setCheckedPin] = useState('')
  const [localityId, setLocalityId] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [hint, setHint] = useState('')
  const [gpsAttempted, setGpsAttempted] = useState(false)
  const [unsupported, setUnsupported] = useState(false)

  const activeZones = deliveryCtx.zones.filter(z => z.active && !z.archived)
  const zone = activeZones.find(z => z.pin === checkedPin.trim())
  const localities = zone
    ? deliveryCtx.localities.filter(l => l.zoneId === zone.id && l.active && !l.archived)
    : []
  const locality = localities.find(l => l.id === localityId)
  const eligible = !!zone && (zone.coverage === 'full' || !!locality)
  const availability = computeLiveSchedule(
    deliveryCtx,
    time,
    eligible && zone ? { zone, locality, area: locality?.name ?? zone.name } : undefined
  )
  const normalized = query.trim().toLocaleLowerCase()
  const matches = activeZones.filter(
    item =>
      !normalized ||
      (item.name + ' ' + item.pin).toLowerCase().includes(normalized) ||
      deliveryCtx.localities
        .filter(l => l.zoneId === item.id && l.active && !l.archived)
        .some(loc => [loc.name, ...loc.aliases].some(name => name.toLowerCase().includes(normalized)))
  )

  const areaList = useRef<HTMLDivElement>(null)
  const request = useRef<AbortController | null>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      request.current?.abort()
    }
  }, [])

  function choose(selectedZone: ServiceAreaRecord, suggested = '') {
    setPin(selectedZone.pin)
    setCheckedPin(selectedZone.pin)
    setError('')
    setUnsupported(false)
    setLocalityId(
      suggested ||
        (selection && 'zoneId' in selection && selection.zoneId === selectedZone.id
          ? selection.localityId ?? ''
          : '')
    )
  }

  function browse() {
    if (unsupported) confirm({ pin: checkedPin, unsupported: true })
    else close()
  }

  function checkPin() {
    const value = pin.trim()
    setHint('')
    setError('')
    setCheckedPin('')
    setUnsupported(false)
    if (!isPin(value)) {
      setError(value ? 'Enter exactly six numeric digits.' : 'Enter a PIN code to check delivery.')
      return
    }
    setBusy('pin')
    queueMicrotask(() => {
      if (!alive.current) return
      const match = activeZones.find(z => z.pin === value)
      if (match) choose(match)
      else {
        setCheckedPin(value)
        setUnsupported(true)
      }
      setBusy('')
    })
  }

  async function detect() {
    if (gpsAttempted || busy) return
    setGpsAttempted(true)
    setError('')
    setHint('')
    if (!navigator.geolocation) {
      setError('Location detection is unavailable in this browser. Enter the delivery PIN code below.')
      return
    }
    setBusy('gps')
    navigator.geolocation.getCurrentPosition(
      async position => {
        if (!alive.current) return
        try {
          if (position.coords.accuracy > 1500) {
            setError('Your location is too approximate for a suggestion. Enter the delivery PIN code below.')
            return
          }
          const endpoint = process.env.NEXT_PUBLIC_REVERSE_GEOCODE_URL
          if (!endpoint) {
            setHint('Location detected. Enter your delivery PIN code below to check availability.')
            return
          }
          const url = new URL(endpoint, window.location.origin)
          url.searchParams.set('lat', String(position.coords.latitude))
          url.searchParams.set('lon', String(position.coords.longitude))
          request.current = new AbortController()
          const response = await fetch(url, {
            signal: AbortSignal.any([request.current.signal, AbortSignal.timeout(8000)]),
          })
          if (!response.ok) throw Error('lookup failed')
          const result = (await response.json()) as { pin?: string; locality?: string }
          if (!alive.current) return
          const match = typeof result.pin === 'string' ? activeZones.find(z => z.pin === result.pin?.trim()) : undefined
          if (!match) {
            setHint('Your current location is outside our available delivery areas. You can still enter a different PIN code.')
            return
          }
          const name = typeof result.locality === 'string' ? result.locality.trim().toLowerCase() : ''
          const suggestion = deliveryCtx.localities
            .filter(l => l.zoneId === match.id && l.active && !l.archived)
            .find(loc => [loc.name, ...loc.aliases].some(label => label.toLowerCase() === name))
          choose(match, suggestion?.id)
          setHint('Review this suggested delivery location, or enter a different address.')
        } catch {
          if (alive.current) setError('We couldn’t look up your address. Enter the delivery PIN code manually.')
        } finally {
          if (alive.current) setBusy('')
        }
      },
      locationError => {
        if (!alive.current) return
        setBusy('')
        setError(
          locationError.code === 1
            ? 'Location permission was denied. Enter the delivery PIN code manually.'
            : locationError.code === 3
            ? 'Location detection timed out. Enter the delivery PIN code manually.'
            : 'Your current location is unavailable. Enter the delivery PIN code manually.'
        )
      },
      { timeout: 9000, maximumAge: 30000, enableHighAccuracy: false }
    )
  }

  return (
    <Overlay title="Where should we deliver your fresh fish?" open={open} onClose={close} variant="location">
      <div className="delivery-picker">
        <div className="delivery-intro">
          <motion.span className="delivery-pin" initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
            <MapPin size={27} />
          </motion.span>
          <p>Order today and enjoy freshly delivered fish tomorrow morning.</p>
        </div>
        <button className="btn secondary full" onClick={detect} disabled={gpsAttempted || !!busy}>
          <LocateFixed size={18} />
          {busy === 'gps' ? 'Detecting your location…' : 'Use My Current Location'}
        </button>
        <form
          className="pin-check"
          onSubmit={event => {
            event.preventDefault()
            checkPin()
          }}
        >
          <label className="field">
            Delivery PIN code
            <input
              autoComplete="postal-code"
              inputMode="numeric"
              placeholder="Enter six digits"
              value={pin}
              onChange={event => setPin(event.target.value)}
              aria-invalid={!!error && !checkedPin}
            />
          </label>
          <button className="btn primary" disabled={!!busy}>
            {busy === 'pin' ? 'Checking…' : 'Check Availability'}
          </button>
        </form>
        {hint && <p role="status">{hint}</p>}
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        {unsupported && (
          <div className="notice" role="status">
            <strong>We&apos;re not in your area yet!</strong>
            <p>
              We currently deliver to active areas in{' '}
              {activeZones.map(item => item.name).join(', ') || 'selected service zones'}.
            </p>
            <div className="form-actions">
              <button
                className="btn secondary"
                onClick={() => {
                  setUnsupported(false)
                  setPin('')
                  document.querySelector<HTMLInputElement>('.pin-check input')?.focus()
                }}
              >
                Change Location
              </button>
              <button
                className="btn secondary"
                onClick={() => {
                  setQuery('')
                  areaList.current?.querySelector<HTMLElement>('input')?.focus()
                }}
              >
                View Available Areas
              </button>
            </div>
          </div>
        )}
        {zone && (
          <section className="delivery-match">
            <strong>
              {localities.length || zone.coverage === 'full'
                ? 'Great news! We deliver to your area.'
                : 'No approved localities are active for this PIN.'}
            </strong>
            <p>
              {zone.name} · {zone.pin}
            </p>
            <label className="field">
              {zone.coverage === 'full' ? 'Locality (optional)' : 'Choose an approved locality'}
              <select
                aria-label={zone.coverage === 'full' ? 'Locality (optional)' : 'Choose an approved locality'}
                value={localityId}
                onChange={event => setLocalityId(event.target.value)}
              >
                <option value="">{zone.coverage === 'full' ? 'Entire PIN code' : 'Select locality'}</option>
                {localities.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {zone.deliveryFeePaise ? money(zone.deliveryFeePaise / 100) + ' delivery' : 'Free delivery'} ·{' '}
              {money(zone.minimumOrderPaise / 100)} minimum
              {zone.freeDeliveryAbovePaise != null && zone.deliveryFeePaise > 0
                ? ' · Free from ' + money(zone.freeDeliveryAbovePaise / 100)
                : ''}
            </p>
            {eligible && (
              <p>
                <Truck size={17} />{' '}
                {availability.dates[0]
                  ? `${dateLabel(availability.dates[0])} · ${availability.window}`
                  : availability.reason}
              </p>
            )}
            <button
              className="btn primary full"
              disabled={!eligible}
              onClick={() =>
                confirm({
                  zoneId: zone.id,
                  localityId: locality?.id,
                  pin: zone.pin,
                  area: locality?.name ?? zone.name,
                  confirmed: true,
                  validatedAt: new Date().toISOString(),
                })
              }
            >
              <Check size={17} /> Confirm Location
            </button>
          </section>
        )}
        <div ref={areaList}>
          <label className="field">
            <span className="delivery-inline">
              <Search size={16} /> Search by area or locality
            </span>
            <input
              type="search"
              placeholder="Search delivery areas"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </label>
          <div className="delivery-zones">
            {matches.map(item => {
              const zoneLocs = deliveryCtx.localities.filter(l => l.zoneId === item.id && l.active && !l.archived)
              return (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  key={item.id}
                  aria-pressed={zone?.id === item.id}
                  onClick={() => {
                    setHint('')
                    const match =
                      normalized &&
                      zoneLocs.find(loc => [loc.name, ...loc.aliases].some(name => name.toLowerCase() === normalized))
                    choose(item, match ? match.id : undefined)
                    requestAnimationFrame(() => document.querySelector<HTMLElement>('.delivery-match select')?.focus())
                  }}
                >
                  <MapPin size={19} />
                  <span>
                    <strong>{item.name}</strong>
                    <small>
                      {item.pin} · {item.coverage === 'full' || zoneLocs.length ? 'Available' : 'Unavailable'}
                    </small>
                  </span>
                </motion.button>
              )
            })}
          </div>
          {!matches.length && <p>No delivery areas match your search.</p>}
        </div>
        <button className="btn secondary full" onClick={browse}>
          Continue Browsing
        </button>
      </div>
    </Overlay>
  )
}
