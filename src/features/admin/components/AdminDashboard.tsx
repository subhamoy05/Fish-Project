'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import Image from 'next/image'

import { DashboardSkeleton, ButtonLoader } from '@/components/loading'
import Operations from '@/components/delivery/Operations'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  BarChart3,
  Boxes,
  ClipboardList,
  FolderTree,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
  Sliders,
  Tag,
  Truck,
  Users,
  X,
} from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminFetch, formatInr, type AdminDataset } from '@/components/admin/admin-types'
import { ProductManagementPanel } from '@/components/admin/ProductManagementPanel'
import { CancellationsPanel } from '@/components/admin/CancellationsPanel'
import { ComboPacksPanel } from '@/components/admin/ComboPacksPanel'
import { CategoryPanel, InventoryPanel } from '@/components/admin/CatalogInventoryPanels'
import { DeliveryPanel, OrderPanel } from '@/components/admin/OrdersDeliveryPanels'
import {
  CustomersOperationsPanel,
  OffersBannersPanel,
  ReportsPanel,
  WebsiteContentSettingsPanel,
} from '@/components/admin/OffersCustomersContentPanels'
import {
  AnalyticsSuppliersPanel,
  AuditLogsPanel,
  FeatureControlsPanel,
  StaffPanel,
  SystemHealthPanel,
} from '@/components/admin/SuperAdminPanels'

type DashboardProps = {
  supabase: SupabaseClient
  section: string
  role: string
  onLogout: () => Promise<void>
}

const ADMIN_NAV = [
  ['overview', 'Overview', LayoutDashboard],
  ['products', 'Products', Package],
  ['combos', 'Combo Packs', Boxes],
  ['categories', 'Categories', FolderTree],
  ['inventory', 'Inventory & Pricing', Boxes],
  ['orders', 'Orders & Fulfillment', ClipboardList],
  ['cancellations', 'Cancellations & Refunds', ClipboardList],
  ['delivery', 'Delivery Management', Truck],
  ['offers', 'Offers, Banners & Coupons', Tag],
  ['customers', 'Customers, Reviews & Support', Users],
  ['settings', 'Website Content & Settings', Globe],
  ['reports', 'Reports & Analytics', BarChart3],
] as const

const SUPER_ADMIN_NAV = [
  ['analytics', 'Profit & Suppliers', BarChart3],
  ['staff', 'Admin & Staff Accounts', ShieldCheck],
  ['features', 'Feature Controls', Sliders],
  ['audit', 'Activity & Audit Logs', ClipboardList],
  ['health', 'System Health', Activity],
] as const

