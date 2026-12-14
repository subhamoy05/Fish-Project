import type { SupabaseClient } from '@supabase/supabase-js'

export function sanitizeRedirectPath(raw: string | null | undefined, fallback = '/'): string {
  if (!raw) return fallback
  const trimmed = raw.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback
  }
  try {
    const parsed = new URL(trimmed, 'http://localhost')
    if (parsed.origin !== 'http://localhost') return fallback
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return fallback
  }
}

export function formatIndianPhone10(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.startsWith('91') && digits.length > 10) {
    return digits.slice(2, 12)
  }
  if (digits.startsWith('0') && digits.length > 10) {
    return digits.slice(1, 11)
  }
  return digits.slice(0, 10)
}

export function normalizeIndianPhoneOrNull(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  const normalized = digits.startsWith('91') && digits.length === 12
    ? digits.slice(2)
    : digits.startsWith('0') && digits.length === 11
    ? digits.slice(1)
    : digits
  return /^[6-9]\d{9}$/.test(normalized) ? `+91${normalized}` : null
}

const memoryRateLimits = new Map<string, { attempts: number; windowStart: number; blockedUntil?: number }>()

export async function checkAndIncrementRateLimit(
  admin: SupabaseClient | null,
  rateKey: string,
  options: { maxAttempts: number; windowSeconds: number; cooldownSeconds?: number }
): Promise<{ allowed: boolean; retryAfterSeconds: number; remaining: number }> {
  const now = Date.now()
  const windowMs = options.windowSeconds * 1000
  const cooldownMs = (options.cooldownSeconds ?? 0) * 1000

  if (admin) {
    try {
      const { data: row, error } = await admin
        .from('auth_rate_limits')
        .select('*')
        .eq('rate_key', rateKey)
        .maybeSingle()

      if (!error) {
        if (row?.blocked_until && Date.parse(row.blocked_until) > now) {
          return {
            allowed: false,
            retryAfterSeconds: Math.ceil((Date.parse(row.blocked_until) - now) / 1000),
            remaining: 0,
          }
        }

        if (row && cooldownMs > 0 && row.last_attempt_at) {
          const sinceLast = now - Date.parse(row.last_attempt_at)
          if (sinceLast < cooldownMs) {
            return {
              allowed: false,
              retryAfterSeconds: Math.ceil((cooldownMs - sinceLast) / 1000),
              remaining: Math.max(0, options.maxAttempts - (row.attempts ?? 0)),
            }
          }
        }

        const windowExpired = !row || now - Date.parse(row.window_started_at) > windowMs
        const nextAttempts = windowExpired ? 1 : (row.attempts ?? 0) + 1
        const nextWindowStart = windowExpired ? new Date(now).toISOString() : row.window_started_at
        const blockedUntil =
          nextAttempts > options.maxAttempts ? new Date(now + windowMs).toISOString() : null

        await admin.from('auth_rate_limits').upsert(
          {
            rate_key: rateKey,
            attempts: nextAttempts,
            window_started_at: nextWindowStart,
            blocked_until: blockedUntil,
            last_attempt_at: new Date(now).toISOString(),
          },
          { onConflict: 'rate_key' }
        )

        if (blockedUntil) {
          return {
            allowed: false,
            retryAfterSeconds: options.windowSeconds,
            remaining: 0,
          }
        }

        return {
          allowed: true,
          retryAfterSeconds: 0,
          remaining: Math.max(0, options.maxAttempts - nextAttempts),
        }
      }
    } catch {
      // Fall through to in-memory limiter if table not yet migrated
    }
  }

  const mem = memoryRateLimits.get(rateKey)
  if (mem?.blockedUntil && mem.blockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((mem.blockedUntil - now) / 1000),
      remaining: 0,
    }
  }
  const expired = !mem || now - mem.windowStart > windowMs
  const attempts = expired ? 1 : mem.attempts + 1
  const windowStart = expired ? now : mem.windowStart
  const blockedUntil = attempts > options.maxAttempts ? now + windowMs : undefined
  memoryRateLimits.set(rateKey, { attempts, windowStart, blockedUntil })
  if (blockedUntil) {
    return { allowed: false, retryAfterSeconds: options.windowSeconds, remaining: 0 }
  }
  return { allowed: true, retryAfterSeconds: 0, remaining: Math.max(0, options.maxAttempts - attempts) }
}
