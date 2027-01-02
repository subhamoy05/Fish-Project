import { loadDeliveryDataset } from '../../../../lib/storefront-data'
import { NextResponse } from 'next/server'
import { createSupabaseAdmin } from '../../../../lib/supabase-server'
import { matchingDeliveryZones, isValidCoordinates, isValidPolygon } from '../../../../lib/map-config'
import { supportedPins } from '@/lib/address-resolution'
import { resolveApprovedLocality } from '@/lib/approved-locality'

const isPin = (pin: string) => /^[0-9]{6}$/.test(pin.trim())
export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'no-store' }

function databaseFailure(error: unknown) {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
  if (code === '42501' || code === 'PGRST301') {
    return { status: 403, reason: 'Permission denied while loading delivery zones.' }
  }
  if (['42703', '42P01', 'PGRST204', 'PGRST205'].includes(code)) {
    return { status: 503, reason: 'Delivery database schema is incomplete. Please contact support.' }
  }
  return { status: 503, reason: 'Unable to connect to the delivery database. Please try again.' }
}

function failure(error: unknown, isPost: boolean) {
  const { status, reason } = databaseFailure(error)
  console.error('Delivery database request failed', {
    code: typeof error === 'object' && error !== null && 'code' in error ? error.code : 'unavailable',
  })
  const code = status === 403 ? 'PERMISSION_DENIED' : 'DATABASE_ERROR'
  return NextResponse.json(isPost ? { eligible: false, code, reason } : { code, error: reason }, { status, headers })
}

export async function GET() {
  try {
    const db = createSupabaseAdmin()
    if (!db) throw Error('Database unavailable')
    const { zones, localities } = await loadDeliveryDataset(db, false, undefined, true)
    return NextResponse.json({ zones, localities }, { headers })
  } catch (error) {
    return failure(error, false)
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      zoneId?: string
      localityId?: string
      localityName?: string
      pin?: string
      latitude?: number | null
      longitude?: number | null
    }

    const pin = String(body.pin ?? '').trim()
    if (pin && !isPin(pin)) {
      return NextResponse.json(
        { eligible: false, reason: 'Invalid 6-digit PIN code.' },
        { status: 400 }
      )
    }

    if (!isValidCoordinates(body.latitude, body.longitude)) {
      return NextResponse.json({eligible: false, code: 'INVALID_COORDINATES', reason: 'Select your exact doorstep on the map.'}, {status: 400})
    }
    const supabase = createSupabaseAdmin()
    if (!supabase) {
      return failure(null, true)
    }
    const {zones, localities} = await loadDeliveryDataset(supabase, false, undefined, true)
    if (!zones.some(z => isValidPolygon(z.boundaryGeometry))) {
      return NextResponse.json({ eligible: false, code: 'DELIVERY_ZONES_NOT_CONFIGURED', reason: 'Delivery boundaries are not configured.' }, { headers })
    }
    const matches = matchingDeliveryZones(body.latitude, body.longitude!, zones)
    const zone = matches.find(z => z.id === body.zoneId) ?? (!body.zoneId && matches.length === 1 ? matches[0] : undefined)
    if ((body.localityId != null && typeof body.localityId !== 'string') ||
      (body.localityName != null && typeof body.localityName !== 'string'))
      return NextResponse.json({ eligible:false, code:'INVALID_LOCALITY', error:'Invalid locality selection.' }, { status:400 })
    const locality = zone ? resolveApprovedLocality(localities, zone.id, body.localityId, body.localityName, pin || (supportedPins(zone).length === 1 ? supportedPins(zone)[0] : undefined)) : undefined
    if (zone && pin && !supportedPins(zone).includes(pin)) {
      return NextResponse.json({ eligible: false, code: 'UNSUPPORTED_PIN', reason: 'This PIN is not approved for the selected delivery area.' }, { status: 400 })
    }
    if (zone && !pin && supportedPins(zone).length > 1) {
      return NextResponse.json({ eligible: false, code: 'PIN_CONFIRMATION_REQUIRED', reason: 'Confirm your postal PIN code.' }, { status: 400 })
    }
    if (!zone || ((zone.coverage === 'localities' || body.localityId) && !locality)) {
      return NextResponse.json(
        {
          eligible: false,
          code: zone && body.localityId ? 'INVALID_LOCALITY' : matches.length ? 'DELIVERY_SELECTION_REQUIRED' : 'OUTSIDE_DELIVERY_AREA',
          reason: matches.length ? 'Select the matching delivery area and locality.' : 'Selected map pin is outside the approved delivery boundaries.',
        },
        { status: 200 }
      )
    }

    return NextResponse.json({
      eligible: true,
      code: 'DELIVERY_AVAILABLE',
      zoneId: zone.id,
      zoneName: zone.name,
      localityId: locality?.id ?? null,
      pin: pin || zone.pin,
    })
  } catch (error) {
    return failure(error, true)
  }
}
