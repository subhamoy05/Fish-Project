import { createHash, timingSafeEqual } from 'node:crypto'
import { createSupabaseAdmin } from '@/lib/supabase-server'
import { cleanOrderFiles, runOrderDeletionBatch } from '@/lib/order-deletion-server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request: Request) {
  const secret = process.env.ORDER_DELETION_CRON_SECRET
  const supplied = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  const hash = (s: string) => createHash('sha256').update(s).digest()
  if (!secret || !supplied || !timingSafeEqual(hash(secret), hash(supplied))) return new Response(null, { status: 401 })
  const db = createSupabaseAdmin()
  if (!db) return new Response(null, { status: 503 })
  const jobs = await db.from('order_deletion_jobs').select('id').eq('status', 'running')
    .order('started_at').limit(3)
  if (jobs.error) return new Response(null, { status: 503 })
  let failures = 0
  for (const job of jobs.data ?? []) {
    try { await runOrderDeletionBatch(db, job.id) } catch { failures++ }
  }
  await cleanOrderFiles(db)
  await db.from('order_deletion_jobs').delete().eq('status', 'preview').lt('expires_at', new Date(Date.now() - 86400000).toISOString())
  return Response.json({ processedJobs: jobs.data?.length ?? 0, failures }, { status: failures ? 503 : 200 })
}
