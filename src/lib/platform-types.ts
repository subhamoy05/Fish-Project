export type WebsiteHero = {
  kicker: string
  headlinePrefix: string
  headlineEmphasis: string
  subtitle: string
  primaryCtaLabel: string
  primaryCtaHref: string
  secondaryCtaLabel: string
  secondaryCtaHref: string
}

export type WebsiteTrustBadge = {
  id: string
  icon: 'fish' | 'badge' | 'scissors' | 'truck' | 'shield'
  label: string
}

export type WebsiteJourneyStep = {
  title: string
  copy: string
}

export type WebsiteFaqItem = {
  question: string
  answer: string
}

export type WebsiteContentConfig = {
  announcementPrefix: string
  announcementHighlight: string
  hero: WebsiteHero
  trustBadges: WebsiteTrustBadge[]
  categoriesEyebrow: string
  categoriesTitle: string
  catchEyebrow: string
  catchTitle: string
  catchSubtitle: string
  journeyEyebrow: string
  journeyTitle: string
  journeyImagePath: string
  journeySteps: WebsiteJourneyStep[]
  aboutEyebrow: string
  aboutTitle: string
  aboutBody: string
  aboutPoints: string[]
  faqEyebrow: string
  faqTitle: string
  faqs: WebsiteFaqItem[]
  contact: {
    email: string
    phone: string
    location: string
    instagramUrl: string
    whatsappUrl: string
    footerTagline: string
  }
}

export type HomepageBanner = {
  id: string
  slug: string
  placement: 'premium_section' | 'offer_banner' | 'promo_strip'
  eyebrow: string
  title: string
  subtitle: string
  ctaLabel: string
  ctaHref: string
  imagePath: string
  active: boolean
  sortOrder: number
}

export type OperatingSettingsConfig = {
  storeOpen: boolean
  cutoff: string
  deliveryStart: string
  deliveryEnd: string
  dailyCapacity: number
  weekdays: number[]
  holidays: string[]
  suspended: boolean
  businessName: string
  legalName: string
  gstNumber: string
  fssaiLicense: string
}

export type PaymentSettingsConfig = {
  codEnabled: boolean
  codLabel: string
  codDescription: string
  onlineEnabled: boolean
  onlineLabel: string
  onlineDescription: string
  upiId: string
  currency: 'INR'
}

export type FeatureFlagsConfig = {
  reviewsEnabled: boolean
  couponsEnabled: boolean
  customerAccountsEnabled: boolean
  wishlistEnabled: boolean
  maintenanceMode: boolean
  maintenanceMessage: string
}

export type DeliveryLocalityRecord = {
  id: string
  zoneId: string
  name: string
  aliases: string[]
  active: boolean
  archived?: boolean
  verified?: boolean
}

export type DeliveryClosureRecord = {
  id: string
  zoneId?: string
  localityId?: string
  start: string
  end: string
  reason: string
  active: boolean
}

export type DeliveryCapacityOverrideRecord = {
  zoneId: string
  date: string
  limit: number
}

export type ServiceAreaRecord = {
  boundaryGeometry?: import('./map-config').GeoJsonPolygon | null
  id: string
  name: string
  pin: string
  city: string
  state: string
  country: string
  coverage: 'localities' | 'full'
  active: boolean
  archived: boolean
  deliveryFeePaise: number
  minimumOrderPaise: number
  freeDeliveryAbovePaise: number | null
  dailyCapacity: number
  cutoffTime?: string
  windowStart?: string
  windowEnd?: string
  notes?: string
}

export type ProductMetadataOverride = {
  discountPercent?: number
  discountPaise?: number
  archived?: boolean
  sortOrder?: number
  galleryPaths?: string[]
  tags?: string[]
  shortDescription?: string
  regularPricePaise?: number
  minOrderGrams?: number
  maxOrderGrams?: number
  fishSource?: string
  storageInstructions?: string
  allergenInfo?: string
  bestSeller?: boolean
  newArrival?: boolean
  premium?: boolean
  weightBasis?: 'pre_cleaning' | 'cleaned'
  seoTitle?: string
  seoDescription?: string
  supplierId?: string | null
  aliases?: string[]
  extraCategoryIds?: string[]
}

export type ComboPackItem = {
  productId: string
  productName?: string
  grams: number
  quantity: number
}

