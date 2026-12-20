import { NextResponse } from 'next/server'
import { normalizeIndianMobile } from '../../../../business'
import {
  landing, isMissingColumnError,
  isMissingTableError,
  requireAuthUser,
  writeAuditLog,
} from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const nowIso = new Date().toISOString()

  const [profileRes, addressesRes, ticketsRes, notifRes, couponsRes, wishlistRes] = await Promise.all([
    auth.admin.from('profiles').select('*').eq('id', auth.user.id).maybeSingle(),
    auth.admin
      .from('customer_addresses')
      .select('*, service_areas(id,name,pin,city,state)')
      .eq('customer_id', auth.user.id)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false }),
    auth.admin.from('support_tickets').select('*').eq('customer_id', auth.user.id).order('created_at', { ascending: false }),
    auth.admin.from('notifications').select('*').eq('customer_id', auth.user.id).order('created_at', { ascending: false }).limit(30),
    auth.admin
      .from('coupons')
      .select('id,code,discount_percent,discount_paise,minimum_order_paise,max_redemptions,redeemed_count,starts_at,ends_at,active')
      .eq('active', true)
      .or(`starts_at.is.null,starts_at.lte.${nowIso}`)
      .or(`ends_at.is.null,ends_at.gte.${nowIso}`)
      .order('created_at', { ascending: false }),
    auth.admin.from('wishlist_items').select('product_id').eq('customer_id', auth.user.id),
  ])

  const notifications =
    notifRes.error && isMissingTableError(notifRes.error) ? [] : notifRes.data ?? []
  const coupons =
    couponsRes.error && isMissingTableError(couponsRes.error) ? [] : couponsRes.data ?? []
  const wishlistProductIds =
    wishlistRes.error && isMissingTableError(wishlistRes.error)
      ? []
      : (wishlistRes.data ?? []).map(w => w.product_id as string)

  const providers = (auth.user.identities ?? []).map(id => id.provider)
  if (auth.user.app_metadata?.provider && !providers.includes(String(auth.user.app_metadata.provider))) {
    providers.push(String(auth.user.app_metadata.provider))
  }

  return NextResponse.json(
    {
      destination: landing(auth.roles,new URL(request.url).searchParams.get('next')??'/'),
      user: {
        id: auth.user.id,
        email: auth.user.email ?? '',
        phone: auth.user.phone ?? '',
        emailConfirmedAt: auth.user.email_confirmed_at ?? null,
        phoneConfirmedAt: auth.user.phone_confirmed_at ?? null,
        providers,
        createdAt: auth.user.created_at,
      },
      roles: auth.roles,
      profile: profileRes.data ?? {
        id: auth.user.id,
        full_name: '',
        email: auth.user.email ?? '',
        mobile_e164: auth.user.phone ?? '',
        preferred_language: 'en',
        status: 'active',
        avatar_url: null,
        terms_accepted_at: null,
        privacy_accepted_at: null,
        profile_completed_at: null,
        deletion_requested_at: null,
        marketing_opt_in: false,
        sms_opt_in: true,
        whatsapp_opt_in: true,
        email_opt_in: true,
      },
      addresses: addressesRes.data ?? [],
      tickets: ticketsRes.data ?? [],
      notifications,
      coupons,
      wishlistProductIds,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}

export async function PATCH(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    action?: 'update_profile' | 'mark_notifications_read' | 'request_deletion'
    fullName?: string
    mobile?: string
    email?: string
    preferredLanguage?: 'en' | 'bn' | 'hi'
    avatarUrl?: string | null
    acceptTerms?: boolean
    marketingOptIn?: boolean
    smsOptIn?: boolean
    whatsappOptIn?: boolean
    emailOptIn?: boolean
    notificationId?: string
    deletionReason?: string
  }

  if (body.action === 'mark_notifications_read') {
    const nowIso = new Date().toISOString()
    let query = auth.admin
      .from('notifications')
      .update({ read_at: nowIso })
      .eq('customer_id', auth.user.id)
      .is('read_at', null)
    if (body.notificationId) {
      query = query.eq('id', body.notificationId)
    }
    const { error } = await query
    if (error && !isMissingTableError(error) && !isMissingColumnError(error)) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    return NextResponse.json({ ok: true })
  }

  if (body.action === 'request_deletion') {
    const reason = String(body.deletionReason ?? '').trim().slice(0, 500)
    const nowIso = new Date().toISOString()
    const { data, error } = await auth.admin
      .from('profiles')
      .update({
        status: 'deletion_requested',
        deletion_requested_at: nowIso,
        deletion_reason: reason || 'Customer requested account deletion',
        updated_at: nowIso,
      })
      .eq('id', auth.user.id)
      .select('*')
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    await writeAuditLog(auth.admin, auth.user.id, 'customer.deletion_requested', 'profiles', auth.user.id, {
      reason: reason || 'Customer requested account deletion',
    })
    return NextResponse.json({ profile: data })
  }

  const { data: currentProfile } = await auth.admin
    .from('profiles')
    .select('*')
    .eq('id', auth.user.id)
    .maybeSingle()

  if (currentProfile?.status === 'suspended') {
    return NextResponse.json(
      { error: 'Your account is currently suspended. Please contact customer support.' },
      { status: 403 }
    )
  }

  const nowIso = new Date().toISOString()
  const updates: Record<string, unknown> = {
    id: auth.user.id,
    updated_at: nowIso,
  }

  if (typeof body.fullName === 'string') {
    const trimmed = body.fullName.trim()
    if (!trimmed) {
      return NextResponse.json({ error: 'Full name cannot be empty.' }, { status: 400 })
    }
    updates.full_name = trimmed
  }

  if (typeof body.mobile === 'string' && body.mobile.trim()) {
    const normalized = normalizeIndianMobile(body.mobile)
    if (!normalized) {
      return NextResponse.json({ error: 'Enter a valid 10-digit Indian mobile number.' }, { status: 400 })
    }

    // Prevent duplicate customer profiles with the same mobile number
    const { data: conflict } = await auth.admin
      .from('profiles')
      .select('id')
      .eq('mobile_e164', normalized)
      .neq('id', auth.user.id)
      .maybeSingle()

    if (conflict) {
      return NextResponse.json(
        {
          error:
            'This mobile number is already linked to another RojFresh account. Please sign in with your mobile number instead.',
        },
        { status: 409 }
      )
    }

    updates.mobile_e164 = normalized
    if (auth.user.phone === normalized && auth.user.phone_confirmed_at) {
      updates.mobile_verified_at = auth.user.phone_confirmed_at
    }
  }

  if (typeof body.email === 'string') {
    const cleanEmail = body.email.trim().toLowerCase()
    updates.email = cleanEmail || null
  } else if (auth.user.email && !currentProfile?.email) {
    updates.email = auth.user.email.toLowerCase()
  }

  if (body.preferredLanguage && ['en', 'bn', 'hi'].includes(body.preferredLanguage)) {
    updates.preferred_language = body.preferredLanguage
  }

  if (body.avatarUrl !== undefined) {
    updates.avatar_url = body.avatarUrl || null
  }

  if (body.acceptTerms) {
    updates.terms_accepted_at = currentProfile?.terms_accepted_at ?? nowIso
    updates.privacy_accepted_at = currentProfile?.privacy_accepted_at ?? nowIso
  }

  if (typeof body.marketingOptIn === 'boolean') updates.marketing_opt_in = body.marketingOptIn
  if (typeof body.smsOptIn === 'boolean') updates.sms_opt_in = body.smsOptIn
  if (typeof body.whatsappOptIn === 'boolean') updates.whatsapp_opt_in = body.whatsappOptIn
  if (typeof body.emailOptIn === 'boolean') updates.email_opt_in = body.emailOptIn

  const finalName = (updates.full_name as string | undefined) ?? currentProfile?.full_name
  const finalMobile = (updates.mobile_e164 as string | undefined) ?? currentProfile?.mobile_e164
  const finalTerms = (updates.terms_accepted_at as string | undefined) ?? currentProfile?.terms_accepted_at
  if (finalName && finalMobile && finalTerms && !currentProfile?.profile_completed_at) {
    updates.profile_completed_at = nowIso
  }

  let res = await auth.admin.from('profiles').upsert(updates, { onConflict: 'id' }).select('*').single()

  if (res.error && isMissingColumnError(res.error)) {
    // Graceful fallback if migration 0007 is not yet applied
    const minimalUpdates: Record<string, unknown> = {
      id: auth.user.id,
      updated_at: nowIso,
    }
    if (updates.full_name) minimalUpdates.full_name = updates.full_name
    if (updates.mobile_e164) minimalUpdates.mobile_e164 = updates.mobile_e164
    if (updates.preferred_language) minimalUpdates.preferred_language = updates.preferred_language
    res = await auth.admin.from('profiles').upsert(minimalUpdates, { onConflict: 'id' }).select('*').single()
  }

  if (res.error) {
    return NextResponse.json({ error: res.error.message }, { status: 500 })
  }

  return NextResponse.json({ profile: res.data })
}

