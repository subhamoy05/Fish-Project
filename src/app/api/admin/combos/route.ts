import { NextResponse } from 'next/server'
import type { ComboPackRecord } from '../../../../lib/platform-types'
import {
  STAFF_ROLES,
  readBusinessSetting,
  requireStaffRole,
  writeAuditLog,
  writeBusinessSetting,
} from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response
  const combos = await readBusinessSetting<ComboPackRecord[]>(auth.admin, 'combo_packs', [])
  return NextResponse.json({ combos }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as Partial<ComboPackRecord>
  const nameEn = String(body.nameEn ?? '').trim()
  if (!nameEn) {
    return NextResponse.json({ error: 'Combo name is required.' }, { status: 400 })
  }

  const combos = await readBusinessSetting<ComboPackRecord[]>(auth.admin, 'combo_packs', [])
  const id = body.id?.trim() || `combo-${Date.now()}`
  const items = Array.isArray(body.items) ? body.items : []
  const sellingPricePaise = Math.max(0, Math.round(Number(body.sellingPricePaise ?? 0)))
  const active = Boolean(body.active) && items.length > 0 && sellingPricePaise > 0

  const nextCombo: ComboPackRecord = {
    id,
    slug: String(body.slug || nameEn).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    nameEn,
    description: String(body.description ?? '').trim(),
    imagePath: String(body.imagePath ?? '/fish/market.webp').trim(),
    items,
    regularPricePaise: Math.max(0, Math.round(Number(body.regularPricePaise ?? sellingPricePaise))),
    sellingPricePaise,
    discountPercent: Math.min(95, Math.max(0, Math.round(Number(body.discountPercent ?? 0)))),
    active,
    featured: Boolean(body.featured),
  }

  const idx = combos.findIndex(c => c.id === id)
  if (idx >= 0) combos[idx] = nextCombo
  else combos.push(nextCombo)

  await writeBusinessSetting(auth.admin, 'combo_packs', combos, auth.user.id)
  await writeAuditLog(auth.admin, auth.user.id, 'combo.saved', 'business_settings', null, nextCombo)
  return NextResponse.json({ combos })
}

export async function DELETE(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response
  const id = new URL(request.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Missing combo id.' }, { status: 400 })
  const combos = await readBusinessSetting<ComboPackRecord[]>(auth.admin, 'combo_packs', [])
  const next = combos.filter(c => c.id !== id)
  await writeBusinessSetting(auth.admin, 'combo_packs', next, auth.user.id)
  await writeAuditLog(auth.admin, auth.user.id, 'combo.deleted', 'business_settings', null, { id })
  return NextResponse.json({ combos: next })
}
