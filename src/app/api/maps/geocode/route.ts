import { requireStaffRole, STAFF_ROLES } from '@/lib/supabase-server'
import { isValidCoordinates } from '@/lib/map-config'
import { geoapifyJson } from '@/lib/geoapify-server'
import { geoapifyPlace } from '@/lib/address-resolution'

export const runtime = 'nodejs'
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
export async function POST(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return json({ code: 'FORBIDDEN' }, 403)
  if (Number(req.headers.get('content-length') || 0) > 1024) return json({ code: 'INVALID_REQUEST' }, 413)
  const raw = await req.text().catch(() => '')
  if (raw.length > 1024) return json({ code: 'INVALID_REQUEST' }, 413)
  let body
  try { body = JSON.parse(raw) } catch { return json({ code: 'INVALID_REQUEST' }, 400) }
  const query = typeof body?.query === 'string' ? body.query.trim() : ''
  const reverse = isValidCoordinates(body?.lat, body?.lng)
  if (reverse ? !!query : body?.lat != null || body?.lng != null || query.length < 3 || query.length > 160)
    return json({ code: 'INVALID_REQUEST' }, 400)
  if (body?.inspect === true && !reverse) return json({ code: 'INVALID_REQUEST' }, 400)
  let priority = false
  if (body?.inspect === true) {
    const auth = await requireStaffRole(req, STAFF_ROLES)
    if (!auth.ok) return auth.response
    priority = true
  }
  const autocomplete = !reverse && body?.mode === 'autocomplete'
  const url = new URL('https://api.geoapify.com/v1/geocode/' + (reverse ? 'reverse' : autocomplete ? 'autocomplete' : 'search'))
  url.searchParams.set('format', 'geojson')
  url.searchParams.set('limit', reverse ? '1' : '5')
  url.searchParams.set('lang', /[\u0980-\u09ff]/.test(query) ? 'bn' : 'en')
  if (reverse) {
    url.searchParams.set('lat', String(body.lat))
    url.searchParams.set('lon', String(body.lng))
  } else {
    url.searchParams.set('text', query)
    url.searchParams.set('filter', 'countrycode:in')
    // Proximity is a ranking bias only. The delivery polygon remains authoritative.
    url.searchParams.set('bias', 'proximity:88.378,22.685')
  }
  const { status, data } = await geoapifyJson(url, priority, !reverse && body?.inspect !== true)
  if (status !== 200) return json({ code: status === 429 ? 'MAP_QUOTA_OR_RATE_LIMIT' : 'GEOCODING_UNAVAILABLE' }, status)
  const features = (data as { features?: unknown[] } | null)?.features
  const pin = /^\d{6}$/.test(query) ? query : null
  const places = (Array.isArray(features) ? features : []).flatMap(f => {
    const place = geoapifyPlace(f, reverse ? { lat: body.lat, lng: body.lng } : undefined)
    return place && (!pin || place.address.pin === pin) ? [place] : []
  })
  return json(body?.inspect === true ? { places, raw: data } : { places })
}
