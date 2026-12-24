import type { SupabaseClient } from '@supabase/supabase-js'
import { currentBrandText } from './brand'
import {
  computeEffectivePricePaise,
  defaultFeatureFlags,
  defaultHomepageBanners,
  defaultOperatingSettings,
  defaultPaymentSettings,
  defaultWebsiteContent,
} from './platform-defaults'
import type {
  CategoryMetadataOverride,
  CouponRecord,
  DeliveryCapacityOverrideRecord,
  DeliveryClosureRecord,
  DeliveryLocalityRecord,
  HomepageBanner,
  LiveCategory,
  LivePreparationOption,
  LiveProduct,
  LiveVariant,
  ProductMetadataOverride,

  ServiceAreaRecord,
} from './platform-types'
import { isMissingTableError, readBusinessSetting } from './supabase-server'

export type DeliveryExtras = {
  localities: DeliveryLocalityRecord[]
  closures: DeliveryClosureRecord[]
  capacityOverrides: DeliveryCapacityOverrideRecord[]
}

export async function loadCatalogDataset(admin: SupabaseClient, includeInactive = false, productId?: string, productIds?: string[]) {
  const rows = (table: string, key = 'product_id') => {
    const query = admin.from(table).select('*')
    return productId ? query.eq(key, productId) : productIds ? query.in(key, productIds) : query
  }
  const today = new Date().toISOString().slice(0, 10)

  const [
    categoriesRes,
    productsRes,
    variantsRes,
    pricesRes,
    inventoryRes,
    prepRes,
    prodPrepRes,
    productMetaMap,
    categoryMetaMap,
  ] = await Promise.all([
    admin.from('categories').select('*'),
    rows('products', 'id').order('featured', { ascending: false }).order('created_at', { ascending: true }),
    rows('product_variants').order('grams', { ascending: true }),
    rows('daily_prices').lte('effective_date', today).order('effective_date', { ascending: false }),
    // Checkout debits variant grams. Daily receipts are reporting data only.
    productId || productIds?.length === 0 ? { data: [], error: null } : productIds
      ? admin.from('daily_inventory').select('variant_id,received_grams,reserved_grams,sold_grams,product_variants!inner(product_id)')
          .eq('inventory_date', today).in('product_variants.product_id', productIds)
      : admin.from('daily_inventory').select('variant_id,received_grams,reserved_grams,sold_grams').eq('inventory_date', today),
    admin.from('preparation_options').select('*'),
    rows('product_preparation_options'),
    readBusinessSetting<Record<string, ProductMetadataOverride>>(admin, 'product_metadata', {}, true),
    readBusinessSetting<Record<string, CategoryMetadataOverride>>(admin, 'category_metadata', {}),
  ])

  const firstError =
    categoriesRes.error ||
    productsRes.error ||
    variantsRes.error ||
    pricesRes.error ||
    inventoryRes.error ||
    prepRes.error ||
    prodPrepRes.error

  if (firstError) {
    throw new Error(firstError.message)
  }

  const latestPrices = new Map<string, { purchase: number; selling: number }>()
  for (const row of pricesRes.data ?? []) {
    if (!latestPrices.has(row.product_id)) {
      latestPrices.set(row.product_id, {
        purchase: row.purchase_price_paise ?? 0,
        selling: row.selling_price_paise ?? 0,
      })
    }
  }

  const todayInventoryByVariant = new Map<string, { received: number; reserved: number; sold: number }>()
  for (const row of inventoryRes.data ?? []) {
    todayInventoryByVariant.set(row.variant_id, {
      received: row.received_grams ?? 0,
      reserved: row.reserved_grams ?? 0,
      sold: row.sold_grams ?? 0,
    })
  }

  const prepOptions: LivePreparationOption[] = (prepRes.data ?? []).map(row => ({
    id: row.id,
    code: row.code,
    nameEn: row.name?.en ?? row.code,
    nameBn: row.name?.bn ?? '',
    headPreference: row.head_preference ?? null,
    active: !!row.active,
    chargeType: ((row as { charge_type?: string }).charge_type as LivePreparationOption['chargeType']) ?? 'free',
    chargePaise: Number((row as { charge_paise?: number }).charge_paise ?? 0),
    instructions: String((row as { instructions?: string }).instructions ?? ''),
  }))
  const prepById = new Map(prepOptions.map(p => [p.id, p]))

  const prepCodesByProduct = new Map<string, string[]>()
  for (const row of prodPrepRes.data ?? []) {
    const prep = prepById.get(row.preparation_option_id)
    if (!prep || !prep.active) continue
    const list = prepCodesByProduct.get(row.product_id) ?? []
    list.push(prep.code)
    prepCodesByProduct.set(row.product_id, list)
  }

  const categories: LiveCategory[] = (categoriesRes.data ?? [])
    .map(row => {
      const meta = categoryMetaMap[row.id] ?? {}
      const archived = Boolean((row as { archived?: boolean }).archived ?? meta.archived)
      return {
        id: row.id,
        slug: row.slug,
        nameEn: row.name?.en ?? row.slug,
        nameBn: row.name?.bn ?? '',
        nameHi: (row.name as { hi?: string } | null)?.hi ?? '',
        description: (row as { description?: { en?: string } }).description?.en ?? meta.description ?? '',
        imagePath: (row as { image_path?: string | null }).image_path ?? meta.imagePath ?? null,
        active: !!row.active,
        archived,
        sortOrder: Number((row as { sort_order?: number }).sort_order ?? meta.sortOrder ?? 0),
      }
    })
    .filter(cat => (includeInactive ? true : cat.active && !cat.archived))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.nameEn.localeCompare(b.nameEn))

  const categoryById = new Map(categories.map(c => [c.id, c]))
  const allCategoryById = new Map(
    (categoriesRes.data ?? []).map(row => [
      row.id,
      {
        id: row.id,
        slug: row.slug,
        nameEn: row.name?.en ?? row.slug,
        active: !!row.active && !Boolean((row as { archived?: boolean }).archived ?? categoryMetaMap[row.id]?.archived),
      },
    ])
  )

  const variantsByProduct = new Map<string, LiveVariant[]>()
  for (const row of variantsRes.data ?? []) {
    const inv = todayInventoryByVariant.get(row.id)
    const variant: LiveVariant = {
      id: row.id,
      productId: row.product_id,
      grams: row.grams,
      purchasePricePaise: row.purchase_price_paise ?? 0,
      sellingPricePaise: row.selling_price_paise ?? 0,
      availableQuantityGrams: row.available_quantity_grams ?? 0,
      availableFrom: row.available_from ?? null,
      active: !!row.active,
      todayReceivedGrams: inv?.received,
      todayReservedGrams: inv?.reserved,
      todaySoldGrams: inv?.sold,
    }
    const list = variantsByProduct.get(row.product_id) ?? []
    list.push(variant)
    variantsByProduct.set(row.product_id, list)
  }

  const products: LiveProduct[] = (productsRes.data ?? [])
    .map(row => {
      const meta = productMetaMap[row.id] ?? {}
      const archived = Boolean((row as { archived?: boolean }).archived ?? meta.archived)
      const cat = row.category_id ? allCategoryById.get(row.category_id) : undefined
      const categoryActive = row.category_id ? Boolean(cat?.active) : true
      const rawVariants = variantsByProduct.get(row.id) ?? []
      const visibleVariants = includeInactive ? rawVariants : rawVariants.filter(v => v.active)
      const priceEntry = latestPrices.get(row.id)
      const sellingPricePaise =
        priceEntry?.selling ??
        visibleVariants.find(v => v.sellingPricePaise > 0)?.sellingPricePaise ??
        rawVariants.find(v => v.sellingPricePaise > 0)?.sellingPricePaise ??
        0
      const purchasePricePaise =
        priceEntry?.purchase ??
        visibleVariants.find(v => v.purchasePricePaise > 0)?.purchasePricePaise ??
        rawVariants.find(v => v.purchasePricePaise > 0)?.purchasePricePaise ??
        0
      const discountPercent = Number((row as { discount_percent?: number }).discount_percent ?? meta.discountPercent ?? 0)
      const discountPaise = Number((row as { discount_paise?: number }).discount_paise ?? meta.discountPaise ?? 0)
      const effectivePricePaise = computeEffectivePricePaise(sellingPricePaise, discountPercent, discountPaise)
      const totalStockGrams = visibleVariants.reduce((sum, v) => {
        const invRemaining =
          v.todayReceivedGrams !== undefined
            ? Math.max(0, v.todayReceivedGrams - (v.todayReservedGrams ?? 0) - (v.todaySoldGrams ?? 0))
            : v.availableQuantityGrams
        return sum + Math.max(v.availableQuantityGrams, invRemaining)
      }, 0)

      const inStock = visibleVariants.some(v => v.active && v.availableQuantityGrams >= v.grams)

      const linkedPrepCodes = prepCodesByProduct.get(row.id) ?? []
      return {
        id: row.id,
        sku: row.sku,
        slug: row.slug,
        nameEn: row.name?.en ?? row.slug,
        nameBn: row.name?.bn ?? '',
        nameHi: (row.name as { hi?: string } | null)?.hi ?? '',
        shortDescription: String((row as { short_description?: string }).short_description ?? meta.shortDescription ?? ''),
        descriptionEn: row.description?.en ?? '',
        descriptionBn: row.description?.bn ?? '',
        descriptionHi: (row.description as { hi?: string } | null)?.hi ?? '',
        categoryId: row.category_id ?? null,
        categoryName: cat?.nameEn ?? 'Fresh Fish',
        categorySlug: cat?.slug ?? 'fresh-fish',
        categoryActive,
        extraCategoryIds: Array.isArray(meta.extraCategoryIds)
          ? meta.extraCategoryIds
          : row.category_id
          ? [row.category_id]
          : [],
        imagePath: row.image_path ?? null,
        galleryPaths: meta.galleryPaths ?? [],
        active: !!row.active,
        archived,
        featured: !!row.featured,
        bestSeller: Boolean((row as { best_seller?: boolean }).best_seller ?? meta.bestSeller),
        newArrival: Boolean((row as { new_arrival?: boolean }).new_arrival ?? meta.newArrival),
        premium: Boolean((row as { premium?: boolean }).premium ?? meta.premium),
        bonelessAllowed: !!row.boneless_allowed,
        weightBasis: ((row as { weight_basis?: string }).weight_basis ?? meta.weightBasis ?? 'pre_cleaning') as
          | 'pre_cleaning'
          | 'cleaned',
        minOrderGrams: Number((row as { min_order_grams?: number }).min_order_grams ?? meta.minOrderGrams ?? 250),
        maxOrderGrams: Number((row as { max_order_grams?: number }).max_order_grams ?? meta.maxOrderGrams ?? 10000),
        fishSource: String((row as { fish_source?: string }).fish_source ?? meta.fishSource ?? ''),
        storageInstructions: String(
          (row as { storage_instructions?: string }).storage_instructions ?? meta.storageInstructions ?? ''
        ),
        allergenInfo: String((row as { allergen_info?: string }).allergen_info ?? meta.allergenInfo ?? ''),
        seoTitle: String((row as { seo_title?: string }).seo_title ?? meta.seoTitle ?? ''),
        seoDescription: String((row as { seo_description?: string }).seo_description ?? meta.seoDescription ?? ''),
        supplierId: ((row as { supplier_id?: string | null }).supplier_id ?? meta.supplierId ?? null) as string | null,
        aliases: Array.isArray(meta.aliases) ? meta.aliases : [],
        sortOrder: Number((row as { sort_order?: number }).sort_order ?? meta.sortOrder ?? 0),
        purchasePricePaise,
        regularPricePaise: Number(
          (row as { regular_price_paise?: number }).regular_price_paise ?? meta.regularPricePaise ?? sellingPricePaise
        ),
        sellingPricePaise,
        discountPercent,
        discountPaise,
        effectivePricePaise,
        variants: visibleVariants,
        preparationCodes: linkedPrepCodes,
        totalStockGrams,
        inStock,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }
    })
    .filter(product => {
      if (includeInactive) return true
      return product.active && !product.archived && product.categoryActive
    })
    .sort((a, b) => Number(b.featured) - Number(a.featured) || a.sortOrder - b.sortOrder || a.nameEn.localeCompare(b.nameEn))

  void categoryById
  return { categories, products, preparationOptions: prepOptions }
}

