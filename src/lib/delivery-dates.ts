import { businessClock } from '@/business'
import type { defaultOperatingSettings } from './platform-defaults'

export function getAvailableDatesForArea(
  operating: typeof defaultOperatingSettings,
  area: { id: string; dailyCapacity: number; cutoffTime?: string },
  closures: Array<{ zoneId?: string; localityId?: string; start: string; end: string; active: boolean }>,
  overrides: Array<{ zoneId: string; date: string; limit: number }>,
  bookedByDateAndZone: Map<string, number>,
  bookedByDateTotal: Map<string, number>,
  localityId?: string,
) {
  if (!operating.storeOpen || operating.suspended) return []
  const now = new Date()
  const ist = businessClock(now)
  const cutoff = area.cutoffTime ?? operating.cutoff
  const [ch, cm] = cutoff.split(':').map(Number)
  const boundary = new Date(ist)
  boundary.setUTCHours(Number.isFinite(ch) ? ch : 22, Number.isFinite(cm) ? cm : 0, 0, 0)
  const passed = ist.getTime() >= boundary.getTime()
  const firstOffset = passed ? 2 : 1
  const dates: string[] = []
  for (let i = 0; i < 30 && dates.length < 7; i++) {
    const d = new Date(ist)
    d.setUTCDate(d.getUTCDate() + firstOffset + i)
    const dateStr = d.toISOString().slice(0, 10)
    const weekday = d.getUTCDay()
    if (!operating.weekdays.includes(weekday)) continue
    if (operating.holidays.includes(dateStr)) continue
    const closed = closures.some(
      (c) =>
        c.active &&
        c.start <= dateStr &&
        c.end >= dateStr &&
        (!c.zoneId || c.zoneId === area.id) &&
        (!c.localityId || !localityId || c.localityId === localityId),
    )
    if (closed) continue
    const zoneLimit =
      overrides.find((o) => o.zoneId === area.id && o.date === dateStr)?.limit ?? area.dailyCapacity
    const zoneBooked = bookedByDateAndZone.get(`${dateStr}:${area.id}`) ?? 0
    if (zoneLimit > 0 && zoneBooked >= zoneLimit) continue
    if (zoneLimit === 0) continue
    const totalBooked = bookedByDateTotal.get(dateStr) ?? 0
    if (operating.dailyCapacity > 0 && totalBooked >= operating.dailyCapacity) continue
    dates.push(dateStr)
  }
  return dates
}
