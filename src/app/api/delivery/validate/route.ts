import { loadDeliveryDataset } from '../../../../lib/storefront-data'
import { NextResponse } from 'next/server'
import { createSupabaseAdmin } from '../../../../lib/supabase-server'
import { isPointInGeoJsonPolygon, isValidCoordinates } from '../../../../lib/map-config'

const isPin = (pin: string) => /^[0-9]{6}$/.test(pin.trim())

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      zoneId?: string
      localityId?: string
      pin?: string
      latitude?: number | null
      longitude?: number | null
    }

    const pin = String(body.pin ?? '').trim()
    if (!isPin(pin)) {
      return NextResponse.json(
        { eligible: false, reason: 'Invalid 6-digit PIN code.' },
        { status: 400 }
      )
    }

    if (!isValidCoordinates(body.latitude, body.longitude)) {
      return NextResponse.json({eligible: false, reason: 'Select your exact doorstep on the map.'}, {status: 400})
    }
    const supabase = createSupabaseAdmin()
    if (!supabase) {
      return NextResponse.json({ eligible: false, reason: 'Database unavailable.' }, { status: 500 })
    }
    const {zones, localities} = await loadDeliveryDataset(supabase)
    const zone = zones.find(z => z.id === body.zoneId && z.pin === pin)
    const locality = localities.find(l => l.zoneId === zone?.id && l.id === body.localityId)
    if (!zone || ((zone.coverage === 'localities' || body.localityId) && !locality)) {
      return NextResponse.json(
        {
          eligible: false,
          reason:
            "We're not in your area yet! We currently deliver to selected locations in Sodepur, Agarpara, Kamarhati, and Belgharia.",
        },
        { status: 200 }
      )
    }

    const boundary = zone.boundaryGeometry
    if (
      boundary &&
      typeof body.latitude === 'number' &&
      typeof body.longitude === 'number' &&
      isValidCoordinates(body.latitude, body.longitude) &&
      !isPointInGeoJsonPolygon(body.latitude, body.longitude, boundary)
    ) {
      return NextResponse.json(
        {
          eligible: false,
          reason: 'Selected map pin is outside the approved delivery boundary for this area.',
        },
        { status: 200 }
      )
    }

    return NextResponse.json({
      eligible: true,
      zoneId: zone.id,
      zoneName: zone.name,
      pin: zone.pin,
    })
  } catch {
    return NextResponse.json(
      { eligible: false, reason: 'Unable to validate delivery location.' },
      { status: 500 }
    )
  }
}