export async function loadDeliveryDataset(admin: SupabaseClient, includeInactive = false, config?: {delivery_extras?:Partial<DeliveryExtras>;operating_settings?:Partial<typeof defaultOperatingSettings>}, validationOnly = false) {
  const [areasRes, extras, operating] = await Promise.all([
    admin.from('service_areas').select('*').order('name', { ascending: true }),
    config ? {localities:[],closures:[],capacityOverrides:[],...config.delivery_extras} : readBusinessSetting<DeliveryExtras>(admin, 'delivery_extras', {
      localities: [],
      closures: [],
      capacityOverrides: [],
    }, true),
    config || validationOnly ? {...defaultOperatingSettings,...config?.operating_settings} : readBusinessSetting(admin, 'operating_settings', defaultOperatingSettings, true),
  ])

  if (areasRes.error) {
    throw areasRes.error
  }
  if (areasRes.data?.length && !('boundary_geometry' in areasRes.data[0])) {
    throw { code: '42703', message: 'service_areas.boundary_geometry is missing' }
  }

  const zones: ServiceAreaRecord[] = (areasRes.data ?? [])
    .map(row => {
      const boundary = (row.boundary && typeof row.boundary === 'object' ? row.boundary : {}) as Record<string, unknown>
      const archived = Boolean((row as { archived?: boolean }).archived ?? boundary.archived)
      return {
        id: row.id,
        name: row.name,
        pin: row.pin,
        supportedPins: Array.isArray(boundary.supportedPins)
          ? boundary.supportedPins.filter((p): p is string => typeof p === 'string' && /^\d{6}$/.test(p))
          : undefined,
        aliases: Array.isArray(boundary.aliases) ? boundary.aliases.filter((a): a is string => typeof a === 'string') : [],
        boundaryGeometry: row.boundary_geometry ?? null,
        city: String((row as { city?: string }).city ?? boundary.city ?? 'Kolkata'),
        state: String((row as { state?: string }).state ?? boundary.state ?? 'West Bengal'),
        country: String((row as { country?: string }).country ?? boundary.country ?? 'India'),
        coverage: (
          ((row as { coverage?: string }).coverage ?? boundary.coverage) === 'full' ? 'full' : 'localities'
        ) as 'localities' | 'full',
        active: !!row.active,
        archived,
        deliveryFeePaise: row.delivery_fee_paise ?? 0,
        minimumOrderPaise: Number(
          (row as { minimum_order_paise?: number }).minimum_order_paise ?? boundary.minimumOrderPaise ?? 19900
        ),
        freeDeliveryAbovePaise:
          (row as { free_delivery_above_paise?: number | null }).free_delivery_above_paise ??
          (typeof boundary.freeDeliveryAbovePaise === 'number' ? boundary.freeDeliveryAbovePaise : null),
        dailyCapacity: row.daily_capacity ?? 30,
        cutoffTime:
          ((row as { cutoff_time?: string | null }).cutoff_time ?? (boundary.cutoffTime as string | undefined)) || undefined,
        windowStart:
          ((row as { window_start?: string | null }).window_start ?? (boundary.windowStart as string | undefined)) || undefined,
        windowEnd:
          ((row as { window_end?: string | null }).window_end ?? (boundary.windowEnd as string | undefined)) || undefined,
        notes: ((row as { notes?: string | null }).notes ?? (boundary.notes as string | undefined)) || undefined,
      }
    })
    .filter(zone => (includeInactive ? true : zone.active && !zone.archived))

  const localities = includeInactive
    ? extras.localities.filter(l => !l.archived)
    : extras.localities.filter(l => l.active && !l.archived)

  const closures = includeInactive ? extras.closures : extras.closures.filter(c => c.active)

  return {
    zones,
    localities,
    closures,
    capacityOverrides: extras.capacityOverrides,
    operating,
  }
}

