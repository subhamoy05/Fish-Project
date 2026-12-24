import { createHash, randomBytes } from 'node:crypto'
import { createClient, type User } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { createSupabaseAdmin, getSupabaseEnv } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const secret = () => randomBytes(32).toString('base64url')
const reply = (body: object, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'no-store' },
})
const unavailable = () => reply({ error: 'Account deletion is temporarily unavailable. Please retry or contact support.' }, 503)
const invalid = () => reply({ error: 'Verification failed or expired. Please verify again.' }, 400)
const blocked = () => reply({ error: 'You have an active order or pending refund. Please complete it before deleting your account.', code: 'active_orders' }, 409)
const protectedAccount = () => reply({ error: 'This identity also has workspace access. Contact support to remove your customer profile safely.', code: 'protected' }, 403)

function authClient() {
  const { url, publishableKey } = getSupabaseEnv()
  return url && publishableKey ? createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) : null
}
function bearer(request: Request) {
  return /^Bearer ([^\s]+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? ''
}
function oauthAfter(token: string, created: string) {
  try {
    // The caller first validates this exact token with Auth getUser.
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as {
      amr?: { method: string; timestamp: number }[]
    }
    return claims.amr?.some(a => a.method === 'oauth' &&
      a.timestamp >= Math.floor(Date.parse(created) / 1000) && a.timestamp <= Date.now() / 1000 + 30) === true
  } catch { return false }
}

export async function POST(request: Request) {
  const db = createSupabaseAdmin()
  const client = authClient()
  if (!db || !client) return unavailable()
  const body = await request.json().catch(() => null) as Record<string, unknown> | null
  if (!body || typeof body.action !== 'string') return invalid()
  const action = body.action
  try {
    const token = bearer(request)
    if (!token) return reply({ error: 'Sign in required.' }, 401)
    const { data: { user }, error: userError } = await client.auth.getUser(token)
    if (userError || !user) return reply({ error: 'Sign in required.' }, 401)
    const limit = await db.rpc('customer_erasure_limit', { p_user: user.id })
    if (limit.error) return unavailable()
    if (!limit.data) return reply({ error: 'Too many attempts. Please try again later.' }, 429)
    const allowed = await db.rpc('customer_erasure_allowed', { p_user: user.id })
    if (allowed.error) return unavailable()
    if (!allowed.data) return protectedAccount()
    const profile = await db.from('profiles').select('status,account_status,scheduled_deletion_at').eq('id', user.id).single()
    if (profile.error || !['active', 'deletion_requested'].includes(profile.data.status)) return unavailable()
    if (profile.data.account_status !== 'active') {
      if (action === 'delete' && profile.data.account_status === 'pending_deletion') {
        const logout = await db.auth.admin.signOut(token, 'global')
        if (logout.error) return unavailable()
        return reply({ scheduledAt: profile.data.scheduled_deletion_at })
      }
      return reply({ error: 'Account recovery is required.' }, 423)
    }
    if (action === 'status' || action === 'start') {
      const check = await db.rpc('customer_erasure_blocked', { p_user: user.id })
      if (check.error) return unavailable()
      if (check.data) return blocked()
      if (action === 'status') return reply({ ok: true })
      const providers = (user.identities ?? []).map(i => i.provider)
      const method = providers.includes('google') ? 'google'
        : providers.includes('email') && user.email ? 'password' : user.phone && user.phone_confirmed_at ? 'phone' : null
      if (!method) return reply({ error: 'Contact support to verify this identity.' }, 400)
      const challenge = secret()
      const insert = await db.from('customer_erasure_verifications').insert({
        challenge_hash: hash(challenge), customer_id: user.id,
      })
      if (insert.error) return unavailable()
      return reply({ challenge, method })
    }
    if (action === 'delete') {
      if (body.confirmation !== 'DELETE' || body.understood !== true ||
        typeof body.proof !== 'string' || !/^[\w-]{43}$/.test(body.proof)) return invalid()
      const reasons = ['', 'I no longer need this account', 'Delivery issues', 'Product quality issues',
        'Prices are too high', 'Privacy concerns', 'Created another account', 'Other']
      if (typeof body.reason !== 'string' || !reasons.includes(body.reason) ||
        typeof body.feedback !== 'string' || body.feedback.length > 1000) return invalid()
      const scheduled = await db.rpc('schedule_customer_erasure', {
        p_user: user.id, p_proof: hash(body.proof), p_reason: body.reason, p_feedback: body.feedback,
      })
      if (scheduled.error) {
        if (scheduled.error.message === 'Active orders') return blocked()
        if (scheduled.error.message === 'Protected identity') return protectedAccount()
        if (scheduled.error.message === 'Verification expired') return invalid()
        return unavailable()
      }
      // Pending-state authorization is enforced even if the Auth service is temporarily unavailable.
      const logout = await db.auth.admin.signOut(token, 'global')
      if (logout.error) return reply({ error: 'Deletion is scheduled, but sign-out could not be confirmed. Please retry.' }, 503)
      return reply({ scheduledAt: scheduled.data })
    }
    if (!['password', 'otp_send', 'otp_verify', 'google'].includes(action) ||
      typeof body.challenge !== 'string' || !/^[\w-]{43}$/.test(body.challenge)) return invalid()
    const challengeHash = hash(body.challenge)
    const verification = await db.from('customer_erasure_verifications').select('created_at')
      .eq('challenge_hash', challengeHash).eq('customer_id', user.id)
      .gt('expires_at', new Date().toISOString()).is('proof_hash', null).maybeSingle()
    if (verification.error) return unavailable()
    if (!verification.data) return invalid()
    if (action === 'otp_send') {
      if (!user.phone || !user.phone_confirmed_at) return invalid()
      const result = await client.auth.signInWithOtp({ phone: user.phone, options: { shouldCreateUser: false } })
      return result.error ? invalid() : reply({ ok: true })
    }
    let verified: User | null = null
    if (action === 'password') {
      if (!user.email || typeof body.password !== 'string' || !body.password || body.password.length > 1024) return invalid()
      const result = await client.auth.signInWithPassword({ email: user.email, password: body.password })
      verified = result.data.user
      if (result.error || verified?.id !== user.id) return invalid()
      await client.auth.signOut({ scope: 'local' }).catch(() => {})
    } else if (action === 'otp_verify') {
      if (!user.phone || !user.phone_confirmed_at || typeof body.otp !== 'string' || !/^\d{6,10}$/.test(body.otp)) return invalid()
      const result = await client.auth.verifyOtp({ phone: user.phone, token: body.otp, type: 'sms' })
      verified = result.data.user
      if (result.error || verified?.id !== user.id) return invalid()
      await client.auth.signOut({ scope: 'local' }).catch(() => {})
    } else {
      if (!oauthAfter(token, verification.data.created_at) || typeof body.providerToken !== 'string' ||
        body.providerToken.length > 8192) return invalid()
      const google = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: 'Bearer ' + body.providerToken }, cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      })
      if (!google.ok) return invalid()
      const identity = await google.json() as { sub?: string }
      if (!identity.sub || !user.identities?.some(i => i.provider === 'google' &&
        i.identity_data?.sub === identity.sub)) return invalid()
    }
    const proof = secret()
    const saved = await db.from('customer_erasure_verifications').update({ proof_hash: hash(proof) })
      .eq('challenge_hash', challengeHash).eq('customer_id', user.id)
      .is('proof_hash', null).gt('expires_at', new Date().toISOString()).select('challenge_hash').maybeSingle()
    if (saved.error) return unavailable()
    if (!saved.data) return invalid()
    return reply({ proof })
  } catch {
    return unavailable()
  }
}
