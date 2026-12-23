import { requireAuthUser } from '@/lib/supabase-server'
import { isValidCoordinates } from '@/lib/map-config'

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
  const base = process.env.OSRM_URL?.trim()
  if (!base) return Response.json({ error: 'Routing is not configured.' }, { status: 503 })
  try {
    const url = new URL(`route/v1/driving/${b.lng},${b.lat};${lng},${lat}`, base.replace(/\/$/, '') + '/')
    url.searchParams.set('overview', 'full')
    url.searchParams.set('geometries', 'geojson')
    const res = await fetch(url, { signal: AbortSignal.any([req.signal, AbortSignal.timeout(8000)]), cache: 'no-store' })
    const data = await res.json()
    const route = data.routes?.[0]
    if (!res.ok || !route) throw Error()
    return Response.json({ distance: route.distance, duration: route.duration, coordinates: route.geometry.coordinates })
  } catch { return Response.json({ error: 'Routing unavailable.' }, { status: 503 }) }
}
