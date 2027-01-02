'use client'
import { PREP_LABEL_MAP } from '@/lib/preparation-labels'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { supabaseBrowser } from '@/lib/supabase-browser'
import {
  defaultFeatureFlags,
  defaultHomepageBanners,
  defaultOperatingSettings,
  defaultPaymentSettings,
  defaultWebsiteContent,
} from '@/lib/platform-defaults'
import type {
  CouponRecord,
  DeliveryCapacityOverrideRecord,
  DeliveryClosureRecord,
  DeliveryLocalityRecord,
  FeatureFlagsConfig,
  HomepageBanner,
  LiveCategory,
  LivePreparationOption,
  LiveProduct,
  OperatingSettingsConfig,
  PaymentSettingsConfig,

  ServiceAreaRecord,
  WebsiteContentConfig,
} from '@/lib/platform-types'
import type { Product } from '@/store'

export type StorefrontProduct = Product & {
  hi?: string
  descriptionBn?: string
  descriptionHi?: string
  averageRating?: number
  reviewsEnabled?: boolean
  uuid: string
  slug: string
  sku: string
  categoryId: string | null
  categorySlug: string
  extraCategoryIds: string[]
  imagePath?: string
  galleryPaths: string[]
  featured: boolean
  bestSeller: boolean
  newArrival: boolean
  premium: boolean
  bonelessAllowed: boolean
  weightBasis: 'pre_cleaning' | 'cleaned'
  shortDescription: string
  storageInstructions: string
  allergenInfo: string
  aliases: string[]
  regularPricePaise: number
  sellingPricePaise: number
  discountPercent: number
  discountPaise: number
  effectivePricePaise: number
  variants: LiveProduct['variants']
  preparationCodes: string[]
  totalStockGrams: number
  inStock: boolean
}

export type StorefrontDataset = {
  categories: LiveCategory[]
  products: StorefrontProduct[]
  preparationOptions: LivePreparationOption[]
  delivery: {
    zones: ServiceAreaRecord[]
    localities: DeliveryLocalityRecord[]
    closures: DeliveryClosureRecord[]
    capacityOverrides: DeliveryCapacityOverrideRecord[]
    operating: OperatingSettingsConfig
    bookedByDateAndZone: Record<string, number>
    bookedByDateTotal: Record<string, number>
  }
  websiteContent: WebsiteContentConfig
  banners: HomepageBanner[]
  paymentSettings: PaymentSettingsConfig
  featureFlags: FeatureFlagsConfig

  publicCoupons: CouponRecord[]
}

function toStorefrontProduct(p: LiveProduct, options: LivePreparationOption[]): StorefrontProduct {
  const available = options.filter(o => o.active && p.preparationCodes.includes(o.code))
  return {
    id: p.slug,
    averageRating: p.averageRating,
    reviewsEnabled: p.reviewsEnabled,
    uuid: p.id,
    slug: p.slug,
    sku: p.sku,
    name: p.nameEn,
    bn: p.nameBn,
    hi: p.nameHi,
    descriptionBn: p.descriptionBn,
    descriptionHi: p.descriptionHi,
    price: p.effectivePricePaise / 100,
    category: p.categoryName,
    categoryId: p.categoryId,
    categorySlug: p.categorySlug,
    extraCategoryIds: p.extraCategoryIds ?? [],
    note: p.descriptionEn,
    shortDescription: p.shortDescription ?? '',
    storageInstructions: p.storageInstructions ?? '',
    allergenInfo: p.allergenInfo ?? '',
    aliases: p.aliases ?? [],
    imagePath: p.imagePath ?? undefined,
    galleryPaths: p.galleryPaths,
    featured: p.featured,
    bestSeller: p.bestSeller,
    newArrival: p.newArrival,
    premium: p.premium,
    bonelessAllowed: p.bonelessAllowed,
    weightBasis: p.weightBasis ?? 'pre_cleaning',
    regularPricePaise: p.regularPricePaise ?? p.sellingPricePaise,
    sellingPricePaise: p.sellingPricePaise,
    discountPercent: p.discountPercent,
    discountPaise: p.discountPaise,
    effectivePricePaise: p.effectivePricePaise,
    variants: p.variants,
    preparationCodes: p.preparationCodes.filter(code => available.some(o => o.code === code)),
    fees: Object.fromEntries(available.map(o => [PREP_LABEL_MAP[o.code], { chargeType:o.chargeType, chargePaise:o.chargePaise }])),
    totalStockGrams: p.totalStockGrams,
    inStock: p.inStock,
    weights: p.variants.filter(v => v.active).map(v => v.grams),
  } as StorefrontProduct
}

