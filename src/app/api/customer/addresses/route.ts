import { NextResponse } from 'next/server'
import { isMissingColumnError, requireAuthUser } from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

type AddressPayload = {
  id?: string
  label?: 'Home' | 'Work' | 'Other' | string
  houseNo?: string
  building?: string
  street?: string
  landmark?: string
  instructions?: string
  pin?: string
  locality?: string
  localityId?: string | null
  serviceAreaId?: string | null
  latitude?: number | null
  longitude?: number | null
  isDefault?: boolean
}

async function validateDeliveryZone(
  admin: NonNullable<Awaited<ReturnType<typeof requireAuthUser>> extends infer R ? (R extends { ok: true; admin: infer A } ? A : never) : never>,
  pin: string,
  localityName: string,
  serviceAreaId?: string | null,
  localityId?: string | null
) {
  const cleanPin = pin.trim()
  if (!/^\d{6}$/.test(cleanPin)) {
    return { ok: false as const, error: 'Enter a valid 6-digit PIN code.' }
  }

  let areaQuery = admin.from('service_areas').select('*').eq('active', true).eq('archived', false)
  areaQuery = serviceAreaId ? areaQuery.eq('id', serviceAreaId) : areaQuery.eq('pin', cleanPin)
  const { data: area, error: areaErr } = await areaQuery.maybeSingle()

  if (areaErr || !area || area.pin !== cleanPin) {
    return {
      ok: false as const,
      error: `Delivery is not available for PIN ${cleanPin}. Please select a supported zone (Agarpara, Sodepur, Kamarhati, or Belghoria).`,
    }
  }

  const { data: localities } = await admin
    .from('service_area_localities')
    .select('*')
    .eq('service_area_id', area.id)
    .eq('active', true)
    .eq('archived', false)

  const matchedLocality = (localities ?? []).find(
    loc =>
      (localityId && loc.id === localityId) ||
      loc.name.toLowerCase() === localityName.trim().toLowerCase()
  )

  if (area.coverage === 'localities' && !matchedLocality) {
    return {
      ok: false as const,
      error: `Please select an active delivery locality under PIN ${cleanPin}.`,
    }
  }

  return {
    ok: true as const,
    area,
    locality: matchedLocality ?? null,
  }
}

export async function GET(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const { data, error } = await auth.admin
    .from('customer_addresses')
    .select('*, service_areas(id,name,pin,city,state,delivery_fee_paise,minimum_order_paise,free_delivery_above_paise)')
    .eq('customer_id', auth.user.id)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ addresses: data ?? [] })
}

export async function POST(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as AddressPayload
  const label = ['Home', 'Work', 'Other'].includes(String(body.label ?? '')) ? String(body.label) : 'Home'
  const houseNo = String(body.houseNo ?? '').trim()
  const building = String(body.building ?? '').trim()
  const street = String(body.street ?? '').trim()
  const landmark = String(body.landmark ?? '').trim()
  const instructions = String(body.instructions ?? '').trim()
  const pin = String(body.pin ?? '').trim()
  const locality = String(body.locality ?? '').trim()

  if (!houseNo || !street) {
    return NextResponse.json({ error: 'House/Flat number and street are required.' }, { status: 400 })
  }

  const zoneCheck = await validateDeliveryZone(auth.admin, pin, locality, body.serviceAreaId, body.localityId)
  if (!zoneCheck.ok) {
    return NextResponse.json({ error: zoneCheck.error }, { status: 400 })
  }

  const resolvedLocality = (zoneCheck.locality?.name ?? locality) || zoneCheck.area.name
  const addressLine = [houseNo, building, street, landmark].filter(Boolean).join(', ')

  const { count } = await auth.admin
    .from('customer_addresses')
    .select('id', { count: 'exact', head: true })
    .eq('customer_id', auth.user.id)

  const shouldBeDefault = Boolean(body.isDefault) || (count ?? 0) === 0
  if (shouldBeDefault) {
    await auth.admin
      .from('customer_addresses')
      .update({ is_default: false, updated_at: new Date().toISOString() })
      .eq('customer_id', auth.user.id)
      .eq('is_default', true)
  }

  const insertPayload = {
    customer_id: auth.user.id,
    label,
    address_line: addressLine,
    locality: resolvedLocality,
    pin: zoneCheck.area.pin,
    latitude: typeof body.latitude === 'number' ? body.latitude : null,
    longitude: typeof body.longitude === 'number' ? body.longitude : null,
    service_area_id: zoneCheck.area.id,
    is_default: shouldBeDefault,
    house_no: houseNo,
    building,
    street,
    landmark,
    instructions,
    locality_id: zoneCheck.locality?.id ?? null,
  }

  let res = await auth.admin.from('customer_addresses').insert(insertPayload).select('*').single()

  if (res.error && isMissingColumnError(res.error)) {
    res = await auth.admin
      .from('customer_addresses')
      .insert({
        customer_id: auth.user.id,
        label,
        address_line: addressLine,
        locality: resolvedLocality,
        pin: zoneCheck.area.pin,
        latitude: typeof body.latitude === 'number' ? body.latitude : null,
        longitude: typeof body.longitude === 'number' ? body.longitude : null,
        service_area_id: zoneCheck.area.id,
        is_default: shouldBeDefault,
      })
      .select('*')
      .single()
  }

  if (res.error) {
    return NextResponse.json({ error: res.error.message }, { status: 400 })
  }

  return NextResponse.json({ address: res.data }, { status: 201 })
}

