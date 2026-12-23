import { NextResponse } from 'next/server'
import type { CategoryMetadataOverride } from '../../../../../lib/platform-types'
import {
  STAFF_ROLES,
  isMissingColumnError,
  readBusinessSetting,
  requireStaffRole,
  writeAuditLog,
  writeBusinessSetting,
} from '../../../../../lib/supabase-server'

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const { id } = await context.params
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>

  const { data: existing } = await auth.admin.from('categories').select('*').eq('id', id).maybeSingle()
  if (!existing) {
    return NextResponse.json({ error: 'Category not found.' }, { status: 404 })
  }

  const baseUpdates: Record<string, unknown> = {}
  if (typeof body.nameEn === 'string' || typeof body.nameBn === 'string' || typeof body.nameHi === 'string') {
    baseUpdates.name = {
      en: typeof body.nameEn === 'string' ? body.nameEn.trim() : existing.name?.en ?? '',
      bn: typeof body.nameBn === 'string' ? body.nameBn.trim() : existing.name?.bn ?? '',
      hi: typeof body.nameHi === 'string' ? body.nameHi.trim() : (existing.name as { hi?: string } | null)?.hi ?? '',
    }
  }
  if (typeof body.slug === 'string' && body.slug.trim()) {
    baseUpdates.slug = body.slug.trim().toLowerCase()
  }
  if (typeof body.active === 'boolean') baseUpdates.active = body.active

  const metaMap = await readBusinessSetting<Record<string, CategoryMetadataOverride>>(
    auth.admin,
    'category_metadata',
    {}
  )
  const nextMeta: CategoryMetadataOverride = {
    ...(metaMap[id] ?? {}),
    ...(typeof body.description === 'string' ? { description: body.description.trim() } : {}),
    ...('imagePath' in body ? { imagePath: typeof body.imagePath === 'string' ? body.imagePath.trim() : undefined } : {}),
    ...(typeof body.sortOrder === 'number' ? { sortOrder: Math.round(body.sortOrder) } : {}),
    ...(typeof body.archived === 'boolean' ? { archived: body.archived } : {}),
  }

  let updatedCategory = existing
  const extRes = await auth.admin
    .from('categories')
    .update({
      ...baseUpdates,
      description: { en: nextMeta.description ?? '' },
      image_path: nextMeta.imagePath ?? null,
      sort_order: nextMeta.sortOrder ?? 0,
      archived: nextMeta.archived ?? false,
    })
    .eq('id', id)
    .select('*')
    .single()

  if (extRes.error && isMissingColumnError(extRes.error)) {
    if (Object.keys(baseUpdates).length) {
      const baseRes = await auth.admin.from('categories').update(baseUpdates).eq('id', id).select('*').single()
      if (baseRes.error) return NextResponse.json({ error: baseRes.error.message }, { status: 400 })
      updatedCategory = baseRes.data
    }
  } else if (extRes.error) {
    return NextResponse.json({ error: extRes.error.message }, { status: 400 })
  } else {
    updatedCategory = extRes.data
  }

  metaMap[id] = nextMeta
  await writeBusinessSetting(auth.admin, 'category_metadata', metaMap, auth.user.id)
  await writeAuditLog(auth.admin, auth.user.id, 'category.updated', 'categories', id, body)

  return NextResponse.json({ category: updatedCategory })
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const { id } = await context.params
  const { count } = await auth.admin
    .from('products')
    .select('id', { count: 'exact', head: true })
    .eq('category_id', id)

  if ((count ?? 0) > 0) {
    await auth.admin.from('categories').update({ active: false }).eq('id', id)
    const metaMap = await readBusinessSetting<Record<string, CategoryMetadataOverride>>(
      auth.admin,
      'category_metadata',
      {}
    )
    metaMap[id] = { ...(metaMap[id] ?? {}), archived: true }
    await writeBusinessSetting(auth.admin, 'category_metadata', metaMap, auth.user.id)
    await writeAuditLog(auth.admin, auth.user.id, 'category.archived', 'categories', id, { productsCount: count })
    return NextResponse.json({ archived: true })
  }

  const { error } = await auth.admin.from('categories').delete().eq('id', id)
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 })
  }
  const metaMap = await readBusinessSetting<Record<string, CategoryMetadataOverride>>(
    auth.admin,
    'category_metadata',
    {}
  )
  delete metaMap[id]
  await writeBusinessSetting(auth.admin, 'category_metadata', metaMap, auth.user.id)
  await writeAuditLog(auth.admin, auth.user.id, 'category.deleted', 'categories', id, {})
  return NextResponse.json({ deleted: true })
}
