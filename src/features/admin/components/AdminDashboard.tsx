'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import Image from 'next/image'
import dynamic from 'next/dynamic'
import Link from 'next/link'

import { DashboardSkeleton, ButtonLoader } from '@/components/loading'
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
  Search,
  Bell,
  ExternalLink,
  ChevronDown,
  ShieldCheck,
  Sliders,
  Tag,
  Truck,
  Users,
  X,
} from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminFetch, type AdminDataset } from '@/components/admin/admin-types'
import { DashboardOverview } from './DashboardOverview'
import { OrderDataManagement } from '@/components/admin/OrderDeletion'
const Operations = dynamic(() => import('@/components/delivery/Operations'))
const ProductManagementPanel = dynamic(() => import('@/components/admin/ProductManagementPanel').then(m => m.ProductManagementPanel))
const CancellationsPanel = dynamic(() => import('@/components/admin/CancellationsPanel').then(m => m.CancellationsPanel))
const ComboPacksPanel = dynamic(() => import('@/components/admin/ComboPacksPanel').then(m => m.ComboPacksPanel))
const CategoryPanel = dynamic(() => import('@/components/admin/CatalogInventoryPanels').then(m => m.CategoryPanel))
const InventoryPanel = dynamic(() => import('@/components/admin/CatalogInventoryPanels').then(m => m.InventoryPanel))
const DeliveryPanel = dynamic(() => import('@/components/admin/OrdersDeliveryPanels').then(m => m.DeliveryPanel))
const OrderPanel = dynamic(() => import('@/components/admin/OrdersDeliveryPanels').then(m => m.OrderPanel))
const CustomersOperationsPanel = dynamic(() => import('@/components/admin/OffersCustomersContentPanels').then(m => m.CustomersOperationsPanel))
const OffersBannersPanel = dynamic(() => import('@/components/admin/OffersCustomersContentPanels').then(m => m.OffersBannersPanel))
const ReportsPanel = dynamic(() => import('@/components/admin/OffersCustomersContentPanels').then(m => m.ReportsPanel))
const WebsiteContentSettingsPanel = dynamic(() => import('@/components/admin/OffersCustomersContentPanels').then(m => m.WebsiteContentSettingsPanel))
const AnalyticsSuppliersPanel = dynamic(() => import('@/components/admin/SuperAdminPanels').then(m => m.AnalyticsSuppliersPanel))
const AuditLogsPanel = dynamic(() => import('@/components/admin/SuperAdminPanels').then(m => m.AuditLogsPanel))
const FeatureControlsPanel = dynamic(() => import('@/components/admin/SuperAdminPanels').then(m => m.FeatureControlsPanel))
const StaffPanel = dynamic(() => import('@/components/admin/SuperAdminPanels').then(m => m.StaffPanel))
const SystemHealthPanel = dynamic(() => import('@/components/admin/SuperAdminPanels').then(m => m.SystemHealthPanel))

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

const groups = [
  { label: 'Workspace', ids: ['overview','orders','cancellations','delivery'] },
  { label: 'Catalog', ids: ['products','combos','categories','inventory','offers'] },
  { label: 'Management', ids: ['customers','settings','reports'] },
  { label: 'Super Admin', ids: ['analytics','staff','features','audit','health'] },
]
const independentSections = ['cancellations','analytics','staff','audit','health']

function NavigationGroup({ group, section, collapsed, close }: {
  group: typeof groups[number]; section: string; collapsed: boolean; close: () => void
}) {
  const [expanded, setExpanded] = useState(true)
  const items = [...ADMIN_NAV, ...SUPER_ADMIN_NAV].filter(([id]) => group.ids.includes(id))
    .sort((a, b) => group.ids.indexOf(a[0]) - group.ids.indexOf(b[0]))
  return <div className="admin-nav-group">
    {!collapsed && <button className="admin-group-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {group.label}<ChevronDown size={14} className={expanded ? '' : 'is-closed'} />
    </button>}
    {(collapsed || expanded) && items.map(([id, label, Icon]) =>
      <Link key={id} href={id === 'overview' ? '/admin' : '/admin/' + id} prefetch={false}
        title={collapsed ? label : undefined} aria-label={label} aria-current={section === id ? 'page' : undefined}
        className={section === id ? 'active' : ''} onClick={close}>
        <Icon size={18} strokeWidth={1.8} />{!collapsed && <span>{label}</span>}
      </Link>)}
  </div>
}

