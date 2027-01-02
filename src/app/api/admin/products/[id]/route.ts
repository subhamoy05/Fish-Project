import { businessDate } from '@/business'
import { variantBatch, wholeAmount } from '@/lib/variant-batch'
import { NextResponse } from 'next/server'
import type { ProductMetadataOverride } from '../../../../../lib/platform-types'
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

  if (!body || (body.sellingPricePaise !== undefined && !wholeAmount(body.sellingPricePaise, 1)) ||
      (body.purchasePricePaise !== undefined && !wholeAmount(body.purchasePricePaise)))
    return NextResponse.json({ error: 'Invalid product price.' }, { status: 400 })
  const batch = variantBatch(body.variants === undefined ? [] : body.variants)
  if (!batch) return NextResponse.json({ error: 'Invalid variant weight, price or stock.' }, { status: 400 })

  const { data: existing, error: fetchErr } = await auth.admin
    .from('products')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (fetchErr || !existing) {
    return NextResponse.json({ error: fetchErr?.message ?? 'Product not found.' }, { status: 404 })
  }

  const baseUpdates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  }
  if (typeof body.sku === 'string' && body.sku.trim()) baseUpdates.sku = body.sku.trim()
  if (typeof body.slug === 'string' && body.slug.trim()) baseUpdates.slug = body.slug.trim().toLowerCase()
  if (typeof body.nameEn === 'string' || typeof body.nameBn === 'string' || typeof body.nameHi === 'string') {
    baseUpdates.name = {
      en: typeof body.nameEn === 'string' ? body.nameEn.trim() : existing.name?.en ?? '',
      bn: typeof body.nameBn === 'string' ? body.nameBn.trim() : existing.name?.bn ?? '',
      hi: typeof body.nameHi === 'string' ? body.nameHi.trim() : (existing.name as { hi?: string } | null)?.hi ?? '',
    }
  }
  if (typeof body.descriptionEn === 'string' || typeof body.descriptionBn === 'string' || typeof body.descriptionHi === 'string') {
    baseUpdates.description = {
      en: typeof body.descriptionEn === 'string' ? body.descriptionEn.trim() : existing.description?.en ?? '',
      bn: typeof body.descriptionBn === 'string' ? body.descriptionBn.trim() : existing.description?.bn ?? '',
      hi: typeof body.descriptionHi === 'string' ? body.descriptionHi.trim() : (existing.description as { hi?: string } | null)?.hi ?? '',
    }
  }
  if ('categoryId' in body) baseUpdates.category_id = body.categoryId || null
  if ('imagePath' in body) baseUpdates.image_path = typeof body.imagePath === 'string' ? body.imagePath.trim() || null : null
  if (typeof body.active === 'boolean') baseUpdates.active = body.active
  if (typeof body.featured === 'boolean') baseUpdates.featured = body.featured
  if (typeof body.bonelessAllowed === 'boolean') baseUpdates.boneless_allowed = body.bonelessAllowed

  const metaMap = await readBusinessSetting<Record<string, ProductMetadataOverride>>(auth.admin, 'product_metadata', {})
  const prevMeta = metaMap[id] ?? {}
  const nextMeta: ProductMetadataOverride = {
    ...prevMeta,
    ...(typeof body.discountPercent === 'number'
      ? { discountPercent: Math.min(95, Math.max(0, Math.round(body.discountPercent))) }
      : {}),
    ...(typeof body.discountPaise === 'number' ? { discountPaise: Math.max(0, Math.round(body.discountPaise)) } : {}),
    ...(typeof body.archived === 'boolean' ? { archived: body.archived } : {}),
    ...(typeof body.sortOrder === 'number' ? { sortOrder: Math.round(body.sortOrder) } : {}),
    ...(Array.isArray(body.galleryPaths) ? { galleryPaths: body.galleryPaths as string[] } : {}),
    ...(typeof body.shortDescription === 'string' ? { shortDescription: body.shortDescription.trim() } : {}),
    ...(typeof body.regularPricePaise === 'number' ? { regularPricePaise: Math.max(0, Math.round(body.regularPricePaise)) } : {}),
    ...(typeof body.bestSeller === 'boolean' ? { bestSeller: body.bestSeller } : {}),
    ...(typeof body.newArrival === 'boolean' ? { newArrival: body.newArrival } : {}),
    ...(typeof body.premium === 'boolean' ? { premium: body.premium } : {}),
    ...(body.weightBasis === 'cleaned' || body.weightBasis === 'pre_cleaning' ? { weightBasis: body.weightBasis } : {}),
    ...(typeof body.fishSource === 'string' ? { fishSource: body.fishSource.trim() } : {}),
    ...(typeof body.storageInstructions === 'string' ? { storageInstructions: body.storageInstructions.trim() } : {}),
    ...(typeof body.allergenInfo === 'string' ? { allergenInfo: body.allergenInfo.trim() } : {}),
    ...(typeof body.seoTitle === 'string' ? { seoTitle: body.seoTitle.trim() } : {}),
    ...(typeof body.seoDescription === 'string' ? { seoDescription: body.seoDescription.trim() } : {}),
    ...('supplierId' in body ? { supplierId: typeof body.supplierId === 'string' ? body.supplierId || null : null } : {}),
    ...(Array.isArray(body.aliases) ? { aliases: body.aliases as string[] } : {}),
    ...(Array.isArray(body.extraCategoryIds) ? { extraCategoryIds: body.extraCategoryIds as string[] } : {}),
  }

  let updateRes = await auth.admin
    .from('products')
    .update({
      ...baseUpdates,
      discount_percent: nextMeta.discountPercent ?? 0,
      discount_paise: nextMeta.discountPaise ?? 0,
      archived: nextMeta.archived ?? false,
      sort_order: nextMeta.sortOrder ?? 0,
    })
    .eq('id', id)
    .select('*')
    .single()

  if (updateRes.error && isMissingColumnError(updateRes.error)) {
    updateRes = await auth.admin.from('products').update(baseUpdates).eq('id', id).select('*').single()
  }

  if (updateRes.error) {
    return NextResponse.json({ error: updateRes.error.message }, { status: 400 })
  }

  metaMap[id] = nextMeta
  await writeBusinessSetting(auth.admin, 'product_metadata', metaMap, auth.user.id)

  const today = businessDate()
  if (typeof body.sellingPricePaise === 'number' || typeof body.purchasePricePaise === 'number') {
    const { data: latestPrice, error: priceReadError } = await auth.admin
      .from('daily_prices')
      .select('purchase_price_paise, selling_price_paise')
      .eq('product_id', id)
      .lte('effective_date', today)
      .order('effective_date', { ascending: false })
      .limit(1)
      .maybeSingle()

    const sellingPricePaise =
      typeof body.sellingPricePaise === 'number'
        ? Math.max(0, Math.round(body.sellingPricePaise))
        : latestPrice?.selling_price_paise ?? 0
    const purchasePricePaise =
      typeof body.purchasePricePaise === 'number'
        ? Math.max(0, Math.round(body.purchasePricePaise))
        : latestPrice?.purchase_price_paise ?? 0

    if (priceReadError || !sellingPricePaise) return NextResponse.json({ error: 'Check current selling price.' }, { status: 400 })
    const { error: priceError } = await auth.admin.from('daily_prices').upsert(
      {
        product_id: id,
        effective_date: today,
        purchase_price_paise: purchasePricePaise,
        selling_price_paise: sellingPricePaise,
        created_by: auth.user.id,
      },
      { onConflict: 'product_id,effective_date' }
    )
    if (priceError) return NextResponse.json({ error: 'Price could not be saved.' }, { status: 400 })
  }

  if (batch.length) {
    const { error } = await auth.admin.rpc('save_variants', { product: id, batch })
    if (error) return NextResponse.json({ error: 'Stock changed or could not be saved. Refresh and retry.' }, { status: 409 })
  }

  if (Array.isArray(body.preparationCodes)) {
    await auth.admin.from('product_preparation_options').delete().eq('product_id', id)
    if (body.preparationCodes.length) {
      const { data: prepRows } = await auth.admin
        .from('preparation_options')
        .select('id,code')
        .in('code', body.preparationCodes as string[])
      if (prepRows?.length) {
        await auth.admin.from('product_preparation_options').insert(
          prepRows.map(p => ({ product_id: id, preparation_option_id: p.id }))
        )
      }
    }
  }

  await writeAuditLog(auth.admin, auth.user.id, 'product.updated', 'products', id, {
    updates: Object.keys(body),
  })

  return NextResponse.json({ product: updateRes.data })
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const { id } = await context.params
  const url = new URL(request.url)
  const mode = url.searchParams.get('mode') ?? 'archive'

  // Check if product is referenced by existing orders
  const { count } = await auth.admin
    .from('order_items')
    .select('id', { count: 'exact', head: true })
    .eq('product_id', id)

  if (mode === 'hard' && (count ?? 0) === 0) {
    const { error } = await auth.admin.rpc('delete_catalog_product', { product: id })
    if (error) {
      return NextResponse.json({ error: 'Unable to delete this product.' }, { status: 400 })
    }
    const metaMap = await readBusinessSetting<Record<string, ProductMetadataOverride>>(auth.admin, 'product_metadata', {})
    delete metaMap[id]
    await writeBusinessSetting(auth.admin, 'product_metadata', metaMap, auth.user.id)
    await writeAuditLog(auth.admin, auth.user.id, 'product.deleted', 'products', id, { mode: 'hard' })
    return NextResponse.json({ deleted: true })
  }

  // Safe archive if referenced by orders or archive mode requested
  const { error } = await auth.admin
    .from('products')
    .update({ active: false, featured: false, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 })
  }
  const metaMap = await readBusinessSetting<Record<string, ProductMetadataOverride>>(auth.admin, 'product_metadata', {})
  metaMap[id] = { ...(metaMap[id] ?? {}), archived: true }
  await writeBusinessSetting(auth.admin, 'product_metadata', metaMap, auth.user.id)
  await writeAuditLog(auth.admin, auth.user.id, 'product.archived', 'products', id, {
    referencedOrders: count ?? 0,
  })
  return NextResponse.json({ archived: true })
}
