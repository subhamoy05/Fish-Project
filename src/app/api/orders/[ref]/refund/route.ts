import { NextResponse } from 'next/server'
import { requireAuthUser } from '@/lib/supabase-server'
import { protectRefundDestination } from '@/lib/refund-destination'

const headers = { 'Cache-Control': 'private, no-store' }
type Context = { params: Promise<{ ref: string }> }
async function authorize(request: Request, context: Context) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return { response: auth.response } as const
  const { ref } = await context.params
  const { data: order } = await auth.admin.from('orders').select('id')
    .eq('reference', ref).eq('customer_id', auth.user.id).maybeSingle()
  if (!order) return { response: NextResponse.json({ error: 'Order not found.' }, { status: 404 }) } as const
  return { auth, order } as const
}
export async function GET(request: Request, context: Context) {
  const result = await authorize(request, context)
  if ('response' in result) return result.response
  const { data, error } = await result.auth.admin.from('refund_transactions')
    .select('id,refund_amount_paise,refund_status,method,destination_mask,destination_ciphertext,provider_refund_id,completed_at')
    .eq('order_id', result.order.id).order('created_at', { ascending: false })
  if (error) return NextResponse.json({ error: 'Unable to load refunds.' }, { status: 503, headers })
  return NextResponse.json({ refunds: (data ?? []).map(({ destination_ciphertext, ...row }) => ({
    ...row, destinationRequired: row.refund_status === 'approved' && ['upi','bank'].includes(row.method) && !destination_ciphertext,
  })) }, { headers })
}
export async function POST(request: Request, context: Context) {
  const result = await authorize(request, context)
  if ('response' in result) return result.response
  const body = await request.json().catch(() => null) as { id?: string; method?: string; fields?: Record<string, unknown> } | null
  if (!body?.id || !body.method || !body.fields) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  try {
    const protectedData = protectRefundDestination(body.method, body.fields)
    const { error } = await result.auth.admin.rpc('save_refund_destination', {
      p_order: result.order.id, p_customer: result.auth.user.id, p_tx: body.id,
      p_method: body.method, p_cipher: protectedData.ciphertext, p_mask: protectedData.mask,
    })
    if (error) return NextResponse.json({ error: 'Destination is not available for this refund.' }, { status: 409, headers })
    return NextResponse.json({ ok: true }, { headers })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid destination.' }, { status: 400, headers })
  }
}