export async function PATCH(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as AddressPayload
  const id = String(body.id ?? '').trim()
  if (!id) {
    return NextResponse.json({ error: 'Address id is required.' }, { status: 400 })
  }

  const { data: existing, error: findErr } = await auth.admin
    .from('customer_addresses')
    .select('*')
    .eq('id', id)
    .eq('customer_id', auth.user.id)
    .maybeSingle()

  if (findErr || !existing) {
    return NextResponse.json({ error: 'Address not found.' }, { status: 404 })
  }

  if (body.isDefault) {
    await auth.admin
      .from('customer_addresses')
      .update({ is_default: false, updated_at: new Date().toISOString() })
      .eq('customer_id', auth.user.id)
      .eq('is_default', true)
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  }

  if (body.label) {
    updates.label = ['Home', 'Work', 'Other'].includes(body.label) ? body.label : existing.label
  }
  if (typeof body.isDefault === 'boolean') {
    updates.is_default = body.isDefault
  }

  const hasLocationChange =
    body.pin !== undefined ||
    body.locality !== undefined ||
    body.houseNo !== undefined ||
    body.street !== undefined

  if (hasLocationChange) {
    const pin = String(body.pin ?? existing.pin).trim()
    const locality = String(body.locality ?? existing.locality).trim()
    const zoneCheck = await validateDeliveryZone(
      auth.admin,
      pin,
      locality,
      body.serviceAreaId ?? existing.service_area_id,
      body.localityId ?? existing.locality_id
    )
    if (!zoneCheck.ok) {
      return NextResponse.json({ error: zoneCheck.error }, { status: 400 })
    }
    const houseNo = String(body.houseNo ?? existing.house_no ?? '').trim()
    const building = String(body.building ?? existing.building ?? '').trim()
    const street = String(body.street ?? existing.street ?? '').trim()
    const landmark = String(body.landmark ?? existing.landmark ?? '').trim()
    const instructions = String(body.instructions ?? existing.instructions ?? '').trim()

    updates.pin = zoneCheck.area.pin
    updates.service_area_id = zoneCheck.area.id
    updates.locality = zoneCheck.locality?.name ?? locality
    updates.locality_id = zoneCheck.locality?.id ?? null
    updates.house_no = houseNo
    updates.building = building
    updates.street = street
    updates.landmark = landmark
    updates.instructions = instructions
    updates.address_line = [houseNo, building, street, landmark].filter(Boolean).join(', ') || existing.address_line
  }

  if (typeof body.latitude === 'number') updates.latitude = body.latitude
  if (typeof body.longitude === 'number') updates.longitude = body.longitude

  const { data: updated, error: updErr } = await auth.admin
    .from('customer_addresses')
    .update(updates)
    .eq('id', id)
    .eq('customer_id', auth.user.id)
    .select('*')
    .single()

  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 400 })
  }

  return NextResponse.json({ address: updated })
}

export async function DELETE(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const url = new URL(request.url)
  const id = url.searchParams.get('id')?.trim()
  if (!id) {
    return NextResponse.json({ error: 'Address id is required.' }, { status: 400 })
  }

  const { error } = await auth.admin
    .from('customer_addresses')
    .delete()
    .eq('id', id)
    .eq('customer_id', auth.user.id)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  return NextResponse.json({ deleted: true })
}
