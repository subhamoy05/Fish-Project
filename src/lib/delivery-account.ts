import type { SupabaseClient, User } from '@supabase/supabase-js'

export type DeliveryAccountState = 'new' | 'existing' | 'unverified' | 'active' | 'suspended' | 'pending' | 'conflict' | 'access_missing' | 'link_required'
type Partner = { id: string; user_id: string | null; invite_email: string | null; invited_at: string | null; is_active: boolean }

export function normalizeDeliveryEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null
}

export function deliveryAccountState(user: Pick<User, 'id' | 'email_confirmed_at'> | null, partner: Partner | null): DeliveryAccountState {
  if (partner) {
    if (!partner.is_active) return 'suspended'
    if (user && partner.user_id && partner.user_id !== user.id) return 'conflict'
    if (!partner.user_id && user?.email_confirmed_at) return 'link_required'
    return user?.email_confirmed_at && partner.user_id === user.id ? 'active' : 'pending'
  }
  return user ? user.email_confirmed_at ? 'existing' : 'unverified' : 'new'
}

// Auth Admin has no email lookup in the JS SDK. Search its paginated user list
// on the server and return only an exact match. Errors must never mean "new".
export async function findDeliveryAccount(db: SupabaseClient, email: string) {
  let user: User | null = null
  const perPage = 1000
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage })
    if (error) throw new Error('Account lookup unavailable. Please retry.')
    const matches = data.users.filter(u => u.email?.toLowerCase() === email)
    if (matches.length > 1) throw new Error('Multiple Auth accounts match this email. Contact support.')
    if (matches.length) { user = matches[0]; break }
    if (data.users.length < perPage) break
  }
  // Match the stored invitation email and the verified Auth ID, including
  // older partner records that do not have an invitation email.
  const escaped = email.replace(/[\\%_]/g, '\\$&')
  const columns = 'id,user_id,invite_email,invited_at,is_active'
  const byEmail = await db.from('delivery_partners').select(columns).ilike('invite_email', escaped)
  if (byEmail.error) throw new Error('Partner lookup unavailable. Please retry.')
  const byId = user ? await db.from('delivery_partners').select(columns).eq('user_id', user.id) : { data: [], error: null }
  if (byId.error) throw new Error('Partner lookup unavailable. Please retry.')
  const exactEmail = (byEmail.data ?? []).filter(p => p.invite_email?.trim().toLowerCase() === email)
  const partners = [...new Map([...exactEmail, ...(byId.data ?? [])].map(p => [p.id, p as Partner])).values()]
  if (partners.length > 1) throw new Error('Duplicate partner records need administrator review.')
  const partner = partners[0] ?? null
  let state = deliveryAccountState(user, partner)
  if (state === 'active' && user) {
    const role = await db.from('user_roles').select('role').eq('user_id', user.id).eq('role', 'delivery_staff').maybeSingle()
    if (role.error) throw new Error('Delivery access lookup unavailable. Please retry.')
    if (!role.data) state = 'access_missing'
  }
  return { user, partner, state }
}
