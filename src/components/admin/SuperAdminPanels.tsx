'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { BusyLabel, DashboardSkeleton } from '@/components/loading'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { StaffDeliverySetup } from './StaffDeliverySetup'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Activity, Plus, RefreshCw, ShieldAlert, UserPlus } from 'lucide-react'
import type { FeatureFlagsConfig, SupplierRecord } from '../../lib/platform-types'
import {
  adminFetch,
  formatInr,
  type AuditLogEntry,
  type HealthReport,
  type StaffMember,
} from './admin-types'

const STAFF_ROLE_CHOICES = ['super_admin', 'owner', 'admin', 'operations_manager', 'delivery_staff', 'customer'] as const

export function StaffPanel({
  supabase,
  notify,
}: {
  supabase: SupabaseClient
  notify: (msg: string) => void
}) {
  const [staff, setStaff] = useState<StaffMember[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [role, setRole] = useState<string>('admin')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await adminFetch<{ staff: StaffMember[] }>(supabase, '/api/super-admin/staff')
      setStaff(res.staff)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load staff accounts.')
    } finally {
      setLoading(false)
    }
  }, [supabase])

  useEffect(() => {
    const t = setTimeout(() => {
      void load()
    }, 0)
    return () => clearTimeout(t)
  }, [load])

  const [changing,setChanging] = useState("")
  const [setupId, setSetupId] = useState('')
  async function createAccount(e: FormEvent) {
    e.preventDefault()
    setChanging("create")
    setError('')
    try {
      await adminFetch(supabase, '/api/super-admin/staff', {
        method: 'POST',
        body: JSON.stringify({ email, password, fullName, role }),
      })
      setEmail('')
      setPassword('')
      setFullName('')
      setCreating(false)
      notify('Staff account provisioned')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create staff account.')
    } finally {
      setChanging('')
    }
  }

  async function updateMember(userId: string, body: { roles?: string[]; suspended?: boolean }) {
    setChanging(userId)
    setError('')
    try {
      await adminFetch(supabase, '/api/super-admin/staff', {
        method: 'PATCH',
        body: JSON.stringify({ userId, ...body,reason:prompt('Reason for access change') }),
      })
      notify('Staff permissions updated')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Permission update blocked.')
    } finally {
      setChanging('')
    }
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <section className="form-card">
        <div className="panel-head">
          <h2>Admin &amp; Staff Accounts</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn secondary" onClick={() => void load()}>
              <RefreshCw size={15} /> Refresh
            </button>
            <button type="button" className="btn primary" onClick={() => setCreating(!creating)}>
              <UserPlus size={16} /> Provision Admin
            </button>
          </div>
        </div>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        {creating && (
          <form className="form-card" style={{ marginBottom: 14 }} onSubmit={createAccount}>
            <h3>Create Staff Account</h3>
            <div className="ops-form-grid">
              <label className="field">
                {<LocalizedText>{"Full Name *"}</LocalizedText>}
                <input required value={fullName} onChange={e => setFullName(e.target.value)} />
              </label>
              <label className="field">
                Email *
                <input required type="email" value={email} onChange={e => setEmail(e.target.value)} />
              </label>
              <label className="field">
                Initial Password (8+ chars) *
                <input required type="password" minLength={8} value={password} onChange={e => setPassword(e.target.value)} />
              </label>
              <label className="field">
                Primary Role
                <select value={role} onChange={e => setRole(e.target.value)}>
                  {STAFF_ROLE_CHOICES.map(r => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="form-actions">
              <button type="button" className="btn secondary" onClick={() => setCreating(false)}>
                {<LocalizedText>{"Cancel"}</LocalizedText>}
              </button>
              <button type="submit" disabled={!!changing} className="btn primary">
                <Plus size={15} /> <BusyLabel busy={changing === "create"}>{<LocalizedText>{"Create Account"}</LocalizedText>}</BusyLabel>
              </button>
            </div>
          </form>
        )}
        {setupId && staff.find(member => member.id === setupId) &&
          <StaffDeliverySetup supabase={supabase} member={staff.find(member => member.id === setupId)!}
            onSaved={load} onClose={() => setSetupId('')} />}
        {loading && !staff.length ? (
          <DashboardSkeleton orders />
        ) : (
          <div className="table-scroller">
            <table>
              <thead>
                <tr>
                  <th>User</th>
                  <th>Assigned Roles</th>
                  <th>Account Status</th>
                  <th>Last Sign In</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {staff.map(member => (
                  <tr key={member.id}>
                    <td>
                      <strong>{member.fullName || member.email}</strong>
                      <small>{member.email}</small>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {STAFF_ROLE_CHOICES.map(r => {
                          const has = member.roles.includes(r)
                          return (
                            <label key={r} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.75rem' }}>
                              <input
                                type="checkbox"
                                disabled={!!changing} checked={has}
                                onChange={e => {
                                  const next = e.target.checked
                                    ? [...new Set([...member.roles, r])]
                                    : member.roles.filter(item => item !== r)
                                  void updateMember(member.id, { roles: next })
                                }}
                              />
                              {r}
                            </label>
                          )
                        })}
                      </div>
                    </td>
                    <td>{member.suspended ? 'Suspended' : 'Active'}
                      {member.roles.includes('delivery_staff') && <small className="block">
                        Delivery · {member.deliverySetup === 'linked' ? 'Linked' : member.deliverySetup === 'suspended'
                          ? 'Partner suspended' : member.deliverySetup === 'unverified' ? 'Email unverified' : 'Setup required'}
                      </small>}
                    </td>
                    <td>{member.lastSignInAt ? member.lastSignInAt.slice(0, 16).replace('T', ' ') : 'Never'}</td>
                    <td>
                      {member.roles.includes('delivery_staff') && member.deliverySetup === 'unlinked' && !member.suspended &&
                        <button type="button" className="btn secondary" onClick={() => setSetupId(member.id)}>Set up delivery</button>}
                      <button
                        type="button"
                        className="btn secondary"
                        disabled={!!changing} onClick={() => void updateMember(member.id, { suspended: !member.suspended })}
                      >
                        <BusyLabel busy={changing === member.id}>{member.suspended ? 'Reactivate' : 'Suspend'}</BusyLabel>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

export function FeatureControlsPanel({
  supabase,
  featureFlags,
  onSaved,
  notify,
}: {
  supabase: SupabaseClient
  featureFlags: FeatureFlagsConfig
  onSaved: () => Promise<void>
  notify: (msg: string) => void
}) {
  const [flags, setFlags] = useState(featureFlags)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await adminFetch(supabase, '/api/super-admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ featureFlags: flags }),
      })
      notify('Platform feature controls updated')
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="form-card" onSubmit={save}>
      <h2>Global Feature Availability Controls</h2>
      <p>Super Admin controls which platform modules are active on the Customer Website.</p>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <div className="ops-form-grid">
        <label className="toggle">
          <input
            type="checkbox"
            checked={flags.reviewsEnabled}
            onChange={e => setFlags({ ...flags, reviewsEnabled: e.target.checked })}
          />
          Customer Reviews Section Enabled
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={flags.couponsEnabled}
            onChange={e => setFlags({ ...flags, couponsEnabled: e.target.checked })}
          />
          Promo Coupons at Checkout Enabled
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={flags.customerAccountsEnabled}
            onChange={e => setFlags({ ...flags, customerAccountsEnabled: e.target.checked })}
          />
          Customer Accounts Enabled
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={flags.wishlistEnabled}
            onChange={e => setFlags({ ...flags, wishlistEnabled: e.target.checked })}
          />
          Wishlist / Saved Fish Enabled
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={flags.maintenanceMode}
            onChange={e => setFlags({ ...flags, maintenanceMode: e.target.checked })}
          />
          Storefront Maintenance Banner Active
        </label>
      </div>
      <label className="field">
        Maintenance Notice Message
        <input
          value={flags.maintenanceMessage}
          onChange={e => setFlags({ ...flags, maintenanceMessage: e.target.value })}
        />
      </label>
      <div className="form-actions">
        <button type="submit" className="btn primary" disabled={saving}>
          <BusyLabel busy={saving}>Save Feature Controls</BusyLabel>
        </button>
      </div>
    </form>
  )
}

export function AuditLogsPanel({ supabase }: { supabase: SupabaseClient }) {
  const [logs, setLogs] = useState<AuditLogEntry[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState(0)
  const [total, setTotal] = useState(0)
  const [ascending, setAscending] = useState(false)

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page: String(page), search: query, direction: ascending ? 'asc' : 'desc' })
      const res = await adminFetch<{ logs: AuditLogEntry[]; total: number }>(supabase, '/api/super-admin/audit?' + params, { signal })
      if (signal?.aborted) return
      setLogs(res.logs)
      setTotal(res.total)
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : 'Unable to load audit logs.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [supabase, page, query, ascending])

  useEffect(() => {
    const controller = new AbortController()
    const t = setTimeout(() => {
      void load(controller.signal)
    }, 300)
    return () => { clearTimeout(t); controller.abort() }
  }, [load])

  const filtered = logs

  return (
    <section className="form-card">
      <div className="panel-head">
        <h2>Security &amp; Activity Audit Logs</h2>
        <button type="button" className="btn secondary" onClick={() => void load()}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>
      <div className="admin-filters">
        <label className="field">
          Filter logs
          <input
            type="search"
            placeholder="Search action, entity, or actor"
            value={query}
            onChange={e => { setQuery(e.target.value); setPage(0) }}
          />
        </label>
        <button className="btn secondary" onClick={() => { setAscending(!ascending); setPage(0) }}>
          {ascending ? 'Oldest first' : 'Newest first'}
        </button>
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {loading && !logs.length ? (
        <DashboardSkeleton orders />
      ) : (
        <div className="table-scroller">
          <table>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Metadata</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(log => (
                <tr key={log.id}>
                  <td>{log.created_at.slice(0, 19).replace('T', ' ')}</td>
                  <td>{log.profiles?.full_name ?? log.actor_id?.slice(0, 8) ?? 'System'}</td>
                  <td>
                    <strong>{log.action}</strong>
                  </td>
                  <td>{log.entity}</td>
                  <td>
                    <small style={{ maxWidth: 320, overflowWrap: 'anywhere' }}>
                      {JSON.stringify(log.metadata)}
                    </small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered.length && <p className="table-empty">No audit log entries recorded yet.</p>}
        </div>
      )}
      {total > 50 && <div className="form-actions">
        <button className="btn secondary" disabled={!page} onClick={() => setPage(n => n-1)}>Previous</button>
        <span>Page {page+1} of {Math.ceil(total/50)}</span>
        <button className="btn secondary" disabled={(page+1)*50 >= total} onClick={() => setPage(n => n+1)}>Next</button>
      </div>}
    </section>
  )
}

export function SystemHealthPanel({ supabase }: { supabase: SupabaseClient }) {
  const [report, setReport] = useState<HealthReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await adminFetch<HealthReport>(supabase, '/api/super-admin/health')
      setReport(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check system health.')
    } finally {
      setLoading(false)
    }
  }, [supabase])

  useEffect(() => {
    const t = setTimeout(() => {
      void load()
    }, 0)
    return () => clearTimeout(t)
  }, [load])

  return (
    <section className="form-card">
      <div className="panel-head">
        <h2>System Health &amp; Database Diagnostics</h2>
        <button type="button" className="btn secondary" onClick={() => void load()}>
          <RefreshCw size={15} /> Re-check
        </button>
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {!report ? (
        loading ? <DashboardSkeleton /> : null
      ) : (
        <>
          <div className="admin-metrics">
            <article>
              <Activity />
              <small>Core Database</small>
              <strong>{report.healthy ? 'Healthy' : 'Degraded'}</strong>
            </article>
            <article>
              <ShieldAlert />
              <small>Storage Buckets</small>
              <strong>{report.storageBuckets.map(b => b.id).join(', ') || 'None'}</strong>
            </article>
            <article>
              <Activity />
              <small>Tables Ready</small>
              <strong>
                {report.tableStatus.filter(t => t.present).length} / {report.tableStatus.length}
              </strong>
            </article>
          </div>
          <div className="table-scroller">
            <table>
              <thead>
                <tr>
                  <th>Table</th>
                  <th>{<LocalizedText>{"Status"}</LocalizedText>}</th>
                  <th>Row Count</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {report.tableStatus.map(t => (
                  <tr key={t.table}>
                    <td>
                      <code>public.{t.table}</code>
                    </td>
                    <td>{t.present ? 'Present' : 'Missing'}</td>
                    <td>{t.count}</td>
                    <td>{t.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}

export function AnalyticsSuppliersPanel({
  supabase,
  notify,
}: {
  supabase: SupabaseClient
  notify: (msg: string) => void
}) {
  const [data, setData] = useState<{
    suppliers: SupplierRecord[]
    productPerformance: Array<{
      productId: string
      name: string
      sku: string
      unitsSold: number
      gramsSold: number
      revenuePaise: number
      costPaise: number
      profitPaise: number
      marginPct: number
    }>
    stockAlerts: Array<{ id: string; name: string; sku: string; totalGrams: number }>
    customerAnalytics?: {
      totalCustomers: number
      newCustomers30d: number
      returningCustomers: number
      activeCustomers: number
      suspendedCustomers: number
      deletionRequestedCustomers: number
      retentionRatePct: number
      avgOrderValuePaise: number
    }
  } | null>(null)
  const [adding,setAdding] = useState(false)
  const [supName, setSupName] = useState('')
  const [supPhone, setSupPhone] = useState('')
  const [supLoc, setSupLoc] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const res = await adminFetch<NonNullable<typeof data>>(supabase, '/api/super-admin/analytics')
      setData(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics.')
    }
  }, [supabase])

  useEffect(() => {
    const t = setTimeout(() => {
      void load()
    }, 0)
    return () => clearTimeout(t)
  }, [load])

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {!data && (!error ? <DashboardSkeleton /> : <button onClick={() => void load()}>{<LocalizedText>{"Retry"}</LocalizedText>}</button>)}
      {data?.customerAnalytics && (
        <section className="form-card">
          <h2>Customer Retention &amp; Growth Analytics</h2>
          <div className="account-stats">
            <div className="stat-card">
              <span>Total Customers</span>
              <strong>{data.customerAnalytics.totalCustomers}</strong>
            </div>
            <div className="stat-card">
              <span>New (Last 30d)</span>
              <strong>{data.customerAnalytics.newCustomers30d}</strong>
            </div>
            <div className="stat-card">
              <span>Returning (2+ Orders)</span>
              <strong>{data.customerAnalytics.returningCustomers}</strong>
            </div>
            <div className="stat-card">
              <span>Retention Rate</span>
              <strong>{data.customerAnalytics.retentionRatePct}%</strong>
            </div>
            <div className="stat-card">
              <span>Active / Suspended</span>
              <strong>
                {data.customerAnalytics.activeCustomers} / {data.customerAnalytics.suspendedCustomers}
              </strong>
            </div>
            <div className="stat-card">
              <span>Avg Order Value</span>
              <strong>{formatInr(data.customerAnalytics.avgOrderValuePaise)}</strong>
            </div>
          </div>
        </section>
      )}
      <section className="form-card">
        <h2>Private Suppliers Directory (Super Admin Only)</h2>
        <form
          className="admin-filters"
          onSubmit={async e => {
            e.preventDefault()
            setAdding(true)
            try {
              await adminFetch(supabase, '/api/super-admin/analytics', {
                method: 'POST',
                body: JSON.stringify({ name: supName, phone: supPhone, location: supLoc }),
              })
              setSupName('')
              setSupPhone('')
              setSupLoc('')
              notify('Supplier saved')
              await load()
            } catch {
              setError('Unable to confirm supplier creation. Refresh before retrying.')
            } finally {
              setAdding(false)
            }
          }}
        >
          <label className="field">
            Supplier Name *
            <input required value={supName} onChange={e => setSupName(e.target.value)} />
          </label>
          <label className="field">
            Phone
            <input value={supPhone} onChange={e => setSupPhone(e.target.value)} />
          </label>
          <label className="field">
            Market / Location
            <input value={supLoc} onChange={e => setSupLoc(e.target.value)} />
          </label>
          <button disabled={adding} type="submit" className="btn primary">
            <BusyLabel busy={adding}>Add Supplier</BusyLabel>
          </button>
        </form>
        <div className="table-scroller" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Phone</th>
                <th>Location</th>
              </tr>
            </thead>
            <tbody>
              {(data?.suppliers ?? []).map(s => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>{s.phone || '—'}</td>
                  <td>{s.location || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!(data?.suppliers?.length ?? 0) && <p className="table-empty">No suppliers added yet.</p>}
        </div>
      </section>

      <section className="form-card">
        <h2>Product-Wise Revenue, Cost &amp; Profit Analytics</h2>
        <div className="table-scroller">
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Units Sold</th>
                <th>Weight Sold</th>
                <th>Revenue</th>
                <th>Cost</th>
                <th>Gross Profit</th>
                <th>Margin</th>
              </tr>
            </thead>
            <tbody>
              {(data?.productPerformance ?? []).slice(0, 20).map(p => (
                <tr key={p.productId}>
                  <td>
                    <strong>{p.name}</strong>
                    <small>{p.sku}</small>
                  </td>
                  <td>{p.unitsSold}</td>
                  <td>{(p.gramsSold / 1000).toFixed(2)} kg</td>
                  <td>{formatInr(p.revenuePaise)}</td>
                  <td>{formatInr(p.costPaise)}</td>
                  <td>{formatInr(p.profitPaise)}</td>
                  <td>{p.marginPct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