export type ComboPackRecord = {
  id: string
  slug: string
  nameEn: string
  description: string
  imagePath: string
  items: ComboPackItem[]
  regularPricePaise: number
  sellingPricePaise: number
  discountPercent: number
  active: boolean
  featured: boolean
}

export type SupplierRecord = {
  id: string
  name: string
  contactPerson: string
  phone: string
  location: string
  notes: string
  active: boolean
  createdAt?: string
}

export type StockMovementRecord = {
  id: string
  productId: string
  productName?: string
  variantId: string | null
  movementType: 'received' | 'reserved' | 'sold' | 'damaged' | 'wasted' | 'adjusted' | 'restored'
  quantityGrams: number
  previousGrams: number
  newGrams: number
  reason: string
  actorId: string | null
  createdAt: string
}

export type PriceHistoryRecord = {
  id: string
  productId: string
  productName?: string
  purchasePricePaise: number
  regularPricePaise: number
  sellingPricePaise: number
  discountPercent: number
  actorId: string | null
  createdAt: string
}

export type CategoryMetadataOverride = {
  description?: string
  imagePath?: string
  sortOrder?: number
  archived?: boolean
}

export type CouponRecord = {
  id: string
  code: string
  title: string
  description: string
  discountPercent: number | null
  discountPaise: number | null
  minimumOrderPaise: number
  maxRedemptions: number | null
  redeemedCount: number
  active: boolean
  startsAt: string | null
  endsAt: string | null
  showOnStorefront?: boolean
}

export type ReviewRecord = {
  id: string
  productId: string | null
  productName?: string
  customerId: string | null
  customerName: string
  rating: number
  body: string
  verified: boolean
  published: boolean
  createdAt: string
}

export type NotificationRecord = {
  id: string
  customerId: string | null
  customerName?: string
  channel: 'web' | 'sms' | 'whatsapp' | 'email'
  template: string
  title: string
  message: string
  status: 'queued' | 'sent' | 'failed'
  createdAt: string
}

export type RefundRecord = {
  id: string
  orderId: string
  orderReference?: string
  paymentId: string | null
  amountPaise: number
  reason: string
  status: 'requested' | 'processing' | 'succeeded' | 'failed'
  providerRef: string | null
  createdAt: string
  updatedAt: string
}

export type LiveCategory = {
  id: string
  slug: string
  nameEn: string
  nameBn: string
  description: string
  imagePath: string | null
  active: boolean
  archived: boolean
  sortOrder: number
}

export type LiveVariant = {
  id: string
  productId: string
  grams: number
  purchasePricePaise: number
  sellingPricePaise: number
  availableQuantityGrams: number
  availableFrom: string | null
  active: boolean
  todayReceivedGrams?: number
  todayReservedGrams?: number
  todaySoldGrams?: number
}

export type LivePreparationOption = {
  id: string
  code: string
  nameEn: string
  nameBn: string
  headPreference: string | null
  active: boolean
  chargeType: 'free' | 'fixed' | 'per_kg'
  chargePaise: number
  instructions: string
}

export type LiveProduct = {
  id: string
  sku: string
  slug: string
  nameEn: string
  nameBn: string
  shortDescription: string
  descriptionEn: string
  descriptionBn: string
  categoryId: string | null
  categoryName: string
  categorySlug: string
  categoryActive: boolean
  extraCategoryIds: string[]
  imagePath: string | null
  galleryPaths: string[]
  active: boolean
  archived: boolean
  featured: boolean
  bestSeller: boolean
  newArrival: boolean
  premium: boolean
  bonelessAllowed: boolean
  weightBasis: 'pre_cleaning' | 'cleaned'
  minOrderGrams: number
  maxOrderGrams: number
  fishSource: string
  storageInstructions: string
  allergenInfo: string
  seoTitle: string
  seoDescription: string
  supplierId: string | null
  aliases: string[]
  sortOrder: number
  purchasePricePaise: number
  regularPricePaise: number
  sellingPricePaise: number
  discountPercent: number
  discountPaise: number
  effectivePricePaise: number
  variants: LiveVariant[]
  preparationCodes: string[]
  totalStockGrams: number
  inStock: boolean
  createdAt: string
  updatedAt: string
}
