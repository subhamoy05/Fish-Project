import { landing, requireAuthUser } from '@/lib/supabase-server'

const headers = { 'Cache-Control': 'private, no-store' }
function fail(error: string, status = 403) {
  return Response.json({ error }, { status, headers })
}

export async function GET(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok)
    return fail(
      'Session or account unavailable. Reopen the invitation or request a password reset.',
      auth.response.status,
    )
  const { user, roles, admin } = auth
  if (!user.email_confirmed_at || !user.email)
    return fail('Email verification is incomplete. Request a new invitation.')
  const partner = await admin
    .from('delivery_partners')
    .select('user_id,invite_email,invited_at,is_active')
    .eq('user_id', user.id)
    .maybeSingle()
  if (partner.error)
    return fail(
      'Cannot check the invitation. Retry or contact the administrator.',
      503,
    )
  const record = partner.data
  if (record?.invited_at) {
    if (
      record.user_id !== user.id ||
      record.invite_email?.toLowerCase() !== user.email.toLowerCase()
    )
      return fail('The invitation belongs to another account.')
    if (!record.is_active || !roles.includes('delivery_staff'))
      return fail(
        'Delivery access is missing or inactive. Contact the administrator.',
      )
  } else if (!user.invited_at || roles.includes('delivery_staff')) {
    return fail(
      'No matching invitation. Contact the administrator or reset your password.',
    )
  }
  const role = (
    ['super_admin', 'admin', 'delivery_staff', 'customer'] as const
  ).find((r) => roles.includes(r))
  if (!role) return fail('No active role assigned. Contact the administrator.')
  return Response.json(
    {
      id: user.id,
      email: user.email,
      role: role === 'delivery_staff' ? 'delivery_partner' : role,
      destination: landing(roles, '/', auth.deliveryStatus),
    },
    { headers },
  )
}
