import { geoapifyLimits } from '@/lib/geoapify-server'
import {isValidPolygon} from '../../../../lib/map-config'
import { NextResponse } from 'next/server'
import { defaultOperatingSettings } from '../../../../lib/platform-defaults'
import type { DeliveryExtras } from '../../../../lib/storefront-data'
import {
  STAFF_ROLES,
  isMissingColumnError,
  readBusinessSetting,
  requireStaffRole,
  writeAuditLog,
  writeBusinessSetting,
} from '../../../../lib/supabase-server'

export async function GET(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response
  const day = new Date().toISOString().slice(0, 10)
  const { data, error } = await auth.admin.from('map_request_slots').select('credit_units')
    .eq('provider', 'geoapify:day:' + day).maybeSingle()
  if (error) return NextResponse.json({ error: 'Map usage is unavailable. Check the Geoapify migration.' }, { status: 503 })
  return NextResponse.json({ day, estimatedCredits: Number(data?.credit_units ?? 0) / 4, ...geoapifyLimits() },
    { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    kind: 'zone' | 'locality' | 'closure' | 'capacity' | 'schedule'
    zone?: Record<string, unknown>
    locality?: Record<string, unknown>
    closure?: Record<string, unknown>
    capacity?: { zoneId: string; date: string; limit: number }
    schedule?: Record<string, unknown>
  }

  if (body.kind === 'zone' && body.zone) {
    const z = body.zone
    if(z.boundaryGeometry != null && !isValidPolygon(z.boundaryGeometry)) return NextResponse.json({error:'Draw a valid, closed boundary without crossings.'},{status:400})
    if (z.active !== false && !z.archived) {
      let boundary = z.boundaryGeometry
      if (boundary === undefined && z.id) {
        const existing = await auth.admin.from('service_areas').select('boundary_geometry').eq('id', String(z.id)).maybeSingle()
        if (existing.error) return NextResponse.json({ error: 'Unable to verify the existing boundary.' }, { status: 503 })
        boundary = existing.data?.boundary_geometry
      }
      if (!isValidPolygon(boundary)) return NextResponse.json({ error: 'Configure and save an approved boundary before enabling this zone.' }, { status: 400 })
    }
    const pin = String(z.pin ?? '').trim()
    const name = String(z.name ?? '').trim()
    const supportedPins = Array.isArray(z.supportedPins) ? [...new Set(z.supportedPins.map(String).map(p => p.trim()).filter(Boolean))] : [pin]
    if (supportedPins.some(p => !/^\d{6}$/.test(p))) return NextResponse.json({ error: 'Enter valid six-digit PIN codes.' }, { status: 400 })
    if (!name || !/^\d{6}$/.test(pin)) {
      return NextResponse.json({ error: 'Valid zone name and 6-digit PIN code are required.' }, { status: 400 })
    }
    const boundary = {
      supportedPins: [...new Set([pin, ...supportedPins])],
      aliases: Array.isArray(z.aliases) ? z.aliases.map(String).map(a => a.trim()).filter(Boolean).slice(0, 30) : [],
      city: String(z.city ?? 'Kolkata').trim(),
      state: String(z.state ?? 'West Bengal').trim(),
      country: String(z.country ?? 'India').trim(),
      coverage: z.coverage === 'full' ? 'full' : 'localities',
      minimumOrderPaise: Math.max(0, Math.round(Number(z.minimumOrderPaise ?? 19900))),
      freeDeliveryAbovePaise:
        z.freeDeliveryAbovePaise !== null && z.freeDeliveryAbovePaise !== '' && z.freeDeliveryAbovePaise !== undefined
          ? Math.max(0, Math.round(Number(z.freeDeliveryAbovePaise)))
          : null,
      cutoffTime: String(z.cutoffTime ?? '').trim() || undefined,
      windowStart: String(z.windowStart ?? '').trim() || undefined,
      windowEnd: String(z.windowEnd ?? '').trim() || undefined,
      notes: String(z.notes ?? '').trim() || undefined,
      archived: Boolean(z.archived),
    }

    const baseRow = {
      name,
      pin,
      active: z.active !== false && !boundary.archived,
      delivery_fee_paise: Math.max(0, Math.round(Number(z.deliveryFeePaise ?? 2000))),
      daily_capacity: Math.max(1, Math.round(Number(z.dailyCapacity ?? 30))),
      boundary,
      updated_at: new Date().toISOString(),
    }

    const extendedRow = {
      ...baseRow,
      ...(z.boundaryGeometry !== undefined ? {boundary_geometry:z.boundaryGeometry} : {}),
      city: boundary.city,
      state: boundary.state,
      country: boundary.country,
      coverage: boundary.coverage,
      minimum_order_paise: boundary.minimumOrderPaise,
      free_delivery_above_paise: boundary.freeDeliveryAbovePaise,
      cutoff_time: boundary.cutoffTime ?? null,
      window_start: boundary.windowStart ?? null,
      window_end: boundary.windowEnd ?? null,
      notes: boundary.notes ?? null,
      archived: boundary.archived,
    }

    let res = z.id
      ? await auth.admin.from('service_areas').update(extendedRow).eq('id', String(z.id)).select('*').single()
      : await auth.admin.from('service_areas').insert(extendedRow).select('*').single()

    if (res.error && z.boundaryGeometry === undefined && isMissingColumnError(res.error)) {
      res = z.id
        ? await auth.admin.from('service_areas').update(baseRow).eq('id', String(z.id)).select('*').single()
        : await auth.admin.from('service_areas').insert(baseRow).select('*').single()
    }

    if (res.error) {
      return NextResponse.json({ error: res.error.message }, { status: 400 })
    }
    await writeAuditLog(auth.admin, auth.user.id, z.id ? 'service_area.updated' : 'service_area.created', 'service_areas', res.data.id, { name, pin })
    return NextResponse.json({ zone: res.data })
  }

  if (body.kind === 'locality' && body.locality) {
    const loc = body.locality
    const extras = await readBusinessSetting<DeliveryExtras>(auth.admin, 'delivery_extras', {
      localities: [],
      closures: [],
      capacityOverrides: [],
    })
    const id = String(loc.id || crypto.randomUUID())
    const entry = {
      id,
      zoneId: String(loc.zoneId ?? ''),
      name: String(loc.name ?? '').trim(),
      aliases: Array.isArray(loc.aliases)
        ? (loc.aliases as string[]).map(a => a.trim()).filter(Boolean)
        : String(loc.aliases ?? '')
            .split(',')
            .map(a => a.trim())
            .filter(Boolean),
      active: loc.active !== false,
      archived: Boolean(loc.archived),
      verified: loc.verified !== false,
    }
    if (!entry.zoneId || !entry.name) {
      return NextResponse.json({ error: 'Locality name and parent zone are required.' }, { status: 400 })
    }
    const idx = extras.localities.findIndex(item => item.id === id)
    if (idx >= 0) extras.localities[idx] = entry
    else extras.localities.push(entry)
    await writeBusinessSetting(auth.admin, 'delivery_extras', extras, auth.user.id)
    await writeAuditLog(auth.admin, auth.user.id, 'locality.saved', 'service_areas', entry.zoneId, entry)
    return NextResponse.json({ locality: entry })
  }

  if (body.kind === 'closure' && body.closure) {
    const c = body.closure
    const extras = await readBusinessSetting<DeliveryExtras>(auth.admin, 'delivery_extras', {
      localities: [],
      closures: [],
      capacityOverrides: [],
    })
    if (c.id && c.active === false) {
      extras.closures = extras.closures.map(item => (item.id === c.id ? { ...item, active: false } : item))
    } else {
      const start = String(c.start ?? '').trim()
      const end = String(c.end ?? start).trim()
      const reason = String(c.reason ?? '').trim()
      if (!start || !end || !reason || end < start) {
        return NextResponse.json({ error: 'Valid closure dates and reason are required.' }, { status: 400 })
      }
      extras.closures.push({
        id: String(c.id || crypto.randomUUID()),
        zoneId: c.zoneId ? String(c.zoneId) : undefined,
        localityId: c.localityId ? String(c.localityId) : undefined,
        start,
        end,
        reason,
        active: true,
      })
    }
    await writeBusinessSetting(auth.admin, 'delivery_extras', extras, auth.user.id)
    await writeAuditLog(auth.admin, auth.user.id, 'delivery_closure.updated', 'business_settings', null, c)
    return NextResponse.json({ closures: extras.closures })
  }

  if (body.kind === 'capacity' && body.capacity) {
    const cap = body.capacity
    const extras = await readBusinessSetting<DeliveryExtras>(auth.admin, 'delivery_extras', {
      localities: [],
      closures: [],
      capacityOverrides: [],
    })
    if (cap.limit < 0) {
      extras.capacityOverrides = extras.capacityOverrides.filter(
        o => !(o.zoneId === cap.zoneId && o.date === cap.date)
      )
    } else {
      extras.capacityOverrides = [
        ...extras.capacityOverrides.filter(o => !(o.zoneId === cap.zoneId && o.date === cap.date)),
        { zoneId: cap.zoneId, date: cap.date, limit: Math.round(cap.limit) },
      ]
    }
    await writeBusinessSetting(auth.admin, 'delivery_extras', extras, auth.user.id)
    await writeAuditLog(auth.admin, auth.user.id, 'delivery_capacity.updated', 'business_settings', null, cap)
    return NextResponse.json({ capacityOverrides: extras.capacityOverrides })
  }

  if (body.kind === 'schedule' && body.schedule) {
    const current = await readBusinessSetting(auth.admin, 'operating_settings', defaultOperatingSettings)
    const next = { ...current, ...body.schedule }
    await writeBusinessSetting(auth.admin, 'operating_settings', next, auth.user.id)
    await writeAuditLog(auth.admin, auth.user.id, 'delivery_schedule.updated', 'business_settings', null, body.schedule)
    return NextResponse.json({ operatingSettings: next })
  }

  return NextResponse.json({ error: 'Unsupported delivery action.' }, { status: 400 })
}
