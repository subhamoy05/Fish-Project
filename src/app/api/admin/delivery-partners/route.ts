import { NextResponse } from 'next/server'
import { findDeliveryAccount, normalizeDeliveryEmail } from '@/lib/delivery-account'
import {
  writeAuditLog,
  requireStaffRole,
} from '../../../../lib/supabase-server'

function inviteFailure(error: {
  code?: string
  status?: number
  message: string
}) {
  const code = error.code
  const reason =
    error.status === 429 || code === 'over_email_send_rate_limit'
      ? 'Email rate limit reached. Wait before trying again.'
      : code === 'email_exists' ||
          code === 'user_already_exists' ||
          /already.*registered/i.test(error.message)
        ? 'Account already exists. Use its verified user ID and matching email, or resend from Partners if pending.'
        : code === 'email_address_not_authorized'
          ? 'Supabase only allows team addresses. Configure custom SMTP for rider emails.'
          : code === 'email_address_invalid'
            ? 'Check the recipient email address.'
            : 'Invitation could not be confirmed. Check Supabase Auth logs, SMTP and redirect settings before retrying.'
  return NextResponse.json(
    { error: reason + (code ? ' (' + code + ')' : '') },
    { status: error.status === 429 ? 429 : 400 },
  )
}

export async function GET(request: Request) {
  try {
    const auth = await requireStaffRole(request)
    if (!auth.ok) return auth.response
    const { admin: supabase } = auth

    const { data, error } = await supabase
      .from('delivery_partners')
      .select(
        'id, user_id, name, phone, capacity, assigned_zone_ids, is_active, created_at',
      )
      .order('created_at', { ascending: false })

    if (error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ partners: data ?? [] })
  } catch {
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    )
  }
}

