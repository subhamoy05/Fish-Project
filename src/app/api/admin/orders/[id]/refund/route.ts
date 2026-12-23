import { NextResponse } from 'next/server'
import { requireStaffRole, writeAuditLog } from '@/lib/supabase-server'
import { revealRefundDestination } from '@/lib/refund-destination'

type Context = { params: Promise<{ id: string }> }
const headers = { 'Cache-Control': 'private, no-store' }
export async function GET(request: Request, context: Context) {
  const auth = await requireStaffRole(request)
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const [refunds, tickets, audit, payments] = await Promise.all([
    auth.admin.from('refund_transactions').select('id,refund_amount_paise,refund_status,method,destination_mask,provider_refund_id,completed_at,review_reason')
      .eq('order_id', id).order('created_at', { ascending: false }),
    auth.admin.from('support_tickets').select('id,subject,description,status').eq('order_id', id).eq('category','cancellation_request'),
    auth.admin.from('audit_logs').select('action,created_at,metadata').eq('entity_id', id).like('action','refund.%').order('created_at', { ascending: false }),
    auth.admin.from('payments').select('provider,status,amount_paise').eq('order_id', id),
  ])
  if (refunds.error || tickets.error || audit.error || payments.error) return NextResponse.json({ error: 'Unable to load review.' }, { status: 503, headers })
  return NextResponse.json({ refunds: refunds.data, tickets: tickets.data, audit: audit.data, payments: payments.data }, { headers })
}
export async function PATCH(request: Request, context: Context) {
  const auth = await requireStaffRole(request)
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await request.json().catch(() => null) as {
    action?: string; amount?: number; method?: string; reference?: string; reason?: string;
    confirmation?: string; key?: string
  } | null
  if (!body || !body.action || !['request','review','approve','process','complete','reject','fail','reveal','reject_request'].includes(body.action))
    return NextResponse.json({ error: 'Invalid action.' }, { status: 400 })
  if (body.action === 'reveal') {
    const { data } = await auth.admin.from('refund_transactions').select('destination_ciphertext,refund_status')
      .eq('order_id', id).eq('id', body.key ?? '').maybeSingle()
    if (!data?.destination_ciphertext || !['approved','processing'].includes(data.refund_status))
      return NextResponse.json({ error: 'Destination unavailable.' }, { status: 404, headers })
    try {
      const destination = revealRefundDestination(data.destination_ciphertext)
      await writeAuditLog(auth.admin, auth.user.id, 'refund.destination.view', 'orders', id, { refund_id: body.key })
      return NextResponse.json({ destination }, { headers })
    } catch {
      return NextResponse.json({ error: 'Destination unavailable.' }, { status: 503, headers })
    }
  }
  if (body.action === 'reject_request') {
    if (!body.key || !body.reason?.trim()) return NextResponse.json({ error: 'Reason required.' }, { status: 400 })
    const { data, error } = await auth.admin.from('support_tickets').update({ status: 'rejected', updated_at: new Date().toISOString() })
      .eq('id', body.key).eq('order_id', id).eq('category', 'cancellation_request').eq('status', 'open').select('id').maybeSingle()
    if (error || !data) return NextResponse.json({ error: 'Request unavailable.' }, { status: 409 })
    await writeAuditLog(auth.admin, auth.user.id, 'cancellation.request.rejected', 'orders', id, { reason: body.reason.slice(0, 500), ticket_id: body.key })
    return NextResponse.json({ ok: true }, { headers })
  }
  if (body.action === 'request' && (!Number.isSafeInteger(body.amount) || !body.key))
    return NextResponse.json({ error: 'Valid amount and request key required.' }, { status: 400 })
  if (body.method && !['original','upi','bank'].includes(body.method))
    return NextResponse.json({ error: 'Invalid method.' }, { status: 400 })
  const { data, error } = await auth.admin.rpc('manage_refund', {
    p_order: id, p_actor: auth.user.id, p_action: body.action, p_amount: body.amount ?? null,
    p_method: body.method ?? null, p_ciphertext: null, p_mask: null,
    p_reference: body.reference?.trim().slice(0, 150) ?? null, p_reason: body.reason?.trim().slice(0, 500) ?? null,
    p_confirmation: body.confirmation ?? null, p_key: body.key ?? null,
  })
  if (error) return NextResponse.json({ error: 'Refund action denied. Check payment, status, amount and confirmation.' }, { status: 409, headers })
  return NextResponse.json({ result: data }, { headers })
}