export function AdminDashboard({ supabase, section, role, onLogout }: DashboardProps) {
  const isSuperAdmin = role === 'super_admin'
  const router = useRouter()
  const drawer = useRef<HTMLDialogElement>(null)
  const [mobile, setMobile] = useState(false)
  const [desktopCollapsed, setDesktopCollapsed] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [profileOpen, setProfileOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notifications, setNotifications] = useState<{ id: string; template: string; created_at: string }[] | null>(null)
  const [notificationError, setNotificationError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const palette = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const restore = setTimeout(() => setDesktopCollapsed(localStorage.getItem('rojfresh-admin-collapsed') === 'true'), 0)
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => { clearTimeout(restore); window.removeEventListener('keydown', shortcut) }
  }, [])
  useEffect(() => {
    if (searchOpen && !palette.current?.open) palette.current?.showModal()
    if (!searchOpen && palette.current?.open) palette.current.close()
  }, [searchOpen])
  const collapsed = !mobile && desktopCollapsed
  function toggleSidebar() {
    if (mobile) return drawer.current?.showModal()
    const next = !desktopCollapsed
    setDesktopCollapsed(next)
    localStorage.setItem('rojfresh-admin-collapsed', String(next))
  }
  async function showNotifications() {
    setNotificationsOpen(!notificationsOpen)
    setProfileOpen(false)
    if (notificationsOpen) return
    setNotificationError('')
    setNotifications(null)
    try {
      const result = await adminFetch<{ notifications: NonNullable<typeof notifications> }>(supabase, '/api/admin/notifications')
      setNotifications(result.notifications)
    } catch { setNotificationError('Unable to load notifications. Close and retry.') }
  }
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
    if (section === 'overview' || independentSections.includes(section)) { setRefreshKey(k => k + 1); return }
    const version = ++loadVersion.current
    setLoading(true)
    setError('')
    try {
      const dataset = await adminFetch<AdminDataset>(supabase, '/api/admin/bootstrap?section=' + encodeURIComponent(section))
      if (version === loadVersion.current) setData(dataset)
      if (version === loadVersion.current) setUpdatedAt(new Date())
    } catch (err) {
      if (version === loadVersion.current) setError(err instanceof Error ? err.message : 'Could not load dashboard data.')
    } finally {
      if (version === loadVersion.current) setLoading(false)
    }
  }, [supabase, section])

  useEffect(() => {
    if (section === 'overview' || independentSections.includes(section)) return
    const timer = setTimeout(() => {
      void load()
    }, 0)
    return () => clearTimeout(timer)
  }, [load, section])

  useEffect(() => {
    const tables: Record<string, string[]> = {
      products: ['products','product_variants','categories','daily_prices'],
      combos: ['products','product_variants'], categories: ['categories','products'],
      inventory: ['products','product_variants','daily_prices'],
      delivery: ['orders','service_areas'],
      customers: ['profiles','orders'], reports: ['orders','products','product_variants'],
    }
    if (!tables[section]) return
    let refresh: ReturnType<typeof setTimeout>
    function refreshOrders() {
      clearTimeout(refresh)
      refresh = setTimeout(() => section === 'products' ? setRefreshKey(k => k + 1) : void load(), 300)
    }
    const channel = supabase.channel('admin-live-' + section)
    for (const table of tables[section]) channel.on('postgres_changes', { event: '*', schema: 'public', table }, refreshOrders)
    channel.subscribe()

    return () => {
      clearTimeout(refresh)
      void supabase.removeChannel(channel)
    }
  }, [supabase, load, section])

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
          {groups.filter(group => isSuperAdmin || group.label !== 'Super Admin').map(group =>
            <NavigationGroup key={group.label} group={group} section={section} collapsed={collapsed}
              close={() => drawer.current?.close()} />)}
        </nav>
        <button className="admin-logout" aria-label="Log out" title={collapsed ? 'Log out' : undefined} onClick={() => void onLogout()}>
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
          <button className="admin-icon" onClick={toggleSidebar}
            aria-label={mobile ? 'Open navigation' : 'Toggle sidebar'} aria-haspopup={mobile ? 'dialog' : undefined}>
            <Menu size={19} />
          </button>
          <div className="admin-crumb"><Link href="/admin">Workspace</Link><span>/</span><strong>{activeTitle}</strong></div>
          <button className="admin-search-trigger" onClick={() => setSearchOpen(true)}><Search size={17} /><span>Search</span><kbd>Ctrl K</kbd></button>
          <div className="admin-header-actions">
            <button className="admin-icon" aria-label="Refresh data" title="Refresh" onClick={() => ['orders','products'].includes(section) ? setRefreshKey(k => k + 1) : void load()} disabled={section !== 'overview' && !independentSections.includes(section) && loading}>
              {section !== 'overview' && !independentSections.includes(section) && loading ? <ButtonLoader /> : <RefreshCw size={17} />}
            </button>
            <div className="admin-popover-anchor">
              <button className="admin-icon" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => void showNotifications()}><Bell size={18} /></button>
              {notificationsOpen && <div className="admin-popover">
                <strong>Recent notifications</strong>
                {notificationError ? <p role="alert">{notificationError}</p> : notifications === null ? <p>Loading…</p> :
                  notifications.length ? notifications.map(n => <p key={n.id}>{n.template.replaceAll('_',' ')}</p>) : <p>No notifications.</p>}
                <button onClick={() => setNotificationsOpen(false)}>Close</button>
              </div>}
            </div>
            <Link className="admin-icon storefront-link" href="/?view=storefront" prefetch={false} aria-label="Go to home page" title="Go to home page"><ExternalLink size={17} /></Link>
            <div className="admin-popover-anchor">
              <button className="admin-profile" aria-label="Admin profile" aria-expanded={profileOpen} onClick={() => { setProfileOpen(!profileOpen); setNotificationsOpen(false) }}>
                <ShieldCheck size={17} /><span>{isSuperAdmin ? 'Super Admin' : 'Admin'}</span><ChevronDown size={14} />
              </button>
              {profileOpen && <div className="admin-popover"><strong>{isSuperAdmin ? 'Super Admin' : 'Admin'}</strong>
                <Link className="admin-popover-item" href="/?view=storefront" prefetch={false}>Go to home page</Link>
                <a className="admin-popover-item" href="/workspaces">Switch Workspace</a>
                <button className="admin-popover-item" onClick={() => void onLogout()}><LogOut size={16} /> Log out</button></div>}
            </div>
          </div>
        </header>
        <div className="admin-page-heading">
          <h1>{activeTitle}</h1>
          {updatedAt && <small>Updated {updatedAt.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}</small>}
        </div>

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

        {section === 'overview' ? (
          <DashboardOverview supabase={supabase} navigate={setSection} refreshKey={refreshKey} onUpdated={setUpdatedAt} />
        ) : section === 'cancellations' ? (
          <CancellationsPanel key={refreshKey} />
        ) : section === 'analytics' && isSuperAdmin ? (
          <AnalyticsSuppliersPanel key={refreshKey} supabase={supabase} notify={notify} />
        ) : section === 'staff' && isSuperAdmin ? (
          <StaffPanel key={refreshKey} supabase={supabase} notify={notify} />
        ) : section === 'audit' && isSuperAdmin ? (
          <AuditLogsPanel key={refreshKey} supabase={supabase} />
        ) : section === 'health' && isSuperAdmin ? (
          <SystemHealthPanel key={refreshKey} supabase={supabase} />
        ) : !loading && !data ? (
          <button className="btn secondary" onClick={() => void load()}>Retry</button>
        ) : !data ? (
          <DashboardSkeleton />
        ) : section === 'products' ? (
          <ProductManagementPanel
            refreshKey={refreshKey}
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
          <OrderPanel remote refreshKey={refreshKey} superAdmin={isSuperAdmin} zones={data.delivery.zones} supabase={supabase} orders={data.orders} onSaved={load} notify={notify} />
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
          <>
            {isSuperAdmin && <OrderDataManagement supabase={supabase} zones={data.delivery.zones} notify={notify} />}
            <WebsiteContentSettingsPanel supabase={supabase} data={data} onSaved={load} notify={notify} />
          </>
        ) : section === 'reports' ? (
          <ReportsPanel orders={data.orders} products={data.catalog.products} />
        ) : section === 'features' && isSuperAdmin ? (
          <FeatureControlsPanel
            supabase={supabase}
            featureFlags={data.featureFlags}
            onSaved={load}
            notify={notify}
          />
        ) : (
          <section className="form-card">
            <h2>Access Restricted</h2>
            <p className="admin-empty">You do not have permission to view this section.</p>
          </section>
        )}
      </main>
      <dialog ref={palette} className="admin-command" onClose={() => { setSearchOpen(false); setSearch('') }}
        onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
        <div><Search size={18} /><input autoFocus placeholder="Search modules…" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search admin modules" />
          <button onClick={() => setSearchOpen(false)} aria-label="Close search"><X size={18} /></button></div>
        <nav aria-label="Search results">
          {[...ADMIN_NAV, ...(isSuperAdmin ? SUPER_ADMIN_NAV : [])].filter(([,label]) => label.toLowerCase().includes(search.toLowerCase()))
            .map(([id,label,Icon]) => <button key={id} onClick={() => { setSearchOpen(false); setSection(id) }}><Icon size={17} /> {label}</button>)}
          {![...ADMIN_NAV, ...(isSuperAdmin ? SUPER_ADMIN_NAV : [])].some(([,label]) => label.toLowerCase().includes(search.toLowerCase())) && <p>No modules found.</p>}
        </nav>
      </dialog>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