export async function POST(request: Request) {
  try {
    if (request.headers.get('sec-fetch-site') === 'cross-site' ||
      !request.headers.get('content-type')?.startsWith('application/json'))
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 })
    const auth = await requireStaffRole(request)
    if (!auth.ok) return auth.response
    const { admin: supabase, user } = auth

    const body = (await request.json()) as {
      action?: 'resend' | 'create_partner' | 'assign_order' | 'edit_partner' | 'reactivate' | 'suspend' | 'link_identity'
      email?: string

      capacity?: number | null
      active?: boolean
      name?: string
      phone?: string
      confirmed?: boolean
      assignedZoneIds?: string[]
      orderId?: string
      deliveryPartnerId?: string
    }

    if (body.action === 'assign_order') {
      if (!body.orderId || !body.deliveryPartnerId) {
        return NextResponse.json(
          { error: 'orderId and deliveryPartnerId are required.' },
          { status: 400 },
        )
      }

      const { error } = await supabase.rpc('stop_action', {
        actor: user.id,
        op: 'assign',
        args: { order: body.orderId, partner: body.deliveryPartnerId },
      })
      if (error)
        return NextResponse.json(
          { error: 'Assignment failed. Check order status and partner zone.' },
          { status: 409 },
        )
      return NextResponse.json({ ok: true })
    }

    const origin =
      process.env.APP_ORIGIN?.trim().replace(/\/+$/, '') ||
      (process.env.NODE_ENV === 'development' &&
      /^https?:\/\/(localhost|127\.0\.1)(:\d+)?$/.test(
        new URL(request.url).origin,
      )
        ? new URL(request.url).origin
        : '')
    const inviting = body.action === 'resend'
    let trusted = false
    try {
      const url = new URL(origin)
      trusted =
        url.origin === origin &&
        (process.env.NODE_ENV === 'development'
          ? ['http:', 'https:'].includes(url.protocol)
          : url.protocol === 'https:' &&
            !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    } catch {
      /* fail closed for invalid server configuration */
    }
    if (inviting && !trusted)
      return NextResponse.json(
        {
          error:
            'Invitation not sent. Configure APP_ORIGIN with the storefront URL and restart the server.',
        },
        { status: 503 },
      )
    if (body.action === 'resend') {
      const { data: p } = await supabase
        .from('delivery_partners')
        .select('invite_email,user_id,invited_at')
        .eq('id', body.deliveryPartnerId)
        .eq('is_active', true)
        .single()
      if (
        !p?.invited_at ||
        !p.invite_email ||
        Date.parse(p.invited_at) > Date.now() - 60000
      )
        return NextResponse.json(
          { error: 'Check invitation and wait one minute.' },
          { status: 409 },
        )
      const {
        data: { user: target },
      } = await supabase.auth.admin.getUserById(p.user_id)
      if (
        !target ||
        target.email !== p.invite_email ||
        target.email_confirmed_at
      )
        return NextResponse.json(
          { error: 'Invitation no longer pending.' },
          { status: 409 },
        )
      const resent = await supabase.auth.admin.inviteUserByEmail(
        p.invite_email,
        { redirectTo: origin + '/auth/accept-invite' },
      )
      if (resent.error) return inviteFailure(resent.error)
      if (resent.data.user.id !== target.id)
        return NextResponse.json(
          { error: 'Provider declined resend.' },
          { status: 409 },
        )
      const saved = await supabase
        .from('delivery_partners')
        .update({ invited_at: new Date().toISOString() })
        .eq('id', body.deliveryPartnerId)
      if (saved.error)
        return NextResponse.json(
          { error: 'Sent but timestamp unavailable.' },
          { status: 500 },
        )
      await writeAuditLog(
        supabase,
        user.id,
        'partner.resend',
        'delivery_partners',
        body.deliveryPartnerId ?? null,
      )
      return NextResponse.json({ ok: true })
    }
    if (body.action === 'link_identity') {
      const email = normalizeDeliveryEmail(body.email)
      if (!email || !body.deliveryPartnerId || body.confirmed !== true)
        return NextResponse.json({ error: 'Confirm the partner and verified account.' }, { status: 400 })
      const found = await findDeliveryAccount(supabase, email)
      if (!found.user?.email_confirmed_at)
        return NextResponse.json({ error: 'A verified Auth account is required.' }, { status: 409 })
      const result = await supabase.rpc('link_delivery_identity', {
        actor: user.id, partner_id: body.deliveryPartnerId, identity_id: found.user.id,
      })
      if (result.error) return NextResponse.json({ error: 'Link rejected. Check the partner, account and suspension status.' }, { status: 409 })
      await writeAuditLog(supabase, user.id, 'partner.link', 'delivery_partners', body.deliveryPartnerId, { userId: found.user.id })
      return NextResponse.json({ message: 'Existing account linked.' })
    }
    if (body.action === 'suspend' || (body.action === 'reactivate' && body.deliveryPartnerId && !body.email)) {
      if (!body.deliveryPartnerId) return NextResponse.json({ error: 'Partner required.' }, { status: 400 })
      const active = body.action === 'reactivate'
      const result = await supabase.from('delivery_partners').update({ is_active: active, available: false })
        .eq('id', body.deliveryPartnerId).eq('is_active', !active).select('id').maybeSingle()
      if (result.error || !result.data) return NextResponse.json({ error: 'Partner changed. Refresh and retry.' }, { status: 409 })
      await writeAuditLog(supabase, user.id, 'partner.' + body.action, 'delivery_partners', body.deliveryPartnerId)
      return NextResponse.json({ ok: true })
    }
    if (body.action === 'reactivate') {
      const email = normalizeDeliveryEmail(body.email)
      if (!email) return NextResponse.json({ error: 'Valid email required.' }, { status: 400 })
      const { state, partner, user: account } = await findDeliveryAccount(supabase, email)
      if (!['suspended', 'access_missing'].includes(state) || !partner || partner.id !== body.deliveryPartnerId ||
          (account && partner.user_id !== account.id))
        return NextResponse.json({ error: 'Partner status changed. Search again.' }, { status: 409 })
      if (account && partner.user_id === account.id) {
        const role = await supabase.from('user_roles').upsert(
          { user_id: account.id, role: 'delivery_staff' }, { onConflict: 'user_id,role' })
        if (role.error) return NextResponse.json({ error: 'Could not restore delivery access.' }, { status: 409 })
      }
      if (state === 'suspended') {
        const update = await supabase.from('delivery_partners').update({ is_active: true })
          .eq('id', partner.id).eq('is_active', false).select('id').maybeSingle()
        if (update.error || !update.data) return NextResponse.json({ error: 'Partner changed. Refresh and retry.' }, { status: 409 })
      }
      await writeAuditLog(supabase, user.id, 'partner.reactivate', 'delivery_partners', partner.id)
      return NextResponse.json({ message: 'Delivery account reactivated.' })
    }
    if (!body.name?.trim() || !/^\+?[\d -]{10,16}$/.test(body.phone ?? '')) {
      return NextResponse.json(
        { error: 'name and phone are required.' },
        { status: 400 },
      )
    }

    if (body.action === 'edit_partner') {
      const { error } = await supabase
        .from('delivery_partners')
        .update({
          capacity: body.capacity,
          name: body.name.trim(),
          phone: body.phone,
          assigned_zone_ids: body.assignedZoneIds ?? [],
        })
        .eq('id', body.deliveryPartnerId)
        .select('id')
        .single()
      if (!error)
        await writeAuditLog(
          supabase,
          user.id,
          'partner.edit',
          'delivery_partners',
          body.deliveryPartnerId ?? null,
          {
            active: body.active,
            reason: 'Partner availability and area update',
          },
        )
      return NextResponse.json(
        error ? { error: 'Unable to update partner.' } : { ok: true },
        { status: error ? 400 : 200 },
      )
    }
    const email = normalizeDeliveryEmail(body.email)
    if (!email || body.action !== 'create_partner')
      return NextResponse.json({ error: 'Valid email and invitation action required.' }, { status: 400 })
    const found = await findDeliveryAccount(supabase, email)
    if (found.partner)
      return NextResponse.json({ error: 'Delivery partner already exists. Search again for available actions.' }, { status: 409 })
    if (found.state === 'existing' && body.confirmed !== true)
      return NextResponse.json({ error: 'Confirm linking the existing account.' }, { status: 409 })
    let identity = found.user
    let invited = false
    if (found.state === 'new' || found.state === 'unverified') {
      if (!trusted) return NextResponse.json({ error: 'Configure APP_ORIGIN before sending invitations.' }, { status: 503 })
      const result = await supabase.auth.admin.inviteUserByEmail(email, { redirectTo: origin + '/auth/accept-invite' })
      if (result.error) return inviteFailure(result.error)
      identity = result.data.user
      invited = true
    }
    if (!identity || identity.email?.toLowerCase() !== email || (!invited && !identity.email_confirmed_at))
      return NextResponse.json({ error: 'Account changed. Search again.' }, { status: 409 })
    const { data: partner, error: insertError } = await supabase.from('delivery_partners').insert({
      capacity: body.capacity, invite_email: email, invited_at: invited ? new Date().toISOString() : null,
      name: body.name.trim(), phone: body.phone!.trim(), user_id: identity.id,
      assigned_zone_ids: body.assignedZoneIds ?? [], is_active: true,
    }).select('id').single()
    if (insertError || !partner)
      return NextResponse.json({ error: insertError?.code === '23505'
        ? 'Delivery partner already exists. Search again.'
        : invited ? 'Invitation sent but partner setup failed. Search again before retrying.'
          : 'Could not create delivery partner.' }, { status: 409 })
    const role = await supabase.from('user_roles').upsert(
      { user_id: identity.id, role: 'delivery_staff' }, { onConflict: 'user_id,role' })
    if (role.error) {
      await supabase.from('delivery_partners').update({ is_active: false }).eq('id', partner.id)
      return NextResponse.json({ error: 'Partner suspended because delivery access could not be assigned. Reactivate to retry.' }, { status: 409 })
    }
    await writeAuditLog(supabase, user.id, invited ? 'partner.invite' : 'partner.link', 'delivery_partners', partner.id, { userId: identity.id })
    return NextResponse.json({ partner, message: invited ? 'Invitation sent. The partner can create a password from the email.' : 'Existing account linked. No invitation sent.' })
  } catch {
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    )
  }
}
