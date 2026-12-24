import { NextResponse } from 'next/server'
import { createSupabaseAdmin, getSupabaseEnv } from '@/lib/supabase-server'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'
const respond = (data: object, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
async function identity(request: Request) {
  const token = /^Bearer ([^\s]+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  const { url, publishableKey } = getSupabaseEnv()
  const db = createSupabaseAdmin()
  if (!token || !url || !publishableKey || !db) return null
  const client = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.auth.getUser(token)
  if (error || !data.user) return null
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as { session_id?: string }
    if (!claims.session_id || !/^[0-9a-f-]{36}$/i.test(claims.session_id)) return null
    return { db, user: data.user, session: claims.session_id }
  } catch { return null }
}
export async function GET(request: Request) {
  const auth = await identity(request)
  if (!auth) return respond({ error: 'Sign in to continue.' }, 401)
  const result = await auth.db.rpc('customer_recovery_status', { p_user: auth.user.id, p_session: auth.session })
  if (result.error) return respond({ error: 'Recovery is unavailable.' }, 503)
  return respond(result.data ?? { status: 'unavailable' })
}
export async function POST(request: Request) {
  const auth = await identity(request)
  if (!auth) return respond({ error: 'Sign in to continue.' }, 401)
  const result = await auth.db.rpc('recover_customer_account', { p_user: auth.user.id, p_session: auth.session })
  if (result.error) return respond({ error: 'Recovery is unavailable. Please retry.' }, 503)
  if (!result.data) return respond({ error: 'The recovery period has ended or this session cannot restore the account.' }, 409)
  return respond({ ok: true })
}
