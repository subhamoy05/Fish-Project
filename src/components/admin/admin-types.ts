import { timedFetch } from '@/lib/timed-fetch'
import type { SupabaseClient } from '@supabase/supabase-js'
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
} from '../../lib/platform-types'

export type AdminOrder = {
  deletedAt?: string | null
  deletedBy?: string | null
  canArchive?: boolean
  deliveryPartnerId?: string | null
  id: string
  reference: string
  customerId: string
  status: string
  paymentStatus: string
  deliveryDate: string
  deliveryWindow: string
  subtotalPaise: number
  discountPaise: number
  deliveryFeePaise: number
  totalPaise: number
  createdAt: string
  updatedAt: string
  customer?: { id?: string; full_name?: string; mobile_e164?: string } | null
  address?: { address_line?: string; locality?: string; pin?: string } | null
  serviceArea?: { id?: string; name?: string; pin?: string } | null
  payments?: Array<{ id: string; provider: string; status: string; amount_paise: number; provider_payment_id?: string }>
  history?: Array<{ id: string; from_status: string | null; to_status: string; note: string | null; created_at: string }>
  items?: Array<{
    id: string
    productId: string
    variantId: string
    grossGrams: number
    unitPricePaise: number
    quantity: number
    preparation?: { code?: string; label?: string }
    product?: { id?: string; slug?: string; name?: { en?: string }; image_path?: string | null } | null
  }>
}

export type AdminCustomer = {
  id: string
  fullName: string
  email?: string
  mobileE164: string
  preferredLanguage: string
  status?: string
  termsAcceptedAt?: string | null
  deletionRequestedAt?: string | null
  scheduledDeletionAt?: string | null
  accountStatus?: 'active' | 'pending_deletion' | 'deleting'
  createdAt: string
  orderCount: number
  lifetimeSpendPaise: number
  addresses: Array<{ id: string; label: string; address_line: string; locality: string; pin: string }>
}

export type AdminDataset = {
  roles: string[]
  userId: string
  email: string
  catalog: {
    categories: LiveCategory[]
    products: LiveProduct[]
    preparationOptions: LivePreparationOption[]
  }
  delivery: {
    zones: ServiceAreaRecord[]
    localities: DeliveryLocalityRecord[]
    closures: DeliveryClosureRecord[]
    capacityOverrides: DeliveryCapacityOverrideRecord[]
    operating: OperatingSettingsConfig
  }
  orders: AdminOrder[]
  customers: AdminCustomer[]
  banners: HomepageBanner[]
  coupons: Array<{
    id: string
    code: string
    discount_percent: number | null
    discount_paise: number | null
    minimum_order_paise: number
    max_redemptions: number | null
    redeemed_count: number
    active: boolean
    starts_at: string | null
    ends_at: string | null
  }>

  refunds: Array<{
    id: string
    order_id: string
    payment_id: string | null
    amount_paise: number
    reason: string
    status: string
    created_at: string
    orders?: { reference?: string } | null
  }>
  notifications: Array<{
    id: string
    customer_id: string
    channel: string
    template: string
    payload?: { title?: string; message?: string }
    status: string
    created_at: string
    profiles?: { full_name?: string; mobile_e164?: string } | null
  }>
  tickets: Array<{
    id: string
    customer_id: string
    order_id: string | null
    subject: string
    category: string
    status: string
    priority: string
    created_at: string
    profiles?: { full_name?: string; mobile_e164?: string } | null
  }>
  websiteContent: WebsiteContentConfig
  operatingSettings: OperatingSettingsConfig
  paymentSettings: PaymentSettingsConfig
  featureFlags: FeatureFlagsConfig
  pendingMigrations: string[]
}

export type StaffMember = {
  deliverySetup?: 'unverified' | 'unlinked' | 'linked' | 'suspended'
  id: string
  email: string
  fullName: string
  mobileE164: string
  roles: string[]
  suspended: boolean
  lastSignInAt: string | null
  createdAt: string
}

export type AuditLogEntry = {
  id: string
  actor_id: string | null
  action: string
  entity: string
  entity_id: string | null
  metadata: Record<string, unknown>
  created_at: string
  profiles?: { full_name?: string; mobile_e164?: string } | null
}

export type HealthReport = {
  healthy: boolean
  checkedAt: string
  supabaseConfigured: boolean
  storageBuckets: Array<{ id: string; public: boolean }>
  tableStatus: Array<{ table: string; present: boolean; count: number; note: string }>
}

const pendingReads = new Map<string, { promise: Promise<unknown>; controller: AbortController }>()
export function clearAdminRequests() {
  for (const request of pendingReads.values()) request.controller.abort()
  pendingReads.clear()
}

export async function adminFetch<T>(
  supabase: SupabaseClient,
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session?.access_token) {
    throw new Error('Admin session expired. Please sign in again.')
  }
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${session.access_token}`)
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const read = async (signal?: AbortSignal) => {
    const res = await timedFetch(url, { ...init, ...(signal ? { signal } : {}), headers, cache: 'no-store' })
    const json = (await res.json().catch(() => ({}))) as T & { error?: string }
    if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`)
    return json
  }
  // Signal-owned requests remain independently cancellable. Never deduplicate mutations.
  if ((init.method && init.method.toUpperCase() !== 'GET') || init.signal) return read()
  const key = session.access_token + ':' + url
  const existing = pendingReads.get(key)
  if (existing) return existing.promise as Promise<T>
  const controller = new AbortController()
  const promise = read(controller.signal)
  pendingReads.set(key, { promise, controller })
  try { return await promise } finally {
    if (pendingReads.get(key)?.promise === promise) pendingReads.delete(key)
  }
}

export const formatInr = (paise: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format((paise || 0) / 100)

export const STUDIO_FISH_IMAGES = [
  '/fish/rohu.webp',
  '/fish/katla.webp',
  '/fish/hilsa.webp',
  '/fish/prawns.webp',
  '/fish/bhetki.webp',
  '/fish/pabda.webp',
  '/fish/tangra.webp',
  '/fish/pomfret.webp',
  '/fish/market.webp',
] as const

export type { CouponRecord }
