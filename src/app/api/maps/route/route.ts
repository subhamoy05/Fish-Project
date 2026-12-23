import { requireAuthUser } from '@/lib/supabase-server'
import { isValidCoordinates } from '@/lib/map-config'
import { geoapifyJson } from '@/lib/geoapify-server'

export async function POST(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return Response.json({}, { status: 403 })
  const auth = await requireAuthUser(req)
  if (!auth.ok) return auth.response
  if (!auth.roles.includes('delivery_staff')) return Response.json({}, { status: 403 })
  const b = await req.json().catch(() => null)
  if (typeof b?.order !== 'string' || !isValidCoordinates(b.lat, b.lng)) return Response.json({}, { status: 400 })
  const partner = await auth.admin.from('delivery_partners').select('id').eq('user_id', auth.user.id).eq('is_active', true).maybeSingle()
  if (!partner.data) return Response.json({}, { status: 403 })
  const order = await auth.admin.from('orders').select('delivery_latitude,delivery_longitude')
    .eq('id', b.order).eq('delivery_partner_id', partner.data.id).in('status', ['assigned', 'out_for_delivery']).maybeSingle()
  const lat = order.data?.delivery_latitude, lng = order.data?.delivery_longitude
  if (!isValidCoordinates(lat, lng)) return Response.json({}, { status: 403 })
  const url = new URL('https://api.geoapify.com/v1/routing')
  url.searchParams.set('waypoints', `${b.lat},${b.lng}|${lat},${lng}`)
  url.searchParams.set('mode', 'drive')
  const { status, data } = await geoapifyJson(url, true)
  if (status !== 200) return Response.json({ error: 'Routing unavailable.' }, { status })
  const feature = (data as { features?: { geometry?: { type?: string; coordinates?: number[][][] }; properties?: { distance?: number; time?: number } }[] } | null)?.features?.[0]
  const lines = feature?.geometry?.coordinates
  if (feature?.geometry?.type !== 'MultiLineString' || !Array.isArray(lines) ||
      typeof feature.properties?.distance !== 'number' || typeof feature.properties?.time !== 'number')
    return Response.json({ error: 'Routing unavailable.' }, { status: 503 })
  const coordinates = lines.flat().filter(p => Array.isArray(p) && isValidCoordinates(p[1], p[0]))
  if (coordinates.length < 2) return Response.json({ error: 'Routing unavailable.' }, { status: 503 })
  return Response.json({ distance: feature.properties.distance, duration: feature.properties.time, coordinates },
    { headers: { 'Cache-Control': 'no-store' } })
}
