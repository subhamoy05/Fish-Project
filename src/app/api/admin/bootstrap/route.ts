import {snapshotAddress} from '../../../../lib/delivery-snapshot'
import { NextResponse } from 'next/server'
import {
  defaultFeatureFlags,
  defaultHomepageBanners,
  defaultOperatingSettings,
  defaultPaymentSettings,
  defaultWebsiteContent,
} from '../../../../lib/platform-defaults'
import type { HomepageBanner } from '../../../../lib/platform-types'
import { loadCatalogDataset, loadDeliveryDataset } from '../../../../lib/storefront-data'
import {
  STAFF_ROLES,
  isMissingTableError,
  readBusinessSetting,
  requireStaffRole,
} from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const params = new URL(request.url).searchParams
  const section = params.get('section') ?? 'legacy'
  const needs = (...sections: string[]) => section === 'legacy' || (section !== 'customers' && sections.includes(section))
  const history = params.get('history') === '1'
  const empty = { data: [], error: null }
  const orderQuery = () => auth.admin.from('orders')
        .select(
          'id,reference,customer_id,status,payment_status,delivery_partner_id,delivery_date,delivery_window,subtotal_paise,discount_paise,delivery_fee_paise,total_paise,created_at,updated_at,deleted_at,deleted_by,delivery_address_snapshot,order_can_archive,customer_addresses(address_line,locality,pin),service_areas(id,name,pin),profiles(id,full_name,mobile_e164),payments(id,provider,status,amount_paise,provider_payment_id),order_status_history(id,from_status,to_status,note,created_at),order_items(id,product_id,variant_id,preparation,gross_grams,unit_price_paise,quantity,products(id,slug,name,image_path))'
        )
        .order('created_at', { ascending: false })
  async function loadOrders() {
    if (!history) return orderQuery().limit(200)
    const first = await orderQuery().order('id').range(0,199)
    if (first.error) return first
    while (first.data.length && first.data.length % 200 === 0) {
      const offset = first.data.length
      const page = await orderQuery().order('id').range(offset,offset+199)
      if (page.error) return page
      if (!page.data.length) break
      first.data.push(...page.data)
    }
    return first
  }
  try {
    const [
      catalogData,
      deliveryData,
      websiteContent,
      banners,
      operatingSettings,
      paymentSettings,
      featureFlags,
      ordersRes,
      profilesRes,
      addressesRes,
      ticketsRes,
    ] = await Promise.all([
      needs('products') ? loadCatalogDataset(auth.admin, true, undefined, []) :
        needs('combos','categories','inventory','reports') ? loadCatalogDataset(auth.admin, true) : { categories: [], products: [], preparationOptions: [] },
      needs('orders','delivery') ? loadDeliveryDataset(auth.admin, true) : { zones: [], localities: [], closures: [], capacityOverrides: [], operating: defaultOperatingSettings },
      needs('settings') ? readBusinessSetting(auth.admin, 'website_content', defaultWebsiteContent) : defaultWebsiteContent,
      needs('offers','settings') ? readBusinessSetting<HomepageBanner[]>(auth.admin, 'homepage_banners', defaultHomepageBanners) : defaultHomepageBanners,
      needs('settings','delivery') ? readBusinessSetting(auth.admin, 'operating_settings', defaultOperatingSettings) : defaultOperatingSettings,
      needs('settings') ? readBusinessSetting(auth.admin, 'payment_settings', defaultPaymentSettings) : defaultPaymentSettings,
      needs('features') ? readBusinessSetting(auth.admin, 'feature_flags', defaultFeatureFlags) : defaultFeatureFlags,
      needs('delivery','customer-payments','reports') ? loadOrders() : empty,
      needs('customer-notifications') ? auth.admin.from('profiles').select('id,full_name,email,mobile_e164,preferred_language,status,terms_accepted_at,deletion_requested_at,created_at').order('created_at', { ascending: false }).limit(200) : empty,
      needs('customers') ? auth.admin.from('customer_addresses').select('id,customer_id,label,address_line,locality,pin').is('deleted_at', null) : empty,
      needs('customer-tickets') ? auth.admin.from('support_tickets').select('id,customer_id,order_id,subject,category,status,priority,created_at,profiles(full_name,mobile_e164)').order('created_at', { ascending: false }).limit(100) : empty,
    ])

    if (ordersRes.error) throw new Error(ordersRes.error.message)
    if (profilesRes.error) throw new Error(profilesRes.error.message)

    // Optional tables from migration 0003 (check gracefully without crashing dashboard)
    const [couponsRes, refundsRes, notificationsRes] = await Promise.all([
      needs('offers') ? auth.admin.from('coupons').select('*').order('created_at', { ascending: false }) : empty,

      needs('legacy') ? auth.admin.from('refunds').select('*, orders(reference)').order('created_at', { ascending: false }).limit(100) : empty,
      needs('customer-notifications') ? auth.admin.from('notifications').select('id,customer_id,channel,template,payload,status,created_at,profiles(full_name,mobile_e164)').order('created_at', { ascending: false }).limit(100) : empty,
    ])

    const pendingMigrations: string[] = []
    if (
      isMissingTableError(couponsRes.error) ||

      isMissingTableError(refundsRes.error) ||
      isMissingTableError(notificationsRes.error)
    ) {
      pendingMigrations.push('202612140003_production_hardening.sql')
    }

    const addressesByCustomer = new Map<string, unknown[]>()
    for (const addr of addressesRes.data ?? []) {
      const list = addressesByCustomer.get(addr.customer_id) ?? []
      list.push(addr)
      addressesByCustomer.set(addr.customer_id, list)
    }

    const deletedByNames = new Map((profilesRes.data ?? []).map(p => [p.id, p.full_name]))
    const missingActors = [...new Set((ordersRes.data ?? []).map(o => o.deleted_by)
      .filter(id => id && !deletedByNames.has(id)))]
    if (history && missingActors.length) {
      const { data } = await auth.admin.from('profiles').select('id,full_name').in('id', missingActors)
      for (const actor of data ?? []) deletedByNames.set(actor.id, actor.full_name)
    }
    const orderCountsByCustomer = new Map<string, { count: number; totalPaise: number }>()
    const orders = (ordersRes.data ?? []).map(row => {
      const prev = orderCountsByCustomer.get(row.customer_id) ?? { count: 0, totalPaise: 0 }
      orderCountsByCustomer.set(row.customer_id, {
        count: prev.count + 1,
        totalPaise: prev.totalPaise + (row.status !== 'cancelled' ? row.total_paise ?? 0 : 0),
      })
      return {
        id: row.id,
        deletedAt: row.deleted_at,
        deletedBy: deletedByNames.get(row.deleted_by) || row.deleted_by,
        canArchive: row.order_can_archive,
        reference: row.reference,
        customerId: row.customer_id,
        status: row.status,
        paymentStatus: row.payment_status,
        deliveryPartnerId:row.delivery_partner_id,
        deliveryDate: row.delivery_date,
        deliveryWindow: row.delivery_window,
        subtotalPaise: row.subtotal_paise,
        discountPaise: row.discount_paise,
        deliveryFeePaise: row.delivery_fee_paise,
        totalPaise: row.total_paise,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        customer: Array.isArray(row.profiles) ? row.profiles[0] : row.profiles,
        address: row.delivery_address_snapshot ? snapshotAddress(row.delivery_address_snapshot) : Array.isArray(row.customer_addresses) ? row.customer_addresses[0] : row.customer_addresses,
        serviceArea: Array.isArray(row.service_areas) ? row.service_areas[0] : row.service_areas,
        payments: row.payments ?? [],
        history: row.order_status_history ?? [],
        items: (row.order_items ?? []).map((item: Record<string, unknown>) => ({
          id: item.id,
          productId: item.product_id,
          variantId: item.variant_id,
          preparation: item.preparation,
          grossGrams: item.gross_grams,
          unitPricePaise: item.unit_price_paise,
          quantity: item.quantity,
          product: Array.isArray(item.products) ? item.products[0] : item.products,
        })),
      }
    })

    const customers = (profilesRes.data ?? []).map(p => ({
      id: p.id,
      fullName: p.full_name ?? '',
      email: p.email ?? '',
      mobileE164: p.mobile_e164 ?? '',
      preferredLanguage: p.preferred_language ?? 'en',
      status: p.status ?? 'active',
      termsAcceptedAt: p.terms_accepted_at ?? null,
      deletionRequestedAt: p.deletion_requested_at ?? null,
      createdAt: p.created_at,
      orderCount: orderCountsByCustomer.get(p.id)?.count ?? 0,
      lifetimeSpendPaise: orderCountsByCustomer.get(p.id)?.totalPaise ?? 0,
      addresses: addressesByCustomer.get(p.id) ?? [],
    }))

    return NextResponse.json(
      {
        roles: auth.roles,
        userId: auth.user.id,
        email: auth.user.email ?? '',
        catalog: catalogData,
        delivery: deliveryData,
        orders,
        customers,
        banners,
        coupons: couponsRes.error ? [] : couponsRes.data ?? [],

        refunds: refundsRes.error ? [] : refundsRes.data ?? [],
        notifications: notificationsRes.error ? [] : notificationsRes.data ?? [],
        tickets: ticketsRes.error ? [] : ticketsRes.data ?? [],
        websiteContent,
        operatingSettings,
        paymentSettings,
        featureFlags,
        pendingMigrations,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load admin data.' },
      { status: 500 }
    )
  }
}
