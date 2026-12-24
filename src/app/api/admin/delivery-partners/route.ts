import { NextResponse } from 'next/server'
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
    const auth = await requireStaffRole(request)
    if (!auth.ok) return auth.response
    const { admin: supabase, user } = auth

    const body = (await request.json()) as {
      action?: 'resend' | 'create_partner' | 'assign_order' | 'edit_partner' | 'link_partner'
      email?: string

      capacity?: number | null
      active?: boolean
      name?: string
      phone?: string
      userId?: string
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
    const inviting =
      body.action === 'resend' ||
      (body.action === 'create_partner' && !body.userId)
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
    if (body.action === 'link_partner') {
      if (!body.deliveryPartnerId || !body.userId || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.userId))
        return NextResponse.json({ error: 'Partner and verified user ID are required.' }, { status: 400 })
      const { data: partner, error: partnerError } = await supabase.from('delivery_partners')
        .select('id,user_id,invite_email').eq('id', body.deliveryPartnerId).single()
      const { data: target, error: targetError } = await supabase.auth.admin.getUserById(body.userId)
      if (partnerError || targetError || !partner || !target.user?.email_confirmed_at || !target.user.email ||
          !partner.invite_email || partner.invite_email.toLowerCase() !== target.user.email.toLowerCase())
        return NextResponse.json({ error: 'The verified account email must match the partner invitation.' }, { status: 409 })
      const oldId = partner.user_id
      if (oldId && oldId !== body.userId) {
        const { data: old, error } = await supabase.auth.admin.getUserById(oldId)
        if (error || !old.user || old.user.email_confirmed_at)
          return NextResponse.json({ error: 'The current linked account is verified. Contact support before changing it.' }, { status: 409 })
      }
      const role = await supabase.from('user_roles').upsert(
        { user_id: body.userId, role: 'delivery_staff' }, { onConflict: 'user_id,role' })
      if (role.error) return NextResponse.json({ error: 'Could not assign delivery role.' }, { status: 409 })
      const change = supabase.from('delivery_partners').update({ user_id: body.userId }).eq('id', partner.id)
      const update = await (oldId ? change.eq('user_id', oldId) : change.is('user_id', null)).select('id').maybeSingle()
      if (update.error || !update.data)
        return NextResponse.json({ error: 'Partner changed or could not be linked. Refresh and retry.' }, { status: 409 })
      if (oldId && oldId !== body.userId) {
        const cleanup = await supabase.from('user_roles').delete().eq('user_id', oldId).eq('role', 'delivery_staff')
        if (cleanup.error) console.error('Previous delivery role cleanup failed', cleanup.error.code)
      }
      await writeAuditLog(supabase, user.id, 'partner.link', 'delivery_partners', partner.id, { userId: body.userId, previousUserId: oldId })
      return NextResponse.json({ message: 'Verified account linked. Sign in again to open the delivery panel.' })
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
          is_active: body.active === true,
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
    const email = body.email?.trim().toLowerCase()
    if (!email || body.action !== 'create_partner')
      return NextResponse.json(
        { error: 'Valid invitation action and email required.' },
        { status: 400 },
      )
    const result = body.userId
      ? await supabase.auth.admin.getUserById(body.userId)
      : await supabase.auth.admin.inviteUserByEmail(email, {
          redirectTo: origin + '/auth/accept-invite',
        })
    if (result.error && !body.userId) return inviteFailure(result.error)
    const prefix = body.userId
      ? 'No invitation requested. '
      : 'Supabase accepted the invitation, but setup is incomplete. '
    const identity = result.data.user
    if (
      !identity ||
      identity.email?.toLowerCase() !== email ||
      (body.userId && !identity.email_confirmed_at)
    )
      return NextResponse.json(
        {
          error:
            'Invitation failed. For an existing verified account enter its matching user ID and email.',
        },
        { status: 409 },
      )
    const userId = identity.id
    const role = await supabase
      .from('user_roles')
      .upsert(
        { user_id: userId, role: 'delivery_staff' },
        { onConflict: 'user_id,role' },
      )
    if (role.error)
      return NextResponse.json(
        { error: prefix + 'Unable to enable delivery staff role.' },
        { status: 400 },
      )
    const { data, error } = await supabase
      .from('delivery_partners')
      .insert({
        capacity: body.capacity,
        invite_email: email,
        invited_at: body.userId ? null : new Date().toISOString(),
        name: body.name.trim(),
        phone: body.phone!.trim(),
        user_id: userId,
        assigned_zone_ids: body.assignedZoneIds ?? [],
        is_active: true,
      })
      .select()
      .single()

    if (error)
      return NextResponse.json(
        {
          error:
            prefix +
            (error.code === '23505'
              ? 'Partner already exists. Check Partners.'
              : 'Partner record failed. Check database permissions and migrations.'),
        },
        { status: 409 },
      )
    await writeAuditLog(
      supabase,
      user.id,
      'partner.add',
      'delivery_partners',
      data.id,
      { userId },
    )
    return NextResponse.json({
      partner: data,
      message: body.userId
        ? 'Existing verified account linked. No invitation sent.'
        : 'Supabase accepted the invitation for ' +
          email +
          '. Check inbox and spam. Delivery is not confirmed.' +
          (/localhost|127\.0\.1/.test(origin)
            ? ' Local link only. Open on this computer.'
            : ''),
    })
  } catch {
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    )
  }
}