export function AdminDashboard({ supabase, section, role, onLogout }: DashboardProps) {
  const isSuperAdmin = role === 'super_admin'
  const router = useRouter()
  const drawer = useRef<HTMLDialogElement>(null)
  const [mobile, setMobile] = useState(false)
  const [desktopCollapsed, setDesktopCollapsed] = useState(false)
  const collapsed = !mobile && desktopCollapsed
  useEffect(() => {
    const query = window.matchMedia('(max-width: 850px)')
    const sync = () => setMobile(query.matches)
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])
  const setSection = (id: string) => {
    drawer.current?.close()
    router.push(id === 'overview' ? '/admin' : '/admin/' + id)
  }
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [data, setData] = useState<AdminDataset | null>(null)
  const [toast, setToast] = useState('')

  const notify = useCallback((message: string) => {
    setToast(message)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 3000)
    return () => clearTimeout(timer)
  }, [toast])

  const loadVersion = useRef(0)
  const load = useCallback(async () => {
    const version = ++loadVersion.current
    setLoading(true)
    setError('')
    try {
      const dataset = await adminFetch<AdminDataset>(supabase, section === 'orders' ? '/api/admin/bootstrap?history=1' : '/api/admin/bootstrap')
      if (version === loadVersion.current) setData(dataset)
    } catch (err) {
      if (version === loadVersion.current) setError(err instanceof Error ? err.message : 'Could not load dashboard data.')
    } finally {
      if (version === loadVersion.current) setLoading(false)
    }
  }, [supabase, section])

  useEffect(() => {
    const timer = setTimeout(() => {
      void load()
    }, 0)
    return () => clearTimeout(timer)
  }, [load])

  useEffect(() => {
    let refresh: ReturnType<typeof setTimeout>
    function refreshOrders() {
      clearTimeout(refresh)
      refresh = setTimeout(() => void load(), 300)
    }
    const channel = supabase
      .channel('admin-live-operations')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, refreshOrders)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variants' }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_prices' }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service_areas' }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'business_settings' }, () => void load())
      .subscribe()

    return () => {
      clearTimeout(refresh)
      void supabase.removeChannel(channel)
    }
  }, [supabase, load])

  const [tomorrow] = useState(() => {
    const d = new Date(Date.now() + 330 * 60000)
    d.setUTCDate(d.getUTCDate() + 1)
    return d.toISOString().slice(0, 10)
  })

  const stats = (() => {
    const orders = data?.orders ?? []
    const products = data?.catalog.products ?? []
    const activeOrders = orders.filter(o => o.status !== 'cancelled')
    const revenue = activeOrders
      .filter(o => ['paid', 'authorized'].includes(o.paymentStatus))
      .reduce((s, o) => s + o.totalPaise, 0)
    const pending = activeOrders.filter(o =>
      ['pending_payment', 'confirmed', 'procurement_pending', 'procured', 'preparing', 'packed'].includes(o.status)
    ).length
    const tomorrowOrders = activeOrders.filter(o => o.deliveryDate === tomorrow)
    const publishedProducts = products.filter(p => p.active && !p.archived).length
    const lowStockProducts = products.filter(p => p.active && !p.archived && p.totalStockGrams < 2000).length
    return {
      totalOrders: orders.length,
      revenue,
      pending,
      tomorrowCount: tomorrowOrders.length,
      customers: data?.customers.length ?? 0,
      publishedProducts,
      lowStockProducts,
    }
  })()

  const activeTitle =
    [...ADMIN_NAV, ...SUPER_ADMIN_NAV].find(([id]) => id === section)?.[1] ?? 'Administration'

  const sidebar = (
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <strong><Image src="/logo-mark.svg" alt="RojFresh" width={30} height={25} /></strong>
          {!collapsed && (
            <span>
              RojFresh
              <br />
              <small>{isSuperAdmin ? 'Super Admin' : 'Admin Operations'}</small>
            </span>
          )}
          {mobile && (
            <button className="admin-icon" aria-label="Close navigation" onClick={() => drawer.current?.close()}>
              <X size={20} />
            </button>
          )}
        </div>
        <nav aria-label="Admin navigation">
          {ADMIN_NAV.map(([id, label, Icon]) => (
            <button key={id} aria-label={label} aria-current={section === id ? 'page' : undefined} className={section === id ? 'active' : ''} onClick={() => setSection(id)}>
              <Icon size={18} />
              {!collapsed && label}
            </button>
          ))}
          {isSuperAdmin && (
            <>
              {!collapsed && (
                <small style={{ color: '#82ece4', marginTop: 12, paddingInline: 10, fontWeight: 700 }}>
                  SUPER ADMIN
                </small>
              )}
              {SUPER_ADMIN_NAV.map(([id, label, Icon]) => (
                <button key={id} aria-label={label} aria-current={section === id ? 'page' : undefined} className={section === id ? 'active' : ''} onClick={() => setSection(id)}>
                  <Icon size={18} />
                  {!collapsed && label}
                </button>
              ))}
            </>
          )}
        </nav>
        <button className="admin-logout" aria-label="Log out" onClick={() => void onLogout()}>
          <LogOut size={18} />
          {!collapsed && 'Log out'}
        </button>
      </aside>
  )

  return (
    <div className={'admin-shell' + (collapsed ? ' sidebar-collapsed' : '')}>
      {mobile ? (
        <dialog ref={drawer} className="admin-drawer" aria-label="Admin menu"
          onClick={event => {
            if (event.target === event.currentTarget) event.currentTarget.close()
          }}>
          {sidebar}
        </dialog>
      ) : sidebar}
      <main className="admin-main">
        <header className="admin-topbar">
          <button className="admin-icon" onClick={() => mobile ? drawer.current?.showModal() : setDesktopCollapsed(!collapsed)}
            aria-label={mobile ? 'Open navigation' : 'Toggle sidebar'} aria-haspopup={mobile ? 'dialog' : undefined}>
            {mobile || collapsed ? <Menu size={20} /> : <X size={20} />}
          </button>
          <div>
            <span className="eyebrow">
              RojFresh operations · {isSuperAdmin ? 'Super Admin' : 'Admin'}
            </span>
            <h1>{activeTitle}</h1>
            <p className="admin-subtitle">Single-source Supabase database · Asia/Kolkata</p>
          </div>
          <button className="btn secondary" onClick={() => void load()} disabled={loading}>
            {loading && <ButtonLoader />}
            <RefreshCw size={16} /> Refresh
          </button>
        </header>

        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}

        {data?.pendingMigrations?.length ? (
          <div className="notice" role="status" style={{ marginBottom: 16 }}>
            <strong>Pending Database Migration:</strong> {<LocalizedText>{"Apply"}</LocalizedText>}{' '}
            <code>{data.pendingMigrations.join(', ')}</code> in Supabase SQL Editor to enable coupons, reviews, refunds, and notifications tables.
          </div>
        ) : null}

        {!loading && !data ? (
          <button className="btn secondary" onClick={() => void load()}>{<LocalizedText>{"Retry"}</LocalizedText>}</button>
        ) : !data ? (
          <DashboardSkeleton />
        ) : section === 'overview' ? (
          <>
            <div className="admin-metrics">
              <article>
                <ShoppingCart />
                <small>Total orders</small>
                <strong>{stats.totalOrders}</strong>
              </article>
              <article>
                <BarChart3 />
                <small>Collected / authorized</small>
                <strong>{formatInr(stats.revenue)}</strong>
              </article>
              <article>
                <Truck />
                <small>Tomorrow deliveries</small>
                <strong>{stats.tomorrowCount}</strong>
              </article>
              <article>
                <ClipboardList />
                <small>Pending fulfillment</small>
                <strong>{stats.pending}</strong>
              </article>
              <article>
                <Users />
                <small>Registered customers</small>
                <strong>{stats.customers}</strong>
              </article>
              <article>
                <Package />
                <small>Published products</small>
                <strong>{stats.publishedProducts}</strong>
              </article>
              <article>
                <Boxes />
                <small>Low stock (&lt; 2kg)</small>
                <strong>{stats.lowStockProducts}</strong>
              </article>
            </div>
            <div className="admin-grid">
              <section className="form-card">
                <h2>Recent Orders</h2>
                <div className="table-scroller">
                  <table>
                    <thead>
                      <tr>
                        <th>Reference</th>
                        <th>{<LocalizedText>{"Delivery"}</LocalizedText>}</th>
                        <th>{<LocalizedText>{"Status"}</LocalizedText>}</th>
                        <th>{<LocalizedText>{"Payment"}</LocalizedText>}</th>
                        <th>{<LocalizedText>{"Total"}</LocalizedText>}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.orders.filter(o => !o.deletedAt).slice(0, 10).map(o => (
                        <tr key={o.id}>
                          <td>{o.reference}</td>
                          <td>{o.deliveryDate}</td>
                          <td>{o.status.replaceAll('_', ' ')}</td>
                          <td>{o.paymentStatus}</td>
                          <td>{formatInr(o.totalPaise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!data.orders.some(o => !o.deletedAt) && <p className="table-empty">No orders placed yet.</p>}
                </div>
              </section>
              <section className="form-card">
                <h2>Storefront Status</h2>
                <p className="admin-kpi">{stats.publishedProducts}</p>
                <p>
                  {stats.publishedProducts
                    ? 'active products live on the customer website.'
                    : 'No products published yet. Open Products to add and publish fish.'}
                </p>
                <div className="form-actions">
                  <button className="btn primary" onClick={() => setSection('products')}>
                    Manage Products
                  </button>
                  <button className="btn secondary" onClick={() => setSection('delivery')}>
                    Service Areas ({data.delivery.zones.filter(z => z.active).length})
                  </button>
                </div>
              </section>
            </div>
          </>
        ) : section === 'products' ? (
          <ProductManagementPanel
            supabase={supabase}
            products={data.catalog.products}
            categories={data.catalog.categories}
            preparationOptions={data.catalog.preparationOptions}
            onSaved={load}
            notify={notify}
          />
        ) : section === 'combos' ? (
          <ComboPacksPanel supabase={supabase} products={data.catalog.products} notify={notify} />
        ) : section === 'categories' ? (
          <CategoryPanel
            supabase={supabase}
            categories={data.catalog.categories}
            products={data.catalog.products}
            onSaved={load}
            notify={notify}
          />
        ) : section === 'inventory' ? (
          <InventoryPanel
            supabase={supabase}
            products={data.catalog.products}
            onSaved={load}
            notify={notify}
          />
        ) : section === 'orders' ? (
          <OrderPanel superAdmin={isSuperAdmin} zones={data.delivery.zones} supabase={supabase} orders={data.orders} onSaved={load} notify={notify} />
        ) : section === 'cancellations' ? (
          <CancellationsPanel />
        ) : section === 'delivery' ? (
          <><Operations admin><OrderPanel partnersOnly zones={data.delivery.zones} supabase={supabase} orders={data.orders} onSaved={load} notify={notify} /></Operations><DeliveryPanel
            supabase={supabase}
            zones={data.delivery.zones}
            localities={data.delivery.localities}
            closures={data.delivery.closures}
            capacityOverrides={data.delivery.capacityOverrides}
            operating={data.operatingSettings}
            onSaved={load}
            notify={notify}
          /></>
        ) : section === 'offers' ? (
          <OffersBannersPanel
            supabase={supabase}
            banners={data.banners}
            coupons={data.coupons}
            pendingMigrations={data.pendingMigrations}
            onSaved={load}
            notify={notify}
          />
        ) : section === 'customers' ? (
          <CustomersOperationsPanel supabase={supabase} data={data} onSaved={load} notify={notify} />
        ) : section === 'settings' ? (
          <WebsiteContentSettingsPanel supabase={supabase} data={data} onSaved={load} notify={notify} />
        ) : section === 'reports' ? (
          <ReportsPanel orders={data.orders} products={data.catalog.products} />
        ) : section === 'analytics' && isSuperAdmin ? (
          <AnalyticsSuppliersPanel supabase={supabase} notify={notify} />
        ) : section === 'staff' && isSuperAdmin ? (
          <StaffPanel supabase={supabase} notify={notify} />
        ) : section === 'features' && isSuperAdmin ? (
          <FeatureControlsPanel
            supabase={supabase}
            featureFlags={data.featureFlags}
            onSaved={load}
            notify={notify}
          />
        ) : section === 'audit' && isSuperAdmin ? (
          <AuditLogsPanel supabase={supabase} />
        ) : section === 'health' && isSuperAdmin ? (
          <SystemHealthPanel supabase={supabase} />
        ) : (
          <section className="form-card">
            <h2>Access Restricted</h2>
            <p className="admin-empty">You do not have permission to view this section.</p>
          </section>
        )}
      </main>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
