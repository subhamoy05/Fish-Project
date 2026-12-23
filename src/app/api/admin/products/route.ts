import { NextResponse } from 'next/server'
import type { ProductMetadataOverride } from '../../../../lib/platform-types'
import {
  STAFF_ROLES,
  isMissingColumnError,
  readBusinessSetting,
  requireStaffRole,
  writeAuditLog,
  writeBusinessSetting,
} from '../../../../lib/supabase-server'

type ProductPayload = {
  sku?: string
  slug?: string
  nameEn?: string
  nameBn?: string
  nameHi?: string
  descriptionEn?: string
  descriptionBn?: string
  descriptionHi?: string
  categoryId?: string | null
  imagePath?: string | null
  galleryPaths?: string[]
  active?: boolean
  archived?: boolean
  featured?: boolean
  bonelessAllowed?: boolean
  sortOrder?: number
  purchasePricePaise?: number
  sellingPricePaise?: number
  discountPercent?: number
  discountPaise?: number
  preparationCodes?: string[]
  variants?: Array<{
    id?: string
    grams: number
    purchasePricePaise?: number
    sellingPricePaise?: number
    availableQuantityGrams: number
    active: boolean
  }>
}

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export async function POST(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  let body: ProductPayload
  try {
    body = (await request.json()) as ProductPayload
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const nameEn = String(body.nameEn ?? '').trim()
  const nameBn = String(body.nameBn ?? '').trim()
  const slug = slugify(String(body.slug || nameEn))
  const sku = String(body.sku || `TM-${slug.toUpperCase()}`).trim()

  if (!nameEn || !slug || !sku) {
    return NextResponse.json({ error: 'Product name, SKU, and slug are required.' }, { status: 400 })
  }

  const sellingPricePaise = Math.max(0, Math.round(Number(body.sellingPricePaise ?? 0)))
  const purchasePricePaise = Math.max(0, Math.round(Number(body.purchasePricePaise ?? 0)))
  const discountPercent = Math.min(95, Math.max(0, Math.round(Number(body.discountPercent ?? 0))))
  const discountPaise = Math.max(0, Math.round(Number(body.discountPaise ?? 0)))

  const baseInsert = {
    sku,
    slug,
    name: { en: nameEn, bn: nameBn, hi: String(body.nameHi ?? '').trim() },
    description: { en: String(body.descriptionEn ?? '').trim(), bn: String(body.descriptionBn ?? '').trim(), hi: String(body.descriptionHi ?? '').trim() },
    category_id: body.categoryId || null,
    image_path: body.imagePath?.trim() || null,
    active: body.active !== false,
    featured: Boolean(body.featured),
    boneless_allowed: Boolean(body.bonelessAllowed),
  }

  let insertRes = await auth.admin
    .from('products')
    .insert({
      ...baseInsert,
      discount_percent: discountPercent,
      discount_paise: discountPaise,
      archived: Boolean(body.archived),
      sort_order: Number(body.sortOrder ?? 0),
    })
    .select('*')
    .single()

  if (insertRes.error && isMissingColumnError(insertRes.error)) {
    insertRes = await auth.admin.from('products').insert(baseInsert).select('*').single()
  }

  if (insertRes.error || !insertRes.data) {
    return NextResponse.json({ error: insertRes.error?.message ?? 'Could not create product.' }, { status: 400 })
  }

  const product = insertRes.data

  // Store extended metadata (discounts, gallery, archive, sort, collections, SEO, supplier) in product_metadata
  const metaMap = await readBusinessSetting<Record<string, ProductMetadataOverride>>(auth.admin, 'product_metadata', {})
  metaMap[product.id] = {
    discountPercent,
    discountPaise,
    archived: Boolean(body.archived),
    sortOrder: Number(body.sortOrder ?? 0),
    galleryPaths: Array.isArray(body.galleryPaths) ? body.galleryPaths : [],
    shortDescription: typeof (body as Record<string, unknown>).shortDescription === 'string' ? String((body as Record<string, unknown>).shortDescription).trim() : '',
    regularPricePaise: Number((body as Record<string, unknown>).regularPricePaise ?? sellingPricePaise),
    bestSeller: Boolean((body as Record<string, unknown>).bestSeller),
    newArrival: Boolean((body as Record<string, unknown>).newArrival),
    premium: Boolean((body as Record<string, unknown>).premium),
    weightBasis: (body as Record<string, unknown>).weightBasis === 'cleaned' ? 'cleaned' : 'pre_cleaning',
    fishSource: typeof (body as Record<string, unknown>).fishSource === 'string' ? String((body as Record<string, unknown>).fishSource).trim() : '',
    storageInstructions: typeof (body as Record<string, unknown>).storageInstructions === 'string' ? String((body as Record<string, unknown>).storageInstructions).trim() : '',
    allergenInfo: typeof (body as Record<string, unknown>).allergenInfo === 'string' ? String((body as Record<string, unknown>).allergenInfo).trim() : '',
    seoTitle: typeof (body as Record<string, unknown>).seoTitle === 'string' ? String((body as Record<string, unknown>).seoTitle).trim() : '',
    seoDescription: typeof (body as Record<string, unknown>).seoDescription === 'string' ? String((body as Record<string, unknown>).seoDescription).trim() : '',
    supplierId: typeof (body as Record<string, unknown>).supplierId === 'string' ? String((body as Record<string, unknown>).supplierId) || null : null,
    aliases: Array.isArray((body as Record<string, unknown>).aliases) ? (body as Record<string, unknown>).aliases as string[] : [],
    extraCategoryIds: Array.isArray((body as Record<string, unknown>).extraCategoryIds) ? (body as Record<string, unknown>).extraCategoryIds as string[] : [],
  }
  await writeBusinessSetting(auth.admin, 'product_metadata', metaMap, auth.user.id)

  // Daily price entry for today
  const today = new Date().toISOString().slice(0, 10)
  await auth.admin.from('daily_prices').upsert(
    {
      product_id: product.id,
      effective_date: today,
      purchase_price_paise: purchasePricePaise,
      selling_price_paise: sellingPricePaise,
      created_by: auth.user.id,
    },
    { onConflict: 'product_id,effective_date' }
  )

  // Product variants
  const variants =
    Array.isArray(body.variants) && body.variants.length
      ? body.variants
      : [250, 500, 1000, 2000].map(grams => ({
          grams,
          purchasePricePaise,
          sellingPricePaise,
          availableQuantityGrams: 20000,
          active: true,
        }))

  for (const variant of variants) {
    if (!Number.isInteger(variant.grams) || variant.grams <= 0) continue
    const { data: vRow } = await auth.admin
      .from('product_variants')
      .upsert(
        {
          product_id: product.id,
          grams: variant.grams,
          purchase_price_paise: Math.max(0, Math.round(variant.purchasePricePaise ?? purchasePricePaise)),
          selling_price_paise: Math.max(0, Math.round(variant.sellingPricePaise ?? sellingPricePaise)),
          available_quantity_grams: Math.max(0, Math.round(variant.availableQuantityGrams ?? 0)),
          active: variant.active !== false,
        },
        { onConflict: 'product_id,grams' }
      )
      .select('id')
      .maybeSingle()

    if (vRow?.id) {
      await auth.admin.from('daily_inventory').upsert(
        {
          variant_id: vRow.id,
          inventory_date: today,
          received_grams: Math.max(0, Math.round(variant.availableQuantityGrams ?? 0)),
          reserved_grams: 0,
          sold_grams: 0,
        },
        { onConflict: 'variant_id,inventory_date' }
      )
    }
  }

  // Link preparation options
  if (Array.isArray(body.preparationCodes) && body.preparationCodes.length) {
    const { data: prepRows } = await auth.admin
      .from('preparation_options')
      .select('id,code')
      .in('code', body.preparationCodes)
    if (prepRows?.length) {
      await auth.admin.from('product_preparation_options').insert(
        prepRows.map(p => ({ product_id: product.id, preparation_option_id: p.id }))
      )
    }
  }

  await writeAuditLog(auth.admin, auth.user.id, 'product.created', 'products', product.id, {
    sku,
    slug,
    nameEn,
    active: product.active,
    sellingPricePaise,
  })

  return NextResponse.json({ product }, { status: 201 })
}
