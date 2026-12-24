import {loadDeliveryDataset} from '../../../../lib/storefront-data'
import {isValidCoordinates,isPointInGeoJsonPolygon} from '../../../../lib/map-config'
import { isPostalPin, supportedPins } from '@/lib/address-resolution'
import { isUuid, resolveApprovedLocality } from '@/lib/approved-locality'
import { NextResponse } from 'next/server'
import { requireAuthUser } from '../../../../lib/supabase-server'
import { normalizeIndianMobile } from '@/business'

export const dynamic = 'force-dynamic'

type AddressPayload = {
  id?: string
  label?: 'Home' | 'Work' | 'Hotel' | 'Other' | string
  houseNo?: string
  floor?: string
  building?: string
  street?: string
  landmark?: string
  city?: string
  state?: string
  receiverName?: string
  receiverPhone?: string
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
  localityId?: string | null,
  latitude?: number | null,
  longitude?: number | null
) {
  const cleanPin = pin.trim()
  if (!/^\d{6}$/.test(cleanPin)) {
    return { ok: false as const, error: 'Enter a valid 6-digit PIN code.' }
  }

  const {zones,localities} = await loadDeliveryDataset(admin)
  if (!isValidCoordinates(latitude, longitude)) return { ok: false as const, error: 'Confirm your doorstep on the map.' }
  const matches = zones.filter(z => isPointInGeoJsonPolygon(latitude, longitude!, z.boundaryGeometry))
  const area = serviceAreaId ? matches.find(z => z.id === serviceAreaId) : matches.length === 1 ? matches[0] : undefined
  if(!area) return {ok:false as const,error:'Delivery area unavailable.'}
  if (!isPostalPin(cleanPin)) return {ok:false as const,error:'Confirm a six-digit postal PIN code.'}
  if (!supportedPins(area).includes(cleanPin)) return {ok:false as const,error:'PIN is not approved for this delivery area.'}
  const matchedLocality = resolveApprovedLocality(localities, area.id, localityId, localityName)
  if ((area.coverage==='localities' || localityId) && !matchedLocality) return {ok:false as const,error:'Select an approved locality.'}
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
    .is('deleted_at', null)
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
  const label = ['Home', 'Work', 'Hotel', 'Other'].includes(String(body.label ?? '')) ? String(body.label) : 'Home'
  const houseNo = String(body.houseNo ?? '').trim()
  const floor = String(body.floor ?? '').trim()
  const building = String(body.building ?? '').trim()
  const street = String(body.street ?? '').trim()
  const landmark = String(body.landmark ?? '').trim()
  const city = String(body.city ?? '').trim()
  const state = String(body.state ?? '').trim()
  const receiverName = String(body.receiverName ?? '').trim()
  const receiverPhone = String(body.receiverPhone ?? '').trim()
  const instructions = String(body.instructions ?? '').trim()
  const pin = String(body.pin ?? '').trim()
  const locality = String(body.locality ?? '').trim()

  if (!houseNo || !street) {
    return NextResponse.json({ error: 'House/Flat number and street are required.' }, { status: 400 })
  }
  if (!receiverName || !normalizeIndianMobile(receiverPhone) || !city || !state || !locality) {
    return NextResponse.json({ error: 'A contact name, valid Indian mobile number and complete map address are required.' }, { status: 400 })
  }

  const zoneCheck = await validateDeliveryZone(auth.admin, pin, locality, body.serviceAreaId, body.localityId, body.latitude, body.longitude)
  if (!zoneCheck.ok) {
    return NextResponse.json({ error: zoneCheck.error }, { status: 400 })
  }

  if (!isValidCoordinates(body.latitude, body.longitude) || !isPointInGeoJsonPolygon(body.latitude,body.longitude!,zoneCheck.area.boundaryGeometry)) {
    return NextResponse.json({error:'Confirm a doorstep within this zone.'},{status:400})
  }
  const resolvedLocality = locality || zoneCheck.locality?.name || zoneCheck.area.name
  const addressLine = [houseNo, floor ? `Floor ${floor}` : '', building, street, landmark].filter(Boolean).join(', ')

  const { count } = await auth.admin
    .from('customer_addresses')
    .select('id', { count: 'exact', head: true })
    .eq('customer_id', auth.user.id)
    .is('deleted_at', null)

  const shouldBeDefault = Boolean(body.isDefault) || (count ?? 0) === 0
  if (shouldBeDefault) {
    await auth.admin
      .from('customer_addresses')
      .update({ is_default: false, updated_at: new Date().toISOString() })
      .eq('customer_id', auth.user.id)
      .eq('is_default', true)
      .is('deleted_at', null)
  }

  const resolvedLocalityId = zoneCheck.locality?.id && isUuid(zoneCheck.locality.id) ? zoneCheck.locality.id : null
  const insertPayload = {
    customer_id: auth.user.id,
    label,
    address_line: addressLine,
    locality: resolvedLocality,
    pin,
    latitude: typeof body.latitude === 'number' ? body.latitude : null,
    longitude: typeof body.longitude === 'number' ? body.longitude : null,
    service_area_id: isUuid(zoneCheck.area.id) ? zoneCheck.area.id : null,
    locality_id: resolvedLocalityId,
    is_default: shouldBeDefault,
    house_no: houseNo,
    floor: floor || null,
    building,
    street,
    landmark,
    city: city || zoneCheck.area.city || null,
    receiver_name: receiverName || null,
    receiver_phone: normalizeIndianMobile(receiverPhone),
    instructions,
    confirmed_locality_key: resolvedLocalityId,
    location_confirmed_at: new Date().toISOString(),
  }

  const res = await auth.admin.from('customer_addresses').insert(insertPayload).select('*').single()

  if (res.error) {
    console.error('[customer_addresses POST failed]', {
      operation: 'insert',
      code: res.error.code,
      message: res.error.message,
      details: res.error.details,
      hint: res.error.hint,
    })
    return NextResponse.json({ error: 'Unable to save your address right now. Please try again.' }, { status: 500 })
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
    .is('deleted_at', null)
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
      .is('deleted_at', null)
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  }

  if (body.label) {
    updates.label = ['Home', 'Work', 'Hotel', 'Other'].includes(body.label) ? body.label : existing.label
  }
  if (typeof body.isDefault === 'boolean') {
    updates.is_default = body.isDefault
  }

  const hasLocationChange =
    body.latitude !== undefined || body.longitude !== undefined || body.pin !== undefined ||
    body.locality !== undefined ||
    body.houseNo !== undefined ||
    body.street !== undefined

  if (hasLocationChange) {
    const pin = String(body.pin ?? existing.pin).trim()
    const locality = String(body.locality ?? existing.locality).trim()
    const lat=body.latitude ?? existing.latitude, lng=body.longitude ?? existing.longitude
    const zoneCheck = await validateDeliveryZone(
      auth.admin,
      pin,
      locality,
      body.serviceAreaId ?? existing.service_area_id,
      body.localityId !== undefined ? body.localityId : existing.confirmed_locality_key ?? existing.locality_id,
      lat, lng
    )
    if (!zoneCheck.ok) {
      return NextResponse.json({ error: zoneCheck.error }, { status: 400 })
    }
    if (!isValidCoordinates(lat,lng) || !isPointInGeoJsonPolygon(lat,lng,zoneCheck.area.boundaryGeometry)) return NextResponse.json({error:'Confirm a doorstep within this zone.'},{status:400})
    updates.location_confirmed_at=new Date().toISOString()
    const houseNo = String(body.houseNo ?? existing.house_no ?? '').trim()
    const building = String(body.building ?? existing.building ?? '').trim()
    const street = String(body.street ?? existing.street ?? '').trim()
    const landmark = String(body.landmark ?? existing.landmark ?? '').trim()
    const instructions = String(body.instructions ?? existing.instructions ?? '').trim()
    const floor = String(body.floor ?? existing.floor ?? '').trim()
    const receiverName = String(body.receiverName ?? existing.receiver_name ?? '').trim()
    const receiverPhone = normalizeIndianMobile(String(body.receiverPhone ?? existing.receiver_phone ?? ''))
    const city = String(body.city ?? existing.city ?? '').trim()
    const state = String(body.state ?? existing.state ?? '').trim()
    if (!houseNo || !street || !locality || !city || !state || !receiverName || !receiverPhone) {
      return NextResponse.json({ error: 'Complete the map address and provide a name and valid Indian mobile number.' }, { status: 400 })
    }

    const resolvedLocalityId = zoneCheck.locality?.id && isUuid(zoneCheck.locality.id) ? zoneCheck.locality.id : null
    updates.pin = pin
    updates.service_area_id = isUuid(zoneCheck.area.id) ? zoneCheck.area.id : null
    updates.locality_id = resolvedLocalityId
    updates.locality = locality || zoneCheck.locality?.name || zoneCheck.area.name
    updates.confirmed_locality_key = resolvedLocalityId
    updates.house_no = houseNo
    updates.floor = floor || null
    updates.city = city
    updates.receiver_name = receiverName
    updates.receiver_phone = receiverPhone
    updates.building = building
    updates.street = street
    updates.landmark = landmark
    updates.instructions = instructions
    updates.address_line = [houseNo, floor ? `Floor ${floor}` : '', building, street, landmark].filter(Boolean).join(', ') || existing.address_line
  }

  if (typeof body.latitude === 'number') updates.latitude = body.latitude
  if (typeof body.longitude === 'number') updates.longitude = body.longitude

  const { data: updated, error: updErr } = await auth.admin
    .from('customer_addresses')
    .update(updates)
    .eq('id', id)
    .eq('customer_id', auth.user.id)
    .is('deleted_at', null)
    .select('*')
    .single()

  if (updErr) {
    console.error('[customer_addresses PATCH failed]', {
      operation: 'update',
      code: updErr.code,
      message: updErr.message,
      details: updErr.details,
      hint: updErr.hint,
    })
    return NextResponse.json({ error: 'Unable to update your address right now. Please try again.' }, { status: 500 })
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

  const nowIso = new Date().toISOString()

  const { data: target, error: findErr } = await auth.admin
    .from('customer_addresses')
    .select('id, is_default')
    .eq('id', id)
    .eq('customer_id', auth.user.id)
    .is('deleted_at', null)
    .maybeSingle()

  if (findErr) {
    return NextResponse.json({ error: findErr.message }, { status: 500 })
  }
  if (!target) {
    return NextResponse.json({ error: 'Address not found.' }, { status: 404 })
  }

  const { error: deleteErr } = await auth.admin
    .from('customer_addresses')
    .update({ deleted_at: nowIso, is_default: false, updated_at: nowIso })
    .eq('id', id)
    .eq('customer_id', auth.user.id)
    .is('deleted_at', null)

  if (deleteErr) {
    console.error('[customer_addresses DELETE failed]', {
      operation: 'soft_delete',
      code: deleteErr.code,
      message: deleteErr.message,
      details: deleteErr.details,
      hint: deleteErr.hint,
    })
    return NextResponse.json({ error: 'Unable to delete this address right now. Please try again.' }, { status: 500 })
  }

  if (target.is_default) {
    const { data: nextDefault } = await auth.admin
      .from('customer_addresses')
      .select('id')
      .eq('customer_id', auth.user.id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (nextDefault?.id) {
      await auth.admin
        .from('customer_addresses')
        .update({ is_default: true, updated_at: nowIso })
        .eq('id', nextDefault.id)
        .eq('customer_id', auth.user.id)
        .is('deleted_at', null)
    }
  }

  return NextResponse.json({ deleted: true })
}
