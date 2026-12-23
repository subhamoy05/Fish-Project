import 'server-only'
import { createSupabaseAdmin } from './supabase-server'

function setting(value: string | undefined, fallback: number, min: number, max: number) {
  const n = Number(value)
  return value && Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback
}
export function geoapifyLimits() {
  const daily = setting(process.env.GEOAPIFY_DAILY_CREDITS, 3000, 1, 100000)
  return { daily, reserved: Math.min(daily, setting(process.env.GEOAPIFY_RESERVED_CREDITS, 300, 0, 100000)),
    perSecond: setting(process.env.GEOAPIFY_CREDITS_PER_SECOND, 5, 1, 100) }
}
export async function reserveGeoapify(units: 1 | 4, priority = false) {
  const db = createSupabaseAdmin()
  if (!db) return 503
  const limits = geoapifyLimits()
  try {
    const { data, error } = await db.rpc('reserve_geoapify_credits', {
      units, priority, daily_credits: limits.daily, reserved_credits: limits.reserved, credits_per_second: limits.perSecond,
    }).abortSignal(AbortSignal.timeout(5000))
    return error ? 503 : data === true ? 200 : 429
  } catch { return 503 }
}

const pending = new Map<string, Promise<{ status: number; data: unknown }>>()
const cache = new Map<string, { expires: number; data: unknown }>()
export async function geoapifyJson(url: URL, priority = false, cacheable = false) {
  const key = process.env.GEOAPIFY_API_KEY?.trim()
  if (!key) return { status: 503, data: null }
  const id = url.toString() + ':' + priority
  const ttl = setting(process.env.GEOAPIFY_CACHE_SECONDS, 0, 0, 300)
  const saved = cache.get(id)
  if (cacheable && ttl && saved && saved.expires > Date.now()) return { status: 200, data: saved.data }
  const existing = pending.get(id)
  if (existing) return existing
  const task = (async () => {
    const quota = await reserveGeoapify(4, priority)
    if (quota !== 200) return { status: quota, data: null }
    try {
      const res = await fetch(url, { headers: { 'x-api-key': key }, cache: 'no-store', signal: AbortSignal.timeout(8000) })
      if (!res.ok) return { status: res.status === 429 ? 429 : 503, data: null }
      const data: unknown = await res.json()
      if (url.pathname === '/v1/routing') {
        const distance = (data as { features?: { properties?: { distance?: number } }[] })?.features?.[0]?.properties?.distance
        const extra = typeof distance === 'number' && Number.isFinite(distance) ? Math.floor(distance / 500000) : 0
        if (extra > 0) {
          const db = createSupabaseAdmin()
          if (!db || extra > 100) return { status: 503, data: null }
          const { error } = await db.rpc('record_geoapify_route_surcharge', { extra_credits: extra })
            .abortSignal(AbortSignal.timeout(5000))
          if (error) return { status: 503, data: null }
        }
      }
      if (cacheable && ttl) {
        if (cache.size >= 200) cache.delete(cache.keys().next().value!)
        cache.set(id, { data, expires: Date.now() + ttl * 1000 })
      }
      return { status: 200, data }
    } catch { return { status: 503, data: null } }
  })()
  pending.set(id, task)
  try { return await task } finally { pending.delete(id) }
}