export async function loadStorefrontDataset(admin: SupabaseClient) {
  const [catalogData, deliveryData, websiteContent, banners, paymentSettings, featureFlags] = await Promise.all([
    loadCatalogDataset(admin, false),
    loadDeliveryDataset(admin, false),
    readBusinessSetting(admin, 'website_content', defaultWebsiteContent),
    readBusinessSetting<HomepageBanner[]>(admin, 'homepage_banners', defaultHomepageBanners),
    readBusinessSetting(admin, 'payment_settings', defaultPaymentSettings),
    readBusinessSetting(admin, 'feature_flags', defaultFeatureFlags),
  ])

  // Load capacity counts for upcoming dates (non-cancelled, non-delivered? all active orders)
  const today = new Date().toISOString().slice(0, 10)
  const { data: orderCountsData } = await admin
    .from('orders')
    .select('service_area_id, delivery_date, status')
    .gte('delivery_date', today)
    .neq('status', 'cancelled')

  const ratings = featureFlags.reviewsEnabled
    ? (await admin.from('product_ratings').select('product_id,average')).data : []
  const averages = new Map(ratings?.map(row => [row.product_id, row.average]))
  // Load active public coupons if migration 0003 is present
  let publicCoupons: CouponRecord[] = []
  const couponsRes = await admin
    .from('coupons')
    .select('*')
    .eq('active', true)
    .order('created_at', { ascending: false })

  if (!couponsRes.error && couponsRes.data) {
    const nowMs = Date.now()
    publicCoupons = couponsRes.data
      .filter(c => (!c.starts_at || Date.parse(c.starts_at) <= nowMs) && (!c.ends_at || Date.parse(c.ends_at) >= nowMs))
      .map(c => ({
        id: c.id,
        code: c.code,
        title: c.code,
        description:
          c.discount_percent != null
            ? `${c.discount_percent}% off`
            : `₹${Math.round((c.discount_paise ?? 0) / 100)} off`,
        discountPercent: c.discount_percent ?? null,
        discountPaise: c.discount_paise ?? null,
        minimumOrderPaise: c.minimum_order_paise ?? 0,
        maxRedemptions: c.max_redemptions ?? null,
        redeemedCount: c.redeemed_count ?? 0,
        active: !!c.active,
        startsAt: c.starts_at ?? null,
        endsAt: c.ends_at ?? null,
      }))
  }

  const bookedByDateAndZone: Record<string, number> = {}
  const bookedByDateTotal: Record<string, number> = {}
  for (const row of orderCountsData ?? []) {
    const key = `${row.delivery_date}:${row.service_area_id}`
    bookedByDateAndZone[key] = (bookedByDateAndZone[key] ?? 0) + 1
    bookedByDateTotal[row.delivery_date] = (bookedByDateTotal[row.delivery_date] ?? 0) + 1
  }

  // Never expose private purchase costs or supplier IDs on the public storefront endpoint
  const publicProducts = catalogData.products.map(p => ({
    ...p,
    purchasePricePaise: 0,
    supplierId: null,
    variants: p.variants.map(v => ({ ...v, purchasePricePaise: 0 })),
  }))

  const combos = await readBusinessSetting<Array<{ id: string; slug: string; nameEn: string; description: string; imagePath: string; items: Array<{ productId: string; grams: number; quantity: number }>; regularPricePaise: number; sellingPricePaise: number; discountPercent: number; active: boolean; featured: boolean }>>(
    admin,
    'combo_packs',
    []
  )

  return {
    categories: catalogData.categories,
    products: publicProducts.map(p => ({ ...p, averageRating: averages.get(p.id), reviewsEnabled: featureFlags.reviewsEnabled })),
    combos: combos.filter(c => c.active && c.items.length > 0 && c.sellingPricePaise > 0),
    preparationOptions: catalogData.preparationOptions,
    delivery: {
      ...deliveryData,
      bookedByDateAndZone,
      bookedByDateTotal,
    },
    websiteContent: {
      ...websiteContent,
      contact: {
        ...websiteContent.contact,
        email: websiteContent.contact.email?.trim().toLowerCase() === 'hello@tazamachh.in'
          ? 'hello@rojfresh.in'
          : websiteContent.contact.email,
      },
      aboutEyebrow: currentBrandText(websiteContent.aboutEyebrow),
      aboutBody: currentBrandText(websiteContent.aboutBody),
    },
    banners: banners.filter(b => b.active).sort((a, b) => a.sortOrder - b.sortOrder).map(b => ({
      ...b,
      eyebrow: currentBrandText(b.eyebrow),
      title: currentBrandText(b.title),
      subtitle: currentBrandText(b.subtitle),
      ctaLabel: currentBrandText(b.ctaLabel),
    })),
    paymentSettings: {...paymentSettings, onlineEnabled:false},
    featureFlags,

    publicCoupons,
  }
}
