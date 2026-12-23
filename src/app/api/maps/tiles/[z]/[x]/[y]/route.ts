import { reserveGeoapify } from '@/lib/geoapify-server'

export const runtime = 'nodejs'
export async function GET(req: Request, context: { params: Promise<{ z: string; x: string; y: string }> }) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 })
  const { z, x, y } = await context.params
  if (![z, x, y].every(v => /^\d{1,7}$/.test(v))) return new Response(null, { status: 400 })
  const zoom = Number(z), col = Number(x), row = Number(y)
  if (zoom > 19 || col >= 2 ** zoom || row >= 2 ** zoom) return new Response(null, { status: 400 })
  // Tiles are proxied here, so the server credential stays on the server.
  const key = process.env.GEOAPIFY_API_KEY?.trim()
  if (!key) return new Response(null, { status: 503 })
  const allowed = new Set<string>()
  for (const value of [process.env.NEXT_PUBLIC_SITE_URL, process.env.SITE_URL, process.env.APP_ORIGIN,
    'https://fish-project-sigma.vercel.app', 'http://localhost:3000',
    'http://127.0.0.1:3000']) {
    if (value) { try { allowed.add(new URL(value).origin) } catch {} }
  }
  let origin = ''
  try { origin = new URL(req.headers.get('referer') || '').origin } catch {}
  // Development servers may use a different local port.
  try {
    const local = new URL(origin)
    if (process.env.NODE_ENV !== 'production' && local.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(local.hostname)) allowed.add(local.origin)
  } catch {}
  if (!allowed.has(origin)) return new Response(null, { status: 403 })
  // Leaflet requests many tiles at once. Spread reservations across seconds
  // while keeping the shared daily and per-second limits in force.
  let quota = await reserveGeoapify(1)
  for (let attempt = 0; quota === 429 && attempt < 6 && !req.signal.aborted; attempt++) {
    await new Promise(resolve => setTimeout(resolve, Math.min(4000, 500 * 2 ** attempt) + Math.random() * 250))
    if (req.signal.aborted) return new Response(null, { status: 499 })
    quota = await reserveGeoapify(1)
  }
  if (quota !== 200) return new Response(null, { status: quota })
  const url = new URL(`https://maps.geoapify.com/v1/tile/osm-bright/${zoom}/${col}/${row}.png`)
  url.searchParams.set('apiKey', key)
  for (let attempt = 0; attempt < 3; attempt++) {
    if (req.signal.aborted) return new Response(null, { status: 499 })
    if (attempt) {
      await new Promise(resolve => setTimeout(resolve, 400 * 2 ** (attempt - 1) + Math.random() * 150))
      if (req.signal.aborted) return new Response(null, { status: 499 })
      const retryQuota = await reserveGeoapify(1)
      if (retryQuota !== 200) return new Response(null, { status: retryQuota })
    }
    try {
      const res = await fetch(url, { headers: { Referer: origin + '/', Origin: origin }, cache: 'no-store', signal: AbortSignal.timeout(8000) })
      if (res.status === 429 || res.status >= 500) continue
      if (!res.ok) return new Response(null, { status: 502, headers: { 'X-Map-Error': `upstream-${res.status}` } })
      const type = res.headers.get('content-type') || ''
      if (!type.startsWith('image/')) return new Response(null, { status: 502 })
      return new Response(await res.arrayBuffer(), { headers: {
        'Content-Type': type, 'Cache-Control': res.headers.get('cache-control') || 'no-store',
        'X-Content-Type-Options': 'nosniff',
      } })
    } catch { /* Retry transient network failures within the attempt limit. */ }
  }
  return new Response(null, { status: 503, headers: { 'X-Map-Error': 'upstream-unavailable' } })
}
