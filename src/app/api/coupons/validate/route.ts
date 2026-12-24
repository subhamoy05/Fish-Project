import { NextResponse } from 'next/server'
import { createSupabaseAdmin, getRequestUser, isMissingTableError } from '../../../../lib/supabase-server'

export async function POST(request: Request) {
  const admin = createSupabaseAdmin()
  if (!admin) {
    return NextResponse.json({ error: 'Server Supabase configuration is missing.' }, { status: 500 })
  }

  let body: { code?: string; subtotalPaise?: number }
  try {
    body = (await request.json()) as { code?: string; subtotalPaise?: number }
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
  }

  const code = String(body.code ?? '').trim().toUpperCase()
  const subtotalPaise = Number(body.subtotalPaise ?? 0)
  if (!code) {
    return NextResponse.json({ error: 'Enter a coupon code.' }, { status: 400 })
  }

  const { data: coupon, error } = await admin
    .from('coupons')
    .select('*')
    .ilike('code', code)
    .maybeSingle()

  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json(
        { error: 'Coupons require applying database migration 202612140003_production_hardening.sql.' },
        { status: 503 }
      )
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  if (!coupon || !coupon.active) {
    return NextResponse.json({ error: 'Coupon code is invalid or inactive.' }, { status: 404 })
  }

  const now = Date.now()
  if (coupon.starts_at && Date.parse(coupon.starts_at) > now) {
    return NextResponse.json({ error: 'This coupon is not active yet.' }, { status: 400 })
  }
  if (coupon.ends_at && Date.parse(coupon.ends_at) < now) {
    return NextResponse.json({ error: 'This coupon has expired.' }, { status: 400 })
  }
  if (coupon.max_redemptions != null && coupon.redeemed_count >= coupon.max_redemptions) {
    return NextResponse.json({ error: 'This coupon has reached its redemption limit.' }, { status: 400 })
  }
  if (subtotalPaise < (coupon.minimum_order_paise ?? 0)) {
    return NextResponse.json(
      { error: `Minimum order of ₹${Math.round((coupon.minimum_order_paise ?? 0) / 100)} required for this coupon.` },
      { status: 400 }
    )
  }

  const auth = await getRequestUser(request)
  if (auth.pendingDeletion) return NextResponse.json({ error: 'Account recovery required.' }, { status: 423 })
  if (auth.user && !auth.error) {
    const { data: existingRedemption } = await admin
      .from('coupon_redemptions')
      .select('id')
      .eq('coupon_id', coupon.id)
      .eq('customer_id', auth.user.id)
      .maybeSingle()
    if (existingRedemption) {
      return NextResponse.json({ error: 'You have already redeemed this coupon.' }, { status: 400 })
    }
  }

  let discountPaise = 0
  if (coupon.discount_percent != null && coupon.discount_percent > 0) {
    discountPaise = Math.round((subtotalPaise * coupon.discount_percent) / 100)
  } else if (coupon.discount_paise != null && coupon.discount_paise > 0) {
    discountPaise = Math.min(subtotalPaise, coupon.discount_paise)
  }

  return NextResponse.json({
    coupon: {
      id: coupon.id,
      code: coupon.code,
      discountPercent: coupon.discount_percent,
      discountPaise: coupon.discount_paise,
      minimumOrderPaise: coupon.minimum_order_paise,
    },
    computedDiscountPaise: discountPaise,
  })
}
