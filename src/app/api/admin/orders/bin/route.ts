import { requireStaffRole } from '@/lib/supabase-server'

export async function POST(request: Request) {
  const auth = await requireStaffRole(request)
  if (!auth.ok) return auth.response
  const { ids, action, confirmation } = (await request.json().catch(() => null)) ?? {}
  if (
    !['delete', 'restore', 'purge'].includes(action) ||
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 50 ||
    ids.some((id) => typeof id !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) ||
    new Set(ids).size !== ids.length ||
    (action === 'purge' && (ids.length !== 1 || confirmation !== 'DELETE'))
  )
    return Response.json({ error: 'Invalid order selection or confirmation.' }, { status: 400 })
  if ((action === 'purge' || (action === 'delete' && ids.length > 1)) && !auth.roles.includes('super_admin'))
    return Response.json({ error: 'Super Admin access required.' }, { status: 403 })
  const { data, error } = await auth.admin.rpc('manage_order_bin', {
    p_actor: auth.user.id,
    p_ids: ids,
    p_action: action,
    p_confirmation: action === 'purge' ? confirmation : null,
  })
  if (error || data !== ids.length) {
    const messages: Record<string, string> = {
      'Dependent records': 'Linked records prevent permanent deletion.',
      'Retention hold': 'This order is protected by retention rules.',
      'Order changed': 'An order changed. Refresh and try again.',
      'Order is not eligible': 'Check order, payment and refund status before deleting.',
      Forbidden: 'You no longer have permission.',
    }
    return Response.json(
      { error: messages[error?.message ?? ''] ?? 'Could not update orders. Refresh before retrying.' },
      { status: 409 },
    )
  }
  return Response.json({ count: data })
}
