import 'server-only'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export type AppRole = 'super_admin' | 'owner' | 'admin' | 'operations_manager' | 'delivery_staff' | 'customer'

export const STAFF_ROLES: AppRole[] = ['super_admin', 'admin']
export const SUPER_ADMIN_ROLES: AppRole[] = ['super_admin']

export function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  return { url, publishableKey, serviceRoleKey }
}

export function createSupabaseAdmin(): SupabaseClient | null {
  const { url, serviceRoleKey } = getSupabaseEnv()
  if (!url || !serviceRoleKey) return null
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function isMissingTableError(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false
  return error.code === 'PGRST205' || error.code === '42P01' || (error.message ?? '').includes('schema cache')
}

export function isMissingColumnError(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false
  return error.code === 'PGRST204' || error.code === '42703' || (error.message ?? '').includes('column')
}

export async function getRequestUser(request?: Request): Promise<{ user: User | null; roles: AppRole[]; error?: string }> {
  const { url, publishableKey } = getSupabaseEnv()
  const admin = createSupabaseAdmin()
  if (!url || !publishableKey || !admin) {
    return { user: null, roles: [], error: 'Supabase environment variables are not configured on the server.' }
  }

  let user: User | null = null

  const authHeader = request?.headers.get('authorization') ?? request?.headers.get('Authorization')
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''

  if (bearerToken) {
    const anonClient = createClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await anonClient.auth.getUser(bearerToken)
    if (!error && data.user) {
      user = data.user
    }
  }

  if (!authHeader) {
    try {
      const cookieStore = await cookies()
      const ssrClient = createServerClient(url, publishableKey, {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll() {
            // Route handlers reading auth do not mutate cookies here.
          },
        },
      })
      const { data, error } = await ssrClient.auth.getUser()
      if (!error && data.user) {
        user = data.user
      }
    } catch {
      // Ignore cookie read error outside request scope
    }
  }

  if (!user) {
    return { user: null, roles: [] }
  }

  return resolveRoles(user)
}

export async function resolveRoles(user: User) {
  const admin = createSupabaseAdmin()!
  if(user.banned_until && Date.parse(user.banned_until)>Date.now())return {user,roles:[] as AppRole[],error:'Account suspended'}
  const profile = await admin.from('profiles').select('status').eq('id',user.id).single()
  if(profile.error || profile.data?.status==='suspended') return {user,roles:[] as AppRole[],error:'Account unavailable. Retry or contact support.'}
  const { data: roleRows, error: roleError } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)

  if (roleError) {
    return { user, roles: [], error: roleError.message }
  }

  const roles = (roleRows ?? []).map(row => row.role as AppRole)
  if(roles.includes('delivery_staff')){
    const partner=await admin.from('delivery_partners').select('id').eq('user_id',user.id).eq('is_active',true).maybeSingle()
    if(partner.error) return {user,roles:[] as AppRole[],error:'Retry membership lookup'}
    if(!partner.data || !user.email_confirmed_at) roles.splice(roles.indexOf('delivery_staff'),1)
  }
  return { user, roles }
}

export function landing(roles: AppRole[], next='/'){
  const owner=roles.includes('super_admin')
  if(owner || roles.includes('admin')){
    if(/^\/admin\/(overview|orders|delivery|products|customers|settings|offers|inventory|combos|categories|cancellations|reports)$/.test(next) ||
      owner && /^\/admin\/(staff|audit|analytics|features|health)$/.test(next)) return next
    return owner?'/super-admin/dashboard':'/admin/dashboard'
  }
  if(roles.includes('delivery_staff'))return '/delivery/dashboard'
  return /^\/(checkout|shop|cart|account|orders|order\/[\w-]+|product\/[\w-]+)?([?#].*)?$/.test(next)?next:'/'
}

export async function requireAuthUser(request: Request) {
  const admin = createSupabaseAdmin()
  if (!admin) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'Server Supabase configuration is missing.' }, { status: 500 }),
    }
  }
  const auth = await getRequestUser(request)
  if (auth.error) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: auth.error }, { status: 500 }),
    }
  }
  if (!auth.user) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }),
    }
  }
  return { ok: true as const, user: auth.user, roles: auth.roles, admin }
}

export async function requireStaffRole(request: Request, allowedRoles: AppRole[] = STAFF_ROLES) {
  const authResult = await requireAuthUser(request)
  if (!authResult.ok) return authResult

  const authorized = authResult.roles.some(role => allowedRoles.includes(role))
  if (!authorized) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'Forbidden: insufficient role permissions.' }, { status: 403 }),
    }
  }
  return authResult
}

export async function writeAuditLog(
  admin: SupabaseClient,
  actorId: string | null,
  action: string,
  entity: string,
  entityId: string | null,
  metadata: Record<string, unknown> = {}
) {
  try {
    const { error } = await admin.from('audit_logs').insert({
      actor_id: actorId,
      action,
      entity,
      entity_id: entityId,
      metadata,
    })
    if (error) console.error('Audit insert failed', action, error.code)
  } catch {
    console.error('Audit insert unavailable', action)
  }
}

export async function readBusinessSetting<T>(admin: SupabaseClient, key: string, fallback: T, strict = false): Promise<T> {
  const { data, error } = await admin.from('business_settings').select('value').eq('key', key).maybeSingle()
  if (strict && error) throw error
  if (error || !data || data.value == null) return fallback
  if (typeof fallback === 'object' && !Array.isArray(fallback) && typeof data.value === 'object' && !Array.isArray(data.value)) {
    return { ...fallback, ...(data.value as Record<string, unknown>) } as T
  }
  return data.value as T
}

export async function writeBusinessSetting(
  admin: SupabaseClient,
  key: string,
  value: unknown,
  updatedBy: string | null
) {
  return admin.from('business_settings').upsert(
    {
      key,
      value,
      updated_by: updatedBy,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  )
}
