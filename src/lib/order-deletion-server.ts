import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'

export function hasRecentOrderDeletionAuth(request: Request) {
  // Call only after requireStaffRole has validated this exact bearer token.
  const token = /^Bearer ([^\s]+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!token) return false
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as {
      amr?: { method: string; timestamp: number }[]
    }
    const now = Date.now() / 1000
    return claims.amr?.some(a => ['password', 'oauth', 'otp'].includes(a.method) &&
      Number.isFinite(a.timestamp) && a.timestamp >= now - 600 && a.timestamp <= now + 30) === true
  } catch { return false }
}

export async function cleanOrderFiles(db: SupabaseClient, job?: string) {
  let query = db.from('order_file_cleanup').select('path').is('completed_at', null).limit(50)
  if (job) query = query.eq('request_id', job)
  const { data, error } = await query
  if (error) return
  for (const { path } of data ?? []) {
    try {
      if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/i.test(path)) throw Error('Unverified path')
      const referenced = await db.from('delivery_proofs').select('id').eq('photo_path', path).limit(1)
      if (referenced.error) throw Error('Reference lookup failed')
      if (referenced.data?.length) {
        await db.from('order_file_cleanup').update({ completed_at: new Date().toISOString(), last_error: 'Retained: shared proof' }).eq('path', path)
        continue
      }
      const removed = await db.storage.from('delivery-proofs').remove([path])
      if (removed.error) throw Error('Storage removal failed')
      await db.from('order_file_cleanup').update({ completed_at: new Date().toISOString(), last_error: null }).eq('path', path)
    } catch {
      await db.from('order_file_cleanup').update({ last_error: 'Cleanup failed; retry required' }).eq('path', path)
    }
  }
}

export async function runOrderDeletionBatch(db: SupabaseClient, job: string) {
  const result = await db.rpc('super_admin_run_order_deletion', { job })
  if (result.error) {
    // A failed RPC rolls back its whole batch. Leave transient failures resumable.
    const databaseFailure = /^[0-9A-Z]{5}$/.test(result.error.code ?? '') &&
      !['40001', '40P01', '55P03'].includes(result.error.code)
    if (databaseFailure || ['Unreviewed order dependency', 'Missing inventory variant', 'Forbidden'].includes(result.error.message)) {
      const failed = await db.from('order_deletion_jobs').update({
        status: 'failed', finished_at: new Date().toISOString(),
        error: ['Unreviewed order dependency', 'Missing inventory variant', 'Forbidden'].includes(result.error.message)
          ? result.error.message : 'Database operation failed. Contact support.',
      }).eq('id', job).eq('status', 'running').select('id,actor_id,mode,processed,reason').maybeSingle()
      if (failed.data) await db.from('order_deletion_audit').insert({
        request_id: job, actor_id: failed.data.actor_id, deletion_type: failed.data.mode,
        affected_count: failed.data.processed, result: 'failed', reason: failed.data.reason,
      })
    }
    throw new Error('Deletion batch could not complete. Review the job status before retrying.')
  }
  await cleanOrderFiles(db, job)
  const cleanup = await db.from('order_file_cleanup').select('path', { count: 'exact', head: true })
    .eq('request_id', job).is('completed_at', null)
  return { ...result.data, cleanupPending: cleanup.error ? null : cleanup.count }
}
