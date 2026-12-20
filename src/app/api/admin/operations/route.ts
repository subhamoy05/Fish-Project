import { NextResponse } from 'next/server'
import {
  defaultOperatingSettings,
  defaultPaymentSettings,
  defaultWebsiteContent,
} from '../../../../lib/platform-defaults'
import {
  STAFF_ROLES,
  isMissingTableError,
  readBusinessSetting,
  requireStaffRole,
  writeAuditLog,
  writeBusinessSetting,
} from '../../../../lib/supabase-server'

export async function PATCH(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    kind: 'website_content' | 'operating_settings' | 'payment_settings' | 'review' | 'ticket' | 'refund' | 'payment' | 'notification'
    payload?: Record<string, unknown>
  }

  const p = body.payload ?? {}

  if (body.kind === 'website_content') {
    const current = await readBusinessSetting(auth.admin, 'website_content', defaultWebsiteContent)
    const next = { ...current, ...p }
    const { error } = await writeBusinessSetting(auth.admin, 'website_content', next, auth.user.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    await writeAuditLog(auth.admin, auth.user.id, 'website_content.updated', 'business_settings', null, { keys: Object.keys(p) })
    return NextResponse.json({ websiteContent: next })
  }

  if (body.kind === 'operating_settings') {
    const current = await readBusinessSetting(auth.admin, 'operating_settings', defaultOperatingSettings)
    const next = { ...current, ...p }
    const { error } = await writeBusinessSetting(auth.admin, 'operating_settings', next, auth.user.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    await writeAuditLog(auth.admin, auth.user.id, 'operating_settings.updated', 'business_settings', null, { keys: Object.keys(p) })
    return NextResponse.json({ operatingSettings: next })
  }

  if (body.kind === 'payment_settings') {
    const current = await readBusinessSetting(auth.admin, 'payment_settings', defaultPaymentSettings)
    const next = { ...current, ...p }
    const { error } = await writeBusinessSetting(auth.admin, 'payment_settings', next, auth.user.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    await writeAuditLog(auth.admin, auth.user.id, 'payment_settings.updated', 'business_settings', null, { keys: Object.keys(p) })
    return NextResponse.json({ paymentSettings: next })
  }

  if (body.kind === 'review') {
    const id = String(p.id ?? '')
    const { data, error } = await auth.admin
      .from('reviews')
      .update({ published: Boolean(p.published), verified: Boolean(p.verified ?? true) })
      .eq('id', id)
      .select('*')
      .single()
    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          { error: 'Reviews table requires migration 202612140003_production_hardening.sql.' },
          { status: 503 }
        )
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    await writeAuditLog(auth.admin, auth.user.id, 'review.moderated', 'reviews', id, { published: Boolean(p.published) })
    return NextResponse.json({ review: data })
  }

  if (body.kind === 'ticket') {
    const id = String(p.id ?? '')
    const { data, error } = await auth.admin
      .from('support_tickets')
      .update({ status: String(p.status ?? 'open'), priority: String(p.priority ?? 'normal'), updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    await writeAuditLog(auth.admin, auth.user.id, 'ticket.updated', 'support_tickets', id, p)
    return NextResponse.json({ ticket: data })
  }

  if (body.kind === 'refund') {
    const { data, error } = p.id
      ? await auth.admin
          .from('refunds')
          .update({ status: String(p.status ?? 'processing'), updated_at: new Date().toISOString() })
          .eq('id', String(p.id))
          .select('*')
          .single()
      : await auth.admin
          .from('refunds')
          .insert({
            order_id: String(p.orderId),
            payment_id: p.paymentId ? String(p.paymentId) : null,
            amount_paise: Math.max(1, Math.round(Number(p.amountPaise ?? 0))),
            reason: String(p.reason ?? 'Customer refund'),
            status: 'requested',
          })
          .select('*')
          .single()
    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          { error: 'Refunds table requires migration 202612140003_production_hardening.sql.' },
          { status: 503 }
        )
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    await writeAuditLog(auth.admin, auth.user.id, 'refund.updated', 'refunds', data.id, p)
    return NextResponse.json({ refund: data })
  }

  if (body.kind === 'notification') {
    const { data, error } = await auth.admin
      .from('notifications')
      .insert({
        customer_id: String(p.customerId),
        channel: String(p.channel ?? 'web'),
        template: String(p.template ?? 'admin_message'),
        payload: { title: String(p.title ?? 'RojFresh Update'), message: String(p.message ?? '') },
        status: 'sent',
        sent_at: new Date().toISOString(),
      })
      .select('*')
      .single()
    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          { error: 'Notifications table requires migration 202612140003_production_hardening.sql.' },
          { status: 503 }
        )
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    await writeAuditLog(auth.admin, auth.user.id, 'notification.sent', 'notifications', data.id, p)
    return NextResponse.json({ notification: data })
  }

  return NextResponse.json({ error: 'Unsupported operation.' }, { status: 400 })
}
