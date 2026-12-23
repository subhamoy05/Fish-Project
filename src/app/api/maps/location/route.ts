import { requireAuthUser } from '@/lib/supabase-server'
import { isValidCoordinates } from '@/lib/map-config'

export async function POST(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return Response.json({}, { status: 403 })
  const auth = await requireAuthUser(req)
  if (!auth.ok) return auth.response
  if (!auth.roles.includes('delivery_staff')) return Response.json({}, { status: 403 })
  const b = await req.json().catch(() => null)
  if (typeof b?.order !== 'string' || !/^[0-9a-f-]{36}$/i.test(b.order) || !isValidCoordinates(b.lat, b.lng))
    return Response.json({}, { status: 400 })
  const result = await auth.admin.rpc('publish_delivery_location', {
    actor: auth.user.id, target: b.order, lat: b.lat, lng: b.lng,
  })
  return Response.json({ ok: !result.error && result.data === true }, { status: result.error || !result.data ? 403 : 200 })
}