const emptyDataset: StorefrontDataset = {
  categories: [],
  products: [],
  preparationOptions: [],
  delivery: {
    zones: [],
    localities: [],
    closures: [],
    capacityOverrides: [],
    operating: defaultOperatingSettings,
    bookedByDateAndZone: {},
    bookedByDateTotal: {},
  },
  websiteContent: defaultWebsiteContent,
  banners: defaultHomepageBanners,
  paymentSettings: defaultPaymentSettings,
  featureFlags: defaultFeatureFlags,

  publicCoupons: [],
}

// Public catalog data can be reused across storefront route mounts.
let catalogCache: { data: StorefrontDataset; fetchedAt: number } | undefined
const catalogCacheMs = 30_000
const catalogListeners = new Set<() => void>()
const subscribeCatalog = (listener: () => void) => {
  catalogListeners.add(listener)
  return () => { catalogListeners.delete(listener) }
}
const getCatalogSnapshot = () => catalogCache
const getServerCatalogSnapshot = () => undefined

export function useStorefrontData() {
  const cached = useSyncExternalStore(subscribeCatalog, getCatalogSnapshot, getServerCatalogSnapshot)
  const [data, setData] = useState<StorefrontDataset>(emptyDataset)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loaded = useRef(false)
  const latestRequest = useRef(0)
  const inFlight = useRef<Promise<StorefrontDataset | undefined> | null>(null)
  const reload = useCallback(async (silent = false) => {
    if (inFlight.current) return inFlight.current
    const run = async () => {
    const request = ++latestRequest.current
    if (!silent && !loaded.current) setLoading(true)
    try {
      const res = await fetch('/api/storefront/bootstrap', { cache: 'no-store', signal: AbortSignal.timeout(12000) })
      const json = (await res.json()) as {
        error?: string
        products?: LiveProduct[]
        categories?: LiveCategory[]
        preparationOptions?: LivePreparationOption[]
        delivery?: StorefrontDataset['delivery']
        websiteContent?: WebsiteContentConfig
        banners?: HomepageBanner[]
        paymentSettings?: PaymentSettingsConfig
        featureFlags?: FeatureFlagsConfig

        publicCoupons?: CouponRecord[]
      }
      if (request !== latestRequest.current) return undefined
      if (!res.ok) {
        throw new Error(json.error ?? 'Unable to load storefront catalog.')
      }
      const snapshot: StorefrontDataset = {
        categories: json.categories ?? [],
        products: (json.products ?? []).map(p => toStorefrontProduct(p, json.preparationOptions ?? [])),
        preparationOptions: json.preparationOptions ?? [],
        delivery: json.delivery ?? emptyDataset.delivery,
        websiteContent: json.websiteContent ?? defaultWebsiteContent,
        banners: json.banners ?? defaultHomepageBanners,
        paymentSettings: json.paymentSettings ?? defaultPaymentSettings,
        featureFlags: json.featureFlags ?? defaultFeatureFlags,

        publicCoupons: json.publicCoupons ?? [],
      }
      loaded.current = true
      catalogCache = { data: snapshot, fetchedAt: Date.now() }
      catalogListeners.forEach(listener => listener())
      setData(snapshot)
      setError('')
      return snapshot
    } catch (err) {
      if (request !== latestRequest.current || loaded.current) return undefined
      setError(err instanceof Error ? err.message : 'Unable to load live storefront data.')
    } finally {
      if (request === latestRequest.current) setLoading(false)
    }
    }
    const request = run()
    inFlight.current = request
    try {
      return await request
    } finally {
      if (inFlight.current === request) inFlight.current = null
    }
  }, [])

  useEffect(() => {
    const initTimer = setTimeout(() => {
      if (catalogCache) {
        loaded.current = true
        if (Date.now() - catalogCache.fetchedAt >= catalogCacheMs) void reload(true)
      } else if (!loaded.current) void reload(false)
    }, 0)
    const client = supabaseBrowser()
    if (!client) return () => clearTimeout(initTimer)

    const channel = client
      .channel('storefront-live-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => void reload(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variants' }, () => void reload(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, () => void reload(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_prices' }, () => void reload(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_inventory' }, () => void reload(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service_areas' }, () => void reload(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'business_settings' }, () => void reload(true))
      .subscribe()

    const refreshRatings = () => void reload(true)
    window.addEventListener('reviews-changed', refreshRatings)
    window.addEventListener('focus', refreshRatings)
    return () => {
      window.removeEventListener('reviews-changed', refreshRatings)
      window.removeEventListener('focus', refreshRatings)
      clearTimeout(initTimer)
      void client.removeChannel(channel)
    }
  }, [reload])

  const current = cached?.data ?? data
  return { data: current, products: current.products, loading: loading && !cached, error, reload }
}

export function useLiveCatalog() {
  const { products, loading, error, reload } = useStorefrontData()
  return { products, loading, error, reload }
}
