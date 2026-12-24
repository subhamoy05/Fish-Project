import { timingSafeEqual, randomBytes, createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
type Job = { customer_id: string; proof_hash: string; objects: { bucket: string; path: string }[]; completed_at: string | null }
function authorized(request: Request) {
  const expected = process.env.ACCOUNT_ERASURE_CRON_SECRET
  const actual = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!expected || !actual) return false
  const a = createHash('sha256').update(expected).digest()
  const b = createHash('sha256').update(actual).digest()
  return timingSafeEqual(a, b)
}
export async function POST(request: Request) {
  if (!authorized(request)) return new Response(null, { status: 401 })
  const db = createSupabaseAdmin()
  if (!db) return new Response(null, { status: 503 })
  let failures = 0
  const reminders = await db.rpc('enqueue_customer_erasure_reminders')
  if (reminders.error) failures++
  const candidates = await db.from('profiles').select('id,account_status,deletion_reason')
    .or('and(account_status.eq.pending_deletion,scheduled_deletion_at.lte.' + new Date().toISOString() + '),account_status.eq.deleting')
    .neq('status', 'deleted').or('erasure_retry_at.is.null,erasure_retry_at.lte.' + new Date().toISOString())
    .order('scheduled_deletion_at').limit(25)
  if (candidates.error) failures++
  for (const p of candidates.data ?? []) {
    try {
      const existing = await db.from('customer_erasure_jobs').select('*').eq('customer_id', p.id).maybeSingle()
      if (existing.error) throw Error()
      let job = existing.data as Job | null
      if (!job) {
        const proof = createHash('sha256').update(randomBytes(32)).digest('hex')
        const prepared = await db.rpc('prepare_customer_erasure', { p_user: p.id, p_proof: proof,
          p_reason: p.deletion_reason ?? '', p_feedback: '' })
        if (prepared.error) throw Error()
        job = prepared.data as Job
      }
      if (job.completed_at) continue
      // The preparation transaction rechecks roles and the deadline while holding the profile lock.
      for (const object of job.objects) {
        if (!['customer-avatars', 'review-images'].includes(object.bucket) || !object.path || object.path.includes('..')) throw Error()
        const removed = await db.storage.from(object.bucket).remove([object.path])
        if (removed.error) throw Error()
      }
      // Recheck membership immediately before the irreversible Auth operation.
      const allowed = await db.rpc('customer_erasure_allowed', { p_user: job.customer_id })
      // Roles were removed by preparation. The locked identity must have no privileged membership.
      if (allowed.error) throw Error()
      const roles = await db.from('user_roles').select('role').eq('user_id', job.customer_id)
      const partner = await db.from('delivery_partners').select('id').eq('user_id', job.customer_id).limit(1)
      if (roles.error || partner.error || roles.data?.length || partner.data?.length) throw Error()
      const deleted = await db.auth.admin.deleteUser(job.customer_id)
      if (deleted.error) {
        const lookup = await db.auth.admin.getUserById(job.customer_id)
        if (!lookup.error || lookup.error.status !== 404) throw Error()
      }
      const completed = await db.rpc('complete_customer_erasure', { p_user: job.customer_id, p_proof: job.proof_hash })
      if (completed.error || !completed.data) throw Error()
    } catch {
      failures++
      await db.from('profiles').update({ erasure_retry_at: new Date(Date.now() + 15 * 60000).toISOString() })
        .eq('id', p.id).neq('account_status', 'active')
    }
  }
  if (process.env.RESEND_API_KEY && process.env.ACCOUNT_EMAIL_FROM && process.env.APP_ORIGIN) {
    const mail = await db.rpc('claim_customer_erasure_mail')
    if (mail.error) failures++
    for (const event of mail.data ?? []) {
      try {
        const subjects: Record<string, string> = {
          requested: 'Your RojFresh account is scheduled for deletion',
          reminder: 'Your RojFresh account has 24 hours remaining',
          restored: 'Your RojFresh account was restored',
          deleted: 'Your RojFresh account was permanently deleted',
        }
        const message: Record<string, string> = {
          requested: 'Your account will be deleted after 72 hours. Sign in to restore it before the deadline.',
          reminder: 'Your recovery window ends in 24 hours. Sign in to restore your account.',
          restored: 'Welcome back! Your account has been successfully restored.',
          deleted: 'Your account has been permanently deleted. Thank you for being part of RojFresh.',
        }
        const origin = new URL(process.env.APP_ORIGIN)
        if (origin.protocol !== 'https:') throw Error()
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST', signal: AbortSignal.timeout(10000),
          headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json',
            'Idempotency-Key': 'customer-erasure-' + event.id },
          body: JSON.stringify({ from: process.env.ACCOUNT_EMAIL_FROM, to: [event.email], subject: subjects[event.kind],
            text: message[event.kind] + (event.kind === 'requested' || event.kind === 'reminder'
              ? '\n' + new URL('/account/recover', origin).toString() : '') }),
        })
        if (!response.ok) throw Error()
        const saved = await db.from('customer_erasure_mail').update({ sent_at: new Date().toISOString(), email: null, lease_until: null }).eq('id', event.id)
        if (saved.error) throw Error()
      } catch { failures++ }
    }
  }
  return NextResponse.json({ ok: failures === 0, failures }, { status: failures ? 503 : 200 })
}
