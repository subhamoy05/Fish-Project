import { businessClock } from '@/business'
import { ChevronDown, MapPin } from 'lucide-react'
import type {
  DeliveryCapacityOverrideRecord,
  DeliveryClosureRecord,
  DeliveryLocalityRecord,
  OperatingSettingsConfig,
  ServiceAreaRecord,
} from '@/lib/platform-types'
import { shiftDate } from '@/delivery'
import { isValidCoordinates, isPointInGeoJsonPolygon } from '@/lib/map-config'
import { isPostalPin, supportedPins } from '@/lib/address-resolution'

export type LiveDestination = {
  zoneId: string
  localityId?: string
  pin: string
  area: string
  confirmed: boolean
  latitude?: number | null
  longitude?: number | null
  gpsAccuracy?: number | null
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
  pin: string
}

export function resolveLiveDestination(
  ctx: LiveDeliveryContext,
  selection: LocationChoice
): ResolvedArea | undefined {
  if (!selection || !('confirmed' in selection) || !selection.confirmed) return undefined
  const zone = ctx.zones.find(z => z.id === selection.zoneId && z.active && !z.archived)
  if (!zone || !isPostalPin(selection.pin) || !supportedPins(zone).includes(selection.pin) || !isValidCoordinates(selection.latitude, selection.longitude) ||
    !isPointInGeoJsonPolygon(selection.latitude, selection.longitude!, zone.boundaryGeometry)) return undefined
  const activeLocalities = ctx.localities.filter(l => l.zoneId === zone.id && l.active && !l.archived)
  const locality = selection.localityId
    ? activeLocalities.find(l => l.id === selection.localityId)
    : undefined
  if (zone.coverage === 'localities' && !locality) return undefined
  return { zone, locality, area: zone.name, pin: selection.pin }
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

  const istNow = businessClock(now)
  const [ch, cm] = cutoff.split(':').map(Number)
  const boundary = new Date(istNow)
  boundary.setUTCHours(Number.isFinite(ch) ? ch : 22, Number.isFinite(cm) ? cm : 0, 0, 0)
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
          ? `Delivering to ${resolved.area} · ${resolved.pin} · Change location`
          : selection
          ? 'Delivery unavailable · Change location'
          : 'Select Delivery Location'
      }
      onClick={open}
    >
      <MapPin size={19} />
      <span>
        <strong className="full-location">
          {resolved ? `Delivering to ${resolved.area}` : selection ? 'Delivery Unavailable' : 'Select Delivery Location'}
        </strong>
        <strong className="compact-location">
          {resolved ? resolved.area : selection ? 'Unavailable' : 'Select location'}
        </strong>
        <small>{resolved ? `${resolved.pin} · Change` : selection ? 'Change location' : ''}</small>
      </span>
      <ChevronDown size={14} />
    </button>
  )
}

