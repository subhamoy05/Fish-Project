import { NextResponse } from 'next/server'
import type { CategoryMetadataOverride } from '../../../../lib/platform-types'
import {
  STAFF_ROLES,
  isMissingColumnError,
  readBusinessSetting,
  requireStaffRole,
  writeAuditLog,
  writeBusinessSetting,
} from '../../../../lib/supabase-server'

export async function POST(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    nameEn?: string
    nameBn?: string
    nameHi?: string
    slug?: string
    description?: string
    imagePath?: string
    active?: boolean
    sortOrder?: number
  }

  const nameEn = String(body.nameEn ?? '').trim()
  const slug = String(body.slug || nameEn)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  if (!nameEn || !slug) {
    return NextResponse.json({ error: 'Category name and slug are required.' }, { status: 400 })
  }

  let insertRes = await auth.admin
    .from('categories')
    .insert({
      name: { en: nameEn, bn: String(body.nameBn ?? '').trim(), hi: String(body.nameHi ?? '').trim() },
      slug,
      active: body.active !== false,
      description: { en: String(body.description ?? '').trim() },
      image_path: body.imagePath?.trim() || null,
      sort_order: Number(body.sortOrder ?? 0),
    })
    .select('*')
    .single()

  if (insertRes.error && isMissingColumnError(insertRes.error)) {
    insertRes = await auth.admin
      .from('categories')
      .insert({
        name: { en: nameEn, bn: String(body.nameBn ?? '').trim(), hi: String(body.nameHi ?? '').trim() },
        slug,
        active: body.active !== false,
      })
      .select('*')
      .single()
  }

  if (insertRes.error || !insertRes.data) {
    return NextResponse.json({ error: insertRes.error?.message ?? 'Could not create category.' }, { status: 400 })
  }

  const metaMap = await readBusinessSetting<Record<string, CategoryMetadataOverride>>(
    auth.admin,
    'category_metadata',
    {}
  )
  metaMap[insertRes.data.id] = {
    description: String(body.description ?? '').trim(),
    imagePath: body.imagePath?.trim() || undefined,
    sortOrder: Number(body.sortOrder ?? 0),
    archived: false,
  }
  await writeBusinessSetting(auth.admin, 'category_metadata', metaMap, auth.user.id)

  await writeAuditLog(auth.admin, auth.user.id, 'category.created', 'categories', insertRes.data.id, {
    nameEn,
    slug,
  })
  return NextResponse.json({ category: insertRes.data }, { status: 201 })
}
