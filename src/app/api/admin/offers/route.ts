import { NextResponse } from 'next/server'
import { defaultHomepageBanners } from '../../../../lib/platform-defaults'
import type { HomepageBanner } from '../../../../lib/platform-types'
import {
  STAFF_ROLES,
  isMissingTableError,
  readBusinessSetting,
  requireStaffRole,
  writeAuditLog,
  writeBusinessSetting,
} from '../../../../lib/supabase-server'

export async function POST(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    kind: 'banner' | 'coupon'
    banner?: Partial<HomepageBanner>
    coupon?: {
      id?: string
      code?: string
      discountPercent?: number | null
      discountPaise?: number | null
      minimumOrderPaise?: number
      maxRedemptions?: number | null
      active?: boolean
      startsAt?: string | null
      endsAt?: string | null
    }
  }

  if (body.kind === 'banner' && body.banner) {
    const banners = await readBusinessSetting<HomepageBanner[]>(
      auth.admin,
      'homepage_banners',
      defaultHomepageBanners
    )
    const id = body.banner.id?.trim() || crypto.randomUUID()
    const slug = (body.banner.slug || body.banner.title || id)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
    const title = String(body.banner.title ?? '').trim()
    if (!title) {
      return NextResponse.json({ error: 'Banner title is required.' }, { status: 400 })
    }
    const nextBanner: HomepageBanner = {
      id,
      slug,
      placement: body.banner.placement ?? 'offer_banner',
      eyebrow: String(body.banner.eyebrow ?? '').trim(),
      title,
      subtitle: String(body.banner.subtitle ?? '').trim(),
      ctaLabel: String(body.banner.ctaLabel ?? 'Shop now').trim(),
      ctaHref: String(body.banner.ctaHref ?? '/shop').trim(),
      imagePath: String(body.banner.imagePath ?? '/fish/hilsa.webp').trim(),
      active: body.banner.active !== false,
      sortOrder: Number(body.banner.sortOrder ?? banners.length + 1),
    }

    const idx = banners.findIndex(b => b.id === id)
    if (idx >= 0) banners[idx] = nextBanner
    else banners.push(nextBanner)

    await writeBusinessSetting(auth.admin, 'homepage_banners', banners, auth.user.id)
    await writeAuditLog(auth.admin, auth.user.id, 'banner.saved', 'business_settings', null, nextBanner)
    return NextResponse.json({ banners })
  }

  if (body.kind === 'coupon' && body.coupon) {
    const c = body.coupon
    const code = String(c.code ?? '').trim().toUpperCase()
    if (!code) {
      return NextResponse.json({ error: 'Coupon code is required.' }, { status: 400 })
    }
    const payload = {
      code,
      discount_percent: c.discountPercent != null ? Math.min(100, Math.max(0, Math.round(c.discountPercent))) : null,
      discount_paise: c.discountPaise != null ? Math.max(0, Math.round(c.discountPaise)) : null,
      minimum_order_paise: Math.max(0, Math.round(Number(c.minimumOrderPaise ?? 0))),
      max_redemptions: c.maxRedemptions != null ? Math.max(1, Math.round(c.maxRedemptions)) : null,
      active: c.active !== false,
      starts_at: c.startsAt || null,
      ends_at: c.endsAt || null,
    }

    const res = c.id
      ? await auth.admin.from('coupons').update(payload).eq('id', c.id).select('*').single()
      : await auth.admin.from('coupons').insert(payload).select('*').single()

    if (res.error) {
      if (isMissingTableError(res.error)) {
        return NextResponse.json(
          { error: 'Database table public.coupons requires applying migration 202612140003_production_hardening.sql.' },
          { status: 503 }
        )
      }
      return NextResponse.json({ error: res.error.message }, { status: 400 })
    }

    await writeAuditLog(auth.admin, auth.user.id, c.id ? 'coupon.updated' : 'coupon.created', 'coupons', res.data.id, payload)
    return NextResponse.json({ coupon: res.data })
  }

  return NextResponse.json({ error: 'Invalid offer action.' }, { status: 400 })
}

export async function DELETE(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const url = new URL(request.url)
  const kind = url.searchParams.get('kind')
  const id = url.searchParams.get('id')
  if (!kind || !id) {
    return NextResponse.json({ error: 'Missing kind or id.' }, { status: 400 })
  }

  if (kind === 'banner') {
    const banners = await readBusinessSetting<HomepageBanner[]>(
      auth.admin,
      'homepage_banners',
      defaultHomepageBanners
    )
    const next = banners.filter(b => b.id !== id)
    await writeBusinessSetting(auth.admin, 'homepage_banners', next, auth.user.id)
    await writeAuditLog(auth.admin, auth.user.id, 'banner.deleted', 'business_settings', null, { id })
    return NextResponse.json({ banners: next })
  }

  if (kind === 'coupon') {
    const { error } = await auth.admin.from('coupons').delete().eq('id', id)
    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          { error: 'Coupons table requires migration 202612140003_production_hardening.sql.' },
          { status: 503 }
        )
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    await writeAuditLog(auth.admin, auth.user.id, 'coupon.deleted', 'coupons', id, {})
    return NextResponse.json({ deleted: true })
  }

  return NextResponse.json({ error: 'Unsupported delete kind.' }, { status: 400 })
}