export async function POST(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    type: 'review' | 'ticket'
    productId?: string
    orderId?: string
    rating?: number
    body?: string
    subject?: string
    description?: string
    category?: string
  }

  if (body.type === 'review') {
    const rating = Number(body.rating)
    const text = String(body.body ?? '').trim()
    if (!body.productId || !body.orderId || !Number.isInteger(rating) || rating < 1 || rating > 5 || !text) {
      return NextResponse.json({ error: 'Select a delivered order, rating (1-5), and review text.' }, { status: 400 })
    }
    const { data: order } = await auth.admin
      .from('orders')
      .select('id,status')
      .eq('id', body.orderId)
      .eq('customer_id', auth.user.id)
      .maybeSingle()
    if (!order) {
      return NextResponse.json({ error: 'Matching order not found.' }, { status: 404 })
    }
    const { data, error } = await auth.admin
      .from('reviews')
      .insert({
        customer_id: auth.user.id,
        product_id: body.productId,
        order_id: body.orderId,
        rating,
        body: text,
        verified: order.status === 'delivered',
        published: false,
      })
      .select('*')
      .single()

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          { error: 'Reviews require applying migration 202612140003_production_hardening.sql.' },
          { status: 503 }
        )
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ review: data }, { status: 201 })
  }

  if (body.type === 'ticket') {
    const subject = String(body.subject ?? '').trim()
    const description = String(body.description ?? '').trim()
    const category = String(body.category ?? 'order').trim()
    if (!subject) {
      return NextResponse.json({ error: 'Enter a support subject.' }, { status: 400 })
    }

    let res = await auth.admin
      .from('support_tickets')
      .insert({
        customer_id: auth.user.id,
        order_id: body.orderId || null,
        subject,
        description,
        category,
        status: 'open',
        priority: 'normal',
      })
      .select('*')
      .single()

    if (res.error && isMissingColumnError(res.error)) {
      res = await auth.admin
        .from('support_tickets')
        .insert({
          customer_id: auth.user.id,
          order_id: body.orderId || null,
          subject,
          category,
          status: 'open',
          priority: 'normal',
        })
        .select('*')
        .single()
    }

    if (res.error) {
      return NextResponse.json({ error: res.error.message }, { status: 500 })
    }
    return NextResponse.json({ ticket: res.data }, { status: 201 })
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 })
}
