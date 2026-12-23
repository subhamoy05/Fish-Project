import { createSupabaseAdmin } from '@/lib/supabase-server'
import { isValidCoordinates } from '@/lib/map-config'

const cache = new Map<string, { expires: number; places: { name: string; lat: number; lng: number }[] }>()
export async function POST(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return Response.json({}, { status: 403 })
  const length = Number(req.headers.get('content-length') || 0)
  if (length > 1024) return Response.json({}, { status: 413 })
  const body = await req.json().catch(() => null)
  const query = typeof body?.query === 'string' ? body.query.trim() : ''
  const reverse = isValidCoordinates(body?.lat, body?.lng)
  if ((!reverse && (query.length < 3 || query.length > 160)) || (reverse && query)) return Response.json({}, { status: 400 })
  const base = process.env.NOMINATIM_URL?.trim() || 'https://nominatim.openstreetmap.org'
  const contact = process.env.MAP_PROVIDER_CONTACT?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (!contact) return Response.json({ error: 'Geocoding is not configured.' }, { status: 503 })
  const key = JSON.stringify([base, query.toLowerCase(), reverse ? [body.lat, body.lng] : null])
  const saved = cache.get(key)
  if (saved && saved.expires > Date.now()) return Response.json({ places: saved.places })
  const db = createSupabaseAdmin()
  if (!db) return Response.json({}, { status: 503 })
  const slot = await db.rpc('reserve_map_request')
  if (slot.error || !slot.data) return Response.json({ error: 'Please try again shortly.' }, { status: 429 })
  try {
    const url = new URL(reverse ? 'reverse' : 'search', base.replace(/\/$/, '') + '/')
    url.searchParams.set('format', 'jsonv2')
    if (reverse) {
      url.searchParams.set('lat', String(body.lat))
      url.searchParams.set('lon', String(body.lng))
    } else {
      url.searchParams.set('q', query)
      url.searchParams.set('limit', '5')
    }
    const res = await fetch(url, { headers: { 'User-Agent': `RojFresh/1.0 (${contact})`, 'Accept-Language': 'en' },
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(8000)]), cache: 'no-store' })
    if (!res.ok) throw Error()
    const data = await res.json()
    const places = (Array.isArray(data) ? data : [data]).flatMap(item => {
      const lat = Number(item?.lat), lng = Number(item?.lon)
      return typeof item?.display_name === 'string' && isValidCoordinates(lat, lng)
        ? [{ name: item.display_name, lat, lng }] : []
    })
    // Bound memory and avoid retaining precise customer coordinates indefinitely.
    if (cache.size >= 500) cache.delete(cache.keys().next().value!)
    cache.set(key, { expires: Date.now() + 300000, places })
    return Response.json({ places })
  } catch {
    return Response.json({ error: 'Geocoding unavailable.' }, { status: 503 })
  }
}
