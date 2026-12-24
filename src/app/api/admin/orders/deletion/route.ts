import { requireStaffRole } from '@/lib/supabase-server'
import { hasRecentOrderDeletionAuth, runOrderDeletionBatch } from '@/lib/order-deletion-server'
import { validOrderFilters } from '@/lib/order-deletion-filters'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const reply = (body: object, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
const messages: Record<string, string> = {
  Forbidden: 'You do not have permission to delete orders.',
  'Unreviewed order dependency': 'The database contains an unreviewed dependency. Contact support.',
  'Selection empty, changed or too large': 'No matching orders, selection changed, or selection exceeds 100,000 orders.',
  'Invalid selection': 'Choose an explicit order selection.',
  'Invalid filters': 'Check the order filters.',
  'Invalid date range': 'Check the date range.',
  'Preview expired': 'Preview expired. Review the selection again.',
  'Job not found': 'Deletion request not found.',
}

export async function GET(request: Request) {
  const auth = await requireStaffRole(request, ['super_admin'])
  if (!auth.ok) return auth.response
  const params = new URL(request.url).searchParams
  const id = params.get('job')
  if (!id) {
    const stats = await auth.admin.rpc('super_admin_order_deletion_stats', { actor: auth.user.id })
    const running = await auth.admin.from('order_deletion_jobs').select('id,status,processed,total,mode,error')
      .eq('actor_id', auth.user.id).in('status', ['running','completed','stale','failed']).order('created_at', { ascending: false }).limit(10)
    if (stats.error || running.error) return reply({ error: 'Unable to load order statistics.' }, 503)
    return reply({ stats: stats.data, running: running.data })
  }
  if (!uuid.test(id)) return reply({ error: 'Invalid request ID.' }, 400)
  const job = await auth.admin.from('order_deletion_jobs').select('id,status,processed,total,mode,impact,error,expires_at')
    .eq('id', id).eq('actor_id', auth.user.id).maybeSingle()
  if (job.error || !job.data) return reply({ error: 'Deletion request not found.' }, 404)
  if (params.get('export') === '1') {
    // Stream a snapshot of the selected order IDs, in stable pages, before deletion.
    if (job.data.status !== 'preview') return reply({ error: 'Export is available before deletion starts.' }, 409)
    const db = auth.admin
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder()
        const csv = (value: unknown) => '"' + String(value ?? '').replaceAll('"', '""').replace(/^[=+@-]/, "'$&") + '"'
        controller.enqueue(encoder.encode('Order,Status,Payment,Created,Total paise\n'))
        try {
          for (let offset = 0; offset < job.data!.total; offset += 250) {
            const targets = await db.from('order_deletion_targets').select('order_id').eq('job_id', id)
              .order('order_id').range(offset, offset + 249)
            if (targets.error) throw Error()
            const orders = await db.from('orders').select('reference,status,payment_status,created_at,total_paise')
              .in('id', (targets.data ?? []).map(t => t.order_id))
            if (orders.error) throw Error()
            controller.enqueue(encoder.encode((orders.data ?? []).map(o =>
              [o.reference, o.status, o.payment_status, o.created_at, o.total_paise].map(csv).join(',') + '\n').join('')))
          }
          controller.close()
        } catch { controller.error(Error('Export failed')) }
      },
    })
    return new Response(stream, { headers: { 'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="order-deletion-preview.csv"', 'Cache-Control': 'no-store' } })
  }
  return reply(job.data)
}

export async function POST(request: Request) {
  const auth = await requireStaffRole(request, ['super_admin'])
  if (!auth.ok) return auth.response
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return reply({ error: 'Invalid request.' }, 400)
  if (body.action === 'preview') {
    const { mode, ids, filters, reason } = body
    if (!['ids', 'filter', 'all'].includes(mode) ||
      (mode === 'ids' && (!Array.isArray(ids) || ids.length < 1 || ids.length > 1000 ||
        ids.some((id: unknown) => typeof id !== 'string' || !uuid.test(id)) || new Set(ids).size !== ids.length)) ||
      (mode !== 'ids' && ids?.length) ||
      (mode === 'filter' && (!validOrderFilters(filters) || !Object.keys(filters).length)) ||
      (mode !== 'filter' && filters && Object.keys(filters).length) ||
      (reason != null && (typeof reason !== 'string' || reason.length > 250)))
      return reply({ error: 'Choose an explicit, valid order selection.' }, 400)
    const result = await auth.admin.rpc('super_admin_preview_order_deletion', {
      actor: auth.user.id, target_mode: mode, ids: mode === 'ids' ? ids : [],
      filters: mode === 'filter' ? filters : {}, reason_input: reason ?? null,
    })
    if (result.error) return reply({ error: messages[result.error.message] ?? 'Unable to prepare deletion preview. Check filters and database configuration.' }, 409)
    return reply(result.data)
  }
  if (body.action === 'membership') {
    if (typeof body.job !== 'string' || !uuid.test(body.job) || !Array.isArray(body.ids) ||
      body.ids.length > 100 || body.ids.some((id: unknown) => typeof id !== 'string' || !uuid.test(id)))
      return reply({ error: 'Invalid selection.' }, 400)
    const job = await auth.admin.from('order_deletion_jobs').select('id').eq('id', body.job)
      .eq('actor_id', auth.user.id).eq('status', 'preview').maybeSingle()
    if (job.error || !job.data) return reply({ error: 'Selection expired.' }, 409)
    if (!body.ids.length) return reply({ ids: [] })
    const targets = await auth.admin.from('order_deletion_targets').select('order_id')
      .eq('job_id', body.job).in('order_id', body.ids)
    if (targets.error) return reply({ error: 'Selection unavailable.' }, 503)
    return reply({ ids: (targets.data ?? []).map(t => t.order_id) })
  }
  if (!['start','run'].includes(body.action) || typeof body.job !== 'string' || !uuid.test(body.job))
    return reply({ error: 'Invalid deletion request.' }, 400)
  const owned = await auth.admin.from('order_deletion_jobs').select('id,mode,status')
    .eq('id', body.job).eq('actor_id', auth.user.id).maybeSingle()
  if (owned.error || !owned.data) return reply({ error: 'Deletion request not found.' }, 404)
  if (body.action === 'start') {
    const recent = hasRecentOrderDeletionAuth(request)
    if (owned.data.mode === 'all' && !recent)
      return reply({ error: 'Recent sign-in required for deleting all orders.', code: 'reauth_required' }, 403)
    const result = await auth.admin.rpc('super_admin_start_order_deletion', {
      actor: auth.user.id, job: body.job, confirmation: body.confirmation, recent_auth: recent,
    })
    if (result.error) return reply({ error: messages[result.error.message] ?? 'Confirmation or preview is invalid.' }, 409)
    return reply(result.data)
  }
  try { return reply(await runOrderDeletionBatch(auth.admin, body.job)) }
  catch (error) { return reply({ error: error instanceof Error ? error.message : 'Deletion failed.' }, 503) }
}
