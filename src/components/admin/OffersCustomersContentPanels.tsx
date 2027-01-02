'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { ReviewAdmin } from '@/components/Reviews'
import { UploadProgress, BusyLabel } from '@/components/loading'
import { Fragment, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Plus, Trash2, Upload } from 'lucide-react'
import type { HomepageBanner } from '../../lib/platform-types'
import { STUDIO_FISH_IMAGES, adminFetch, formatInr, type AdminDataset } from './admin-types'

export function OffersBannersPanel({
  supabase,
  banners,
  coupons,
  pendingMigrations,
  onSaved,
  notify,
}: {
  supabase: SupabaseClient
  banners: HomepageBanner[]
  coupons: AdminDataset['coupons']
  pendingMigrations: string[]
  onSaved: () => Promise<void>
  notify: (msg: string) => void
}) {
  const [bannerDraft, setBannerDraft] = useState<Partial<HomepageBanner> | null>(null)
  const [couponDraft, setCouponDraft] = useState<{
    id?: string
    code: string
    discountPercent: string
    discountRupees: string
    minimumOrderRupees: string
    maxRedemptions: string
    active: boolean
  } | null>(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('create') === 'coupon'
    ? { code: '', discountPercent: '10', discountRupees: '', minimumOrderRupees: '199', maxRedemptions: '', active: true }
    : null)
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)

  async function saveBanner(e: FormEvent) {
    e.preventDefault()
    if (!bannerDraft) return
    setError('')
    try {
      await adminFetch(supabase, '/api/admin/offers', {
        method: 'POST',
        body: JSON.stringify({ kind: 'banner', banner: bannerDraft }),
      })
      notify('Homepage banner saved and synced')
      setBannerDraft(null)
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save banner.')
    }
  }

  async function saveCoupon(e: FormEvent) {
    e.preventDefault()
    if (!couponDraft) return
    setError('')
    try {
      await adminFetch(supabase, '/api/admin/offers', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'coupon',
          coupon: {
            id: couponDraft.id,
            code: couponDraft.code.trim().toUpperCase(),
            discountPercent: couponDraft.discountPercent ? Number(couponDraft.discountPercent) : null,
            discountPaise: couponDraft.discountRupees ? Math.round(Number(couponDraft.discountRupees) * 100) : null,
            minimumOrderPaise: Math.round((Number(couponDraft.minimumOrderRupees) || 0) * 100),
            maxRedemptions: couponDraft.maxRedemptions ? Number(couponDraft.maxRedemptions) : null,
            active: couponDraft.active,
          },
        }),
      })
      notify('Coupon saved')
      setCouponDraft(null)
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save coupon.')
    }
  }

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <section className="form-card">
        <div className="panel-head">
          <h2>Homepage Promotional Banners &amp; Offers</h2>
          <button
            type="button"
            className="btn primary"
            onClick={() =>
              setBannerDraft({
                placement: 'offer_banner',
                eyebrow: 'Special Offer',
                title: '',
                subtitle: '',
                ctaLabel: 'Shop the catch',
                ctaHref: '/shop',
                imagePath: '/fish/hilsa.webp',
                active: true,
                sortOrder: banners.length + 1,
              })
            }
          >
            <Plus size={16} /> Add Banner
          </button>
        </div>
        {bannerDraft && (
          <form className="form-card" style={{ marginBottom: 14 }} onSubmit={saveBanner}>
            <div className="ops-form-grid">
              <label className="field">
                Placement
                <select
                  value={bannerDraft.placement ?? 'offer_banner'}
                  onChange={e =>
                    setBannerDraft({ ...bannerDraft, placement: e.target.value as HomepageBanner['placement'] })
                  }
                >
                  <option value="premium_section">Premium Showcase Section</option>
                  <option value="offer_banner">Offer Callout Banner</option>
                  <option value="promo_strip">Promo Strip</option>
                </select>
              </label>
              <label className="field">
                Eyebrow Label
                <input
                  value={bannerDraft.eyebrow ?? ''}
                  onChange={e => setBannerDraft({ ...bannerDraft, eyebrow: e.target.value })}
                />
              </label>
              <label className="field">
                Headline *
                <input
                  required
                  value={bannerDraft.title ?? ''}
                  onChange={e => setBannerDraft({ ...bannerDraft, title: e.target.value })}
                />
              </label>
              <label className="field">
                CTA Button Label
                <input
                  value={bannerDraft.ctaLabel ?? ''}
                  onChange={e => setBannerDraft({ ...bannerDraft, ctaLabel: e.target.value })}
                />
              </label>
              <label className="field">
                CTA Link
                <input
                  value={bannerDraft.ctaHref ?? '/shop'}
                  onChange={e => setBannerDraft({ ...bannerDraft, ctaHref: e.target.value })}
                />
              </label>
              <label className="field">
                Banner Image
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    value={bannerDraft.imagePath ?? ''}
                    onChange={e => setBannerDraft({ ...bannerDraft, imagePath: e.target.value })}
                  />
                  <label className="btn secondary" style={{ cursor: 'pointer' }}>
                    <Upload size={14} /> {uploading ? <UploadProgress /> : 'Upload'}
                    <input
                      type="file" disabled={uploading}
                      hidden
                      accept="image/webp,image/png,image/jpeg,image/avif"
                      onChange={async e => {
                        const file = e.target.files?.[0]
                        if (!file) return
                        setUploading(true)
                        try {
                          const fd = new FormData()
                          fd.append('file', file)
                          fd.append('folder', 'banners')
                          const res = await adminFetch<{ url: string }>(supabase, '/api/admin/upload', {
                            method: 'POST',
                            body: fd,
                          })
                          setBannerDraft({ ...bannerDraft, imagePath: res.url })
                        } catch {
                          notify('Banner upload failed. Select the image to retry.')
                        } finally {
                          e.target.value = ''
                          setUploading(false)
                        }
                      }}
                    />
                  </label>
                </div>
              </label>
            </div>
            <div className="pills" style={{ marginBottom: 8 }}>
              {STUDIO_FISH_IMAGES.map(path => (
                <button
                  type="button"
                  key={path}
                  className={bannerDraft.imagePath === path ? 'selected' : ''}
                  onClick={() => setBannerDraft({ ...bannerDraft, imagePath: path })}
                >
                  {path.replace('/fish/', '').replace('.webp', '')}
                </button>
              ))}
            </div>
            <label className="field">
              Subtitle
              <textarea
                rows={2}
                value={bannerDraft.subtitle ?? ''}
                onChange={e => setBannerDraft({ ...bannerDraft, subtitle: e.target.value })}
              />
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={bannerDraft.active !== false}
                onChange={e => setBannerDraft({ ...bannerDraft, active: e.target.checked })}
              />
              Active on website
            </label>
            <div className="form-actions">
              <button type="button" className="btn secondary" onClick={() => setBannerDraft(null)}>
                {<LocalizedText>{"Cancel"}</LocalizedText>}
              </button>
              <button type="submit" className="btn primary">
                Save Banner
              </button>
            </div>
          </form>
        )}
        <div className="table-scroller">
          <table>
            <thead>
              <tr>
                <th>Placement</th>
                <th>Title</th>
                <th>CTA</th>
                <th>{<LocalizedText>{"Status"}</LocalizedText>}</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {banners.map(b => (
                <tr key={b.id}>
                  <td>{b.placement}</td>
                  <td>
                    <strong>{b.title}</strong>
                    <small>{b.eyebrow}</small>
                  </td>
                  <td>
                    {b.ctaLabel} → {b.ctaHref}
                  </td>
                  <td>{b.active ? 'Active' : 'Hidden'}</td>
                  <td>
                    <div className="delivery-row-actions">
                      <button type="button" className="btn secondary" onClick={() => setBannerDraft(b)}>
                        {<LocalizedText>{"Edit"}</LocalizedText>}
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={async () => {
                          await adminFetch(supabase, `/api/admin/offers?kind=banner&id=${encodeURIComponent(b.id)}`, {
                            method: 'DELETE',
                          })
                          notify('Banner removed')
                          await onSaved()
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="form-card">
        <div className="panel-head">
          <h2>Discount Coupons</h2>
          <button
            type="button"
            className="btn primary"
            onClick={() =>
              setCouponDraft({
                code: '',
                discountPercent: '10',
                discountRupees: '',
                minimumOrderRupees: '199',
                maxRedemptions: '',
                active: true,
              })
            }
          >
            <Plus size={16} /> Add Coupon
          </button>
        </div>
        {pendingMigrations.includes('202612140003_production_hardening.sql') && (
          <p className="notice" role="status">
            Database table <code>public.coupons</code> requires running <code>supabase/migrations/202612140003_production_hardening.sql</code> in Supabase SQL Editor.
          </p>
        )}
        {couponDraft && (
          <form className="form-card" style={{ marginBottom: 14 }} onSubmit={saveCoupon}>
            <div className="ops-form-grid">
              <label className="field">
                Coupon Code *
                <input
                  required
                  value={couponDraft.code}
                  placeholder="FRESH10"
                  onChange={e => setCouponDraft({ ...couponDraft, code: e.target.value.toUpperCase() })}
                />
              </label>
              <label className="field">
                Discount % (optional)
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={couponDraft.discountPercent}
                  onChange={e => setCouponDraft({ ...couponDraft, discountPercent: e.target.value })}
                />
              </label>
              <label className="field">
                Flat Discount ₹ (optional)
                <input
                  type="number"
                  min="0"
                  value={couponDraft.discountRupees}
                  onChange={e => setCouponDraft({ ...couponDraft, discountRupees: e.target.value })}
                />
              </label>
              <label className="field">
                Minimum Order (₹)
                <input
                  type="number"
                  min="0"
                  value={couponDraft.minimumOrderRupees}
                  onChange={e => setCouponDraft({ ...couponDraft, minimumOrderRupees: e.target.value })}
                />
              </label>
            </div>
            <label className="toggle">
              <input
                type="checkbox"
                checked={couponDraft.active}
                onChange={e => setCouponDraft({ ...couponDraft, active: e.target.checked })}
              />
              {<LocalizedText>{"Active"}</LocalizedText>}
            </label>
            <div className="form-actions">
              <button type="button" className="btn secondary" onClick={() => setCouponDraft(null)}>
                {<LocalizedText>{"Cancel"}</LocalizedText>}
              </button>
              <button type="submit" className="btn primary">
                Save Coupon
              </button>
            </div>
          </form>
        )}
        <div className="table-scroller">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>{<LocalizedText>{"Discount"}</LocalizedText>}</th>
                <th>Min Order</th>
                <th>Redeemed</th>
                <th>{<LocalizedText>{"Status"}</LocalizedText>}</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {coupons.map(c => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.code}</strong>
                  </td>
                  <td>{c.discount_percent != null ? `${c.discount_percent}%` : formatInr(c.discount_paise ?? 0)}</td>
                  <td>{formatInr(c.minimum_order_paise)}</td>
                  <td>
                    {c.redeemed_count}
                    {c.max_redemptions != null ? ` / ${c.max_redemptions}` : ''}
                  </td>
                  <td>{c.active ? 'Active' : 'Inactive'}</td>
                  <td>
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={async () => {
                        await adminFetch(supabase, `/api/admin/offers?kind=coupon&id=${encodeURIComponent(c.id)}`, {
                          method: 'DELETE',
                        })
                        notify('Coupon deleted')
                        await onSaved()
                      }}
                    >
                      {<LocalizedText>{"Delete"}</LocalizedText>}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!coupons.length && <p className="table-empty">No coupons configured.</p>}
        </div>
      </section>
    </div>
  )
}

export function CustomersOperationsPanel({
  supabase,
  data: initialData,
  notify,
}: {
  supabase: SupabaseClient
  data: AdminDataset
  onSaved: () => Promise<void>
  notify: (msg: string) => void
}) {
  const [tab, setTab] = useState<'customers' | 'reviews' | 'tickets' | 'payments' | 'notifications'>('customers')
  const [customerQuery, setCustomerQuery] = useState('')
  const [expandedCustomerId, setExpandedCustomerId] = useState<string | null>(null)
  const [notifCustomerId, setNotifCustomerId] = useState(initialData.customers[0]?.id ?? '')
  const [notifTitle, setNotifTitle] = useState('')
  const [notifMsg, setNotifMsg] = useState('')
  const [error, setError] = useState('')
  const [customers, setCustomers] = useState<AdminDataset['customers']>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState('created')
  const [accountStatus, setAccountStatus] = useState('all')
  const [revision, setRevision] = useState(0)
  const [activity, setActivity] = useState<AdminDataset | null>(null)
  const [activityLoading, setActivityLoading] = useState(false)
  const [detailPage, setDetailPage] = useState(0)
  type CustomerOrder = { id: string; reference: string; status: string; delivery_date: string; total_paise: number }
  const [customerOrders, setCustomerOrders] = useState<CustomerOrder[]>([])
  const [orderTotal, setOrderTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const data = activity ?? initialData
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const timer = setTimeout(async () => {
      if (tab !== 'customers') return
      setLoading(true)
      try {
        const result = await adminFetch<{ customers: AdminDataset['customers']; total: number }>(supabase,
          '/api/admin/customers?' + new URLSearchParams({ page: String(page), search: customerQuery, sort, accountStatus }), { signal: controller.signal })
        if (active) { setCustomers(result.customers); setTotal(result.total); setError('') }
      } catch (err) { if (active) setError(err instanceof Error ? err.message : 'Unable to load customers.') }
      finally { if (active) setLoading(false) }
    }, 300)
    return () => { active = false; clearTimeout(timer); controller.abort() }
  }, [supabase, tab, page, customerQuery, sort, accountStatus, revision])
  useEffect(() => {
    if (tab === 'customers' || tab === 'reviews') return
    const controller = new AbortController()
    let active = true
    const timer = setTimeout(async () => {
      setActivityLoading(true)
      try {
        const result = await adminFetch<AdminDataset>(supabase, '/api/admin/bootstrap?section=customer-' + tab, { signal: controller.signal })
        if (active) { setActivity(result); setNotifCustomerId(id => id || result.customers[0]?.id || ''); setError('') }
      } catch (err) { if (active) setError(err instanceof Error ? err.message : 'Unable to load activity.') }
      finally { if (active) setActivityLoading(false) }
    }, 0)
    return () => { active = false; clearTimeout(timer); controller.abort() }
  }, [supabase, tab, revision])
  useEffect(() => {
    if (!expandedCustomerId) return
    const controller = new AbortController()
    let active = true
    const timer = setTimeout(async () => {
      try {
        const result = await adminFetch<{ orders: CustomerOrder[]; total: number }>(supabase,
          '/api/admin/customers?' + new URLSearchParams({ customer: expandedCustomerId, page: String(detailPage) }), { signal: controller.signal })
        if (active) { setCustomerOrders(result.orders); setOrderTotal(result.total) }
      } catch (err) { if (active) setError(err instanceof Error ? err.message : 'Unable to load customer orders.') }
    }, 0)
    return () => { active = false; clearTimeout(timer); controller.abort() }
  }, [supabase, expandedCustomerId, detailPage, revision])
  async function onSaved() { setRevision(n => n + 1) }
  const filteredCustomers = customers

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <nav className="pills">
        {[
          ['customers', `Customers (${total})`],
          ['reviews', 'Reviews & Ratings'],
          ['tickets', `Support Tickets (${data.tickets.length})`],
          ['payments', 'Payments & Refunds'],
          ['notifications', 'Notifications'],
        ].map(([id, label]) => (
          <button
            type="button"
            key={id}
            className={tab === id ? 'selected' : ''}
            onClick={() => setTab(id as typeof tab)}
          >
            {label}
          </button>
        ))}
      </nav>
      {error && (
        <p className="notice" role="alert">
          {error} <button onClick={() => setRevision(n => n + 1)}>Retry</button>
        </p>
      )}
      {activityLoading && tab !== 'customers' && tab !== 'reviews' && <p role="status">Loading activity…</p>}

      {tab === 'customers' && (
        <section className="form-card">
          <div className="panel-head">
            <h2>Customer Directory ({total})</h2>
            <input
              type="search"
              placeholder="Search name, mobile, or email…"
              value={customerQuery}
              onChange={e => { setCustomerQuery(e.target.value); setPage(0) }}
              style={{ maxWidth: 280 }}
            />
          </div>
          <label>Account status <select value={accountStatus} onChange={e => { setAccountStatus(e.target.value); setPage(0) }}>
            <option value="all">All</option><option value="active">Active</option><option value="pending_deletion">Pending Deletion</option><option value="deleting">Deletion Processing</option>
          </select></label>
          <label>Sort by <select value={sort} onChange={e => { setSort(e.target.value); setPage(0) }}>
            <option value="created">Newest first</option><option value="name">Name</option>
          </select></label>
          {loading && <p role="status">Loading customers…</p>}
          <div className="table-scroller">
            <table>
              <thead>
                <tr>
                  <th>{<LocalizedText>{"Customer"}</LocalizedText>}</th>
                  <th>Mobile &amp; Email</th>
                  <th>Registered</th>
                  <th>{<LocalizedText>{"Status"}</LocalizedText>}</th>
                  <th>{<LocalizedText>{"Orders"}</LocalizedText>}</th>
                  <th>Completed Spend</th>
                  <th>Addresses</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCustomers.map(c => {
                  const custOrders = customerOrders
                  const isSuspended = c.status === 'suspended'
                  const expanded = expandedCustomerId === c.id
                  return (
                    <Fragment key={c.id}>
                      <tr>
                        <td>{c.fullName || 'Unnamed Customer'}</td>
                        <td>
                          <div>{c.mobileE164 || '—'}</div>
                          {c.email && <small>{c.email}</small>}
                        </td>
                        <td>{new Date(c.createdAt).toLocaleDateString('en-IN')}</td>
                        <td>
                          <span className={'status-chip erasure-status-' + (c.accountStatus ?? 'active')}>{c.accountStatus === 'pending_deletion' ? 'Pending Deletion' : c.accountStatus === 'deleting' ? 'Deletion Processing' : c.status ?? 'active'}</span>
                          {c.deletionRequestedAt && <small>Requested {new Date(c.deletionRequestedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</small>}
                          {c.scheduledDeletionAt && <small>Scheduled {new Date(c.scheduledDeletionAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</small>}
                        </td>
                        <td>{c.orderCount}</td>
                        <td>{formatInr(c.lifetimeSpendPaise)}</td>
                        <td>{c.addresses.map(a => `${a.locality} (${a.pin})`).join(', ') || '—'}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn secondary"
                              onClick={() => { setCustomerOrders([]); setDetailPage(0); setExpandedCustomerId(expanded ? null : c.id) }}
                            >
                              {expanded ? 'Hide' : 'Orders'}
                            </button>
                            <button
                              type="button"
                              className="btn secondary"
                              onClick={async () => {
                                try {
                                  await adminFetch(supabase, '/api/admin/customers', {
                                    method: 'PATCH',
                                    body: JSON.stringify({
                                      customerId: c.id,
                                      status: isSuspended ? 'active' : 'suspended',
                                    }),
                                  })
                                  notify(isSuspended ? 'Customer activated' : 'Customer suspended')
                                  await onSaved()
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : 'Status update failed')
                                }
                              }}
                            >
                              {isSuspended ? 'Activate' : 'Suspend'}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {expanded && (
                        <tr key={`${c.id}-orders`}>
                          <td colSpan={8}>
                            {custOrders.length === 0 ? (
                              <small>No orders placed yet.</small>
                            ) : (
                              <ul className="purchase" style={{ margin: 0 }}>
                                {custOrders.map(o => (
                                  <li key={o.id}>
                                    <span>
                                      <strong>{o.reference}</strong> · {o.delivery_date} · {o.status.replaceAll('_', ' ')}
                                    </span>
                                    <b>{formatInr(o.total_paise)}</b>
                                  </li>
                                ))}
                              </ul>
                            )}
                            {orderTotal > 25 && <div className="form-actions">
                              <button disabled={!detailPage} onClick={() => setDetailPage(n => n - 1)}>Previous</button>
                              <button disabled={(detailPage+1)*25 >= orderTotal} onClick={() => setDetailPage(n => n + 1)}>Next</button>
                            </div>}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
            {!filteredCustomers.length && <p className="table-empty">No matching customers found.</p>}
          </div>
          {total > 25 && <div className="form-actions">
            <button disabled={!page} onClick={() => { setPage(n => n - 1); setExpandedCustomerId(null) }}>Previous</button>
            <span>Page {page+1} of {Math.ceil(total/25)}</span>
            <button disabled={(page+1)*25 >= total} onClick={() => { setPage(n => n + 1); setExpandedCustomerId(null) }}>Next</button>
          </div>}
        </section>
      )}

      {tab === 'reviews' && <ReviewAdmin />}

      {tab === 'tickets' && (
        <section className="form-card">
          <h2>Customer Support Tickets</h2>
          <div className="table-scroller">
            <table>
              <thead>
                <tr>
                  <th>{<LocalizedText>{"Customer"}</LocalizedText>}</th>
                  <th>Subject</th>
                  <th>Category</th>
                  <th>Priority</th>
                  <th>{<LocalizedText>{"Status"}</LocalizedText>}</th>
                </tr>
              </thead>
              <tbody>
                {data.tickets.map(t => (
                  <tr key={t.id}>
                    <td>{t.profiles?.full_name ?? t.profiles?.mobile_e164 ?? 'Customer'}</td>
                    <td>{t.subject}</td>
                    <td>{t.category}</td>
                    <td>{t.priority}</td>
                    <td>
                      <select
                        value={t.status}
                        onChange={async e => {
                          await adminFetch(supabase, '/api/admin/operations', {
                            method: 'PATCH',
                            body: JSON.stringify({
                              kind: 'ticket',
                              payload: { id: t.id, status: e.target.value, priority: t.priority },
                            }),
                          })
                          notify('Ticket updated')
                          await onSaved()
                        }}
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="resolved">Resolved</option>
                        <option value="closed">Closed</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.tickets.length && <p className="table-empty">No support tickets.</p>}
          </div>
        </section>
      )}

      {tab === 'payments' && (
        <section className="form-card">
          <h2>Transactions &amp; Refunds</h2>
          <div className="table-scroller">
            <table>
              <thead>
                <tr>
                  <th>{<LocalizedText>{"Order"}</LocalizedText>}</th>
                  <th>Method / Provider</th>
                  <th>Amount</th>
                  <th>{<LocalizedText>{"Status"}</LocalizedText>}</th>
                </tr>
              </thead>
              <tbody>
                {data.orders.map(o => (
                  <tr key={o.id}>
                    <td>{o.reference}</td>
                    <td>{o.payments?.[0]?.provider ?? 'cod'}</td>
                    <td>{formatInr(o.totalPaise)}</td>
                    <td>{o.paymentStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'notifications' && (
        <section className="form-card">
          <h2>Send Customer Notification</h2>
          <form
            className="ops-form-grid"
            onSubmit={async e => {
              e.preventDefault()
              setError('')
              try {
                await adminFetch(supabase, '/api/admin/operations', {
                  method: 'PATCH',
                  body: JSON.stringify({
                    kind: 'notification',
                    payload: {
                      customerId: notifCustomerId,
                      channel: 'web',
                      title: notifTitle,
                      message: notifMsg,
                    },
                  }),
                })
                setNotifTitle('')
                setNotifMsg('')
                notify('Notification sent')
                await onSaved()
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Notification failed.')
              }
            }}
          >
            <label className="field">
              {<LocalizedText>{"Customer"}</LocalizedText>}
              <select value={notifCustomerId} onChange={e => setNotifCustomerId(e.target.value)} required>
                {data.customers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.fullName || c.mobileE164 || c.id}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Title
              <input required value={notifTitle} onChange={e => setNotifTitle(e.target.value)} />
            </label>
            <label className="field">
              Message
              <input required value={notifMsg} onChange={e => setNotifMsg(e.target.value)} />
            </label>
            <div>
              <button type="submit" className="btn primary">
                Send Notification
              </button>
            </div>
          </form>
          <ul className="purchase" style={{ marginTop: 14 }}>
            {data.notifications.map(n => (
              <li key={n.id}>
                <span>
                  <strong>{n.payload?.title ?? n.template}</strong> · {n.profiles?.full_name ?? 'Customer'}
                  <small>{n.payload?.message}</small>
                </span>
                <small>{n.status}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

export function WebsiteContentSettingsPanel({
  supabase,
  data,
  onSaved,
  notify,
}: {
  supabase: SupabaseClient
  data: AdminDataset
  onSaved: () => Promise<void>
  notify: (msg: string) => void
}) {
  const [content, setContent] = useState(data.websiteContent)
  const [operating, setOperating] = useState(data.operatingSettings)
  const [payment, setPayment] = useState(data.paymentSettings)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function saveAll(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await Promise.all([
        adminFetch(supabase, '/api/admin/operations', {
          method: 'PATCH',
          body: JSON.stringify({ kind: 'website_content', payload: content }),
        }),
        adminFetch(supabase, '/api/admin/operations', {
          method: 'PATCH',
          body: JSON.stringify({ kind: 'operating_settings', payload: operating }),
        }),
        adminFetch(supabase, '/api/admin/operations', {
          method: 'PATCH',
          body: JSON.stringify({ kind: 'payment_settings', payload: {...payment, onlineEnabled:false} }),
        }),
      ])
      notify('Website content, business settings, and payment options synced')
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={saveAll} style={{ display: 'grid', gap: 18 }}>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <section className="form-card">
        <h2>Homepage Hero, Announcement &amp; Brand Copy</h2>
        <div className="ops-form-grid">
          <label className="field">
            Announcement Prefix
            <input
              value={content.announcementPrefix}
              onChange={e => setContent({ ...content, announcementPrefix: e.target.value })}
            />
          </label>
          <label className="field">
            Announcement Highlight
            <input
              value={content.announcementHighlight}
              onChange={e => setContent({ ...content, announcementHighlight: e.target.value })}
            />
          </label>
          <label className="field">
            Hero Kicker
            <input
              value={content.hero.kicker}
              onChange={e => setContent({ ...content, hero: { ...content.hero, kicker: e.target.value } })}
            />
          </label>
          <label className="field">
            Hero Headline Prefix
            <input
              value={content.hero.headlinePrefix}
              onChange={e => setContent({ ...content, hero: { ...content.hero, headlinePrefix: e.target.value } })}
            />
          </label>
          <label className="field">
            Hero Headline Emphasis
            <input
              value={content.hero.headlineEmphasis}
              onChange={e => setContent({ ...content, hero: { ...content.hero, headlineEmphasis: e.target.value } })}
            />
          </label>
          <label className="field">
            Primary CTA Text
            <input
              value={content.hero.primaryCtaLabel}
              onChange={e => setContent({ ...content, hero: { ...content.hero, primaryCtaLabel: e.target.value } })}
            />
          </label>
        </div>
        <label className="field">
          Hero Subtitle
          <textarea
            rows={2}
            value={content.hero.subtitle}
            onChange={e => setContent({ ...content, hero: { ...content.hero, subtitle: e.target.value } })}
          />
        </label>
        <div className="ops-form-grid">
          <label className="field">
            About Title
            <input
              value={content.aboutTitle}
              onChange={e => setContent({ ...content, aboutTitle: e.target.value })}
            />
          </label>
          <label className="field">
            About Body
            <input
              value={content.aboutBody}
              onChange={e => setContent({ ...content, aboutBody: e.target.value })}
            />
          </label>
        </div>
      </section>

      <section className="form-card">
        <h2>Contact Information &amp; Business Settings</h2>
        <div className="ops-form-grid">
          <label className="field">
            Brand Display Name
            <input
              value={operating.businessName}
              onChange={e => setOperating({ ...operating, businessName: e.target.value })}
            />
          </label>
          <label className="field">
            Legal Entity Name
            <input
              value={operating.legalName}
              onChange={e => setOperating({ ...operating, legalName: e.target.value })}
            />
          </label>
          <label className="field">
            Contact Email
            <input
              type="email"
              value={content.contact.email}
              onChange={e =>
                setContent({ ...content, contact: { ...content.contact, email: e.target.value } })
              }
            />
          </label>
          <label className="field">
            Support Phone
            <input
              value={content.contact.phone}
              onChange={e =>
                setContent({ ...content, contact: { ...content.contact, phone: e.target.value } })
              }
            />
          </label>
          <label className="field">
            Business Location
            <input
              value={content.contact.location}
              onChange={e =>
                setContent({ ...content, contact: { ...content.contact, location: e.target.value } })
              }
            />
          </label>
          <label className="field">
            Instagram URL
            <input
              value={content.contact.instagramUrl}
              onChange={e =>
                setContent({ ...content, contact: { ...content.contact, instagramUrl: e.target.value } })
              }
            />
          </label>
          <label className="field">
            GST Number
            <input
              value={operating.gstNumber}
              onChange={e => setOperating({ ...operating, gstNumber: e.target.value })}
            />
          </label>
          <label className="field">
            FSSAI License
            <input
              value={operating.fssaiLicense}
              onChange={e => setOperating({ ...operating, fssaiLicense: e.target.value })}
            />
          </label>
        </div>
        <label className="toggle">
          <input
            type="checkbox"
            checked={operating.storeOpen}
            onChange={e => setOperating({ ...operating, storeOpen: e.target.checked })}
          />
          Store Accepting Orders
        </label>
      </section>

      <section className="form-card">
        <h2>Payment Options</h2>
        <div className="ops-form-grid">
          <label className="toggle">
            <input
              type="checkbox"
              checked={payment.codEnabled}
              onChange={e => setPayment({ ...payment, codEnabled: e.target.checked })}
            />
            Enable Cash on Delivery
          </label>
          <label className="toggle">
            <input
              type="checkbox"
              checked={false} disabled
              onChange={e => setPayment({ ...payment, onlineEnabled: e.target.checked })}
            />
            Online payment unavailable until a verified gateway is connected
          </label>
          <label className="field">
            COD Label
            <input
              value={payment.codLabel}
              onChange={e => setPayment({ ...payment, codLabel: e.target.value })}
            />
          </label>
          <label className="field">
            UPI ID (optional)
            <input value={payment.upiId} onChange={e => setPayment({ ...payment, upiId: e.target.value })} />
          </label>
        </div>
      </section>

      <div>
        <button type="submit" className="btn primary" disabled={saving}>
          <BusyLabel busy={saving}>Save & Publish All Website Settings</BusyLabel>
        </button>
      </div>
    </form>
  )
}

type Revenue = { count: number; gross: number; net: number; series: [string, number][] }

export function ReportsPanel({ supabase, products }: { supabase: SupabaseClient; products: AdminDataset['catalog']['products'] }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [period, setPeriod] = useState('day')
  const [report, setReport] = useState<Revenue>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()

    adminFetch<Revenue>(supabase, '/api/admin/revenue?' + new URLSearchParams({ from, to, period }), { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setReport(data) })
      .catch(e => { if (!controller.signal.aborted) setError(e.message || 'Report unavailable.') })
    return () => controller.abort()
  }, [supabase, from, to, period])
  const byDate = new Map(report?.series)
  const maxDay = Math.max(1, ...byDate.values())

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div>
        <label>From <input type="date" value={from} onChange={e => { setReport(undefined); setError(''); setFrom(e.target.value) }} /></label>
        <label> To <input type="date" value={to} onChange={e => { setReport(undefined); setError(''); setTo(e.target.value) }} /></label>
        <select aria-label="Group revenue by" value={period} onChange={e => { setReport(undefined); setError(''); setPeriod(e.target.value) }}>
          <option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option>
        </select>
      </div>
      {error ? <p role="alert">{error}</p> : !report ? <p>Loading report...</p> : <>
      <div className="admin-metrics">
        <article>
          <small>Active Orders</small>
          <strong>{report.count}</strong>
        </article>
        <article>
          <small>Gross Order Value</small>
          <strong>{formatInr(report.gross)}</strong>
        </article>
        <article>
          <small>Collected / Authorized</small>
          <strong>{formatInr(report.net)}</strong>
        </article>
        <article>
          <small>Published Products</small>
          <strong>{products.filter(p => p.active && !p.archived).length}</strong>
        </article>
      </div>
      <section className="form-card">
        <h2>Revenue by Delivery Date</h2>
        {byDate.size ? (
          <div className="bar-chart">
            {[...byDate.entries()].map(([date, paise]) => (
              <div className="bar-row" key={date}>
                <small>{date}</small>
                <span>
                  <i style={{ width: `${Math.round((paise / maxDay) * 100)}%` }} />
                </span>
                <b>{formatInr(paise)}</b>
              </div>
            ))}
          </div>
        ) : (
          <p className="table-empty">No order revenue recorded yet.</p>
        )}
      </section></>}
    </div>
  )
}
