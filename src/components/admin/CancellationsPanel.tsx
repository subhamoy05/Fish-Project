'use client'

import { timedFetch } from '@/lib/timed-fetch'
import { ButtonLoader, BusyLabel, DashboardSkeleton } from '@/components/loading'
import { useCallback, useEffect, useState } from 'react'
import { Download, RefreshCw, Search, ShieldAlert } from 'lucide-react'
import { ADMIN_CANCELLATION_REASONS, CANCELLATION_REASONS } from '../../lib/cancellation'
import { supabaseBrowser } from '../../lib/supabase-browser'

interface CancellationRow {
  id: string
  reference: string
  customer_name: string | null
  customer_phone: string | null
  total_paise: number
  payment_method: string | null
  previous_order_status: string | null
  cancellation_reason: string | null
  cancelled_by_role: string | null
  cancelled_at: string | null
  refund_amount_paise: number | null
  refund_status: string | null
  provider_refund_id: string | null
  refund_failure_reason: string | null
}

interface CancellationsResponse {
  kpis: {
    totalCancelled: number
    todaysCancelled: number
    customerCancelled: number
    adminCancelled: number
    cancellationRate: number
    totalCancelledValuePaise: number
    pendingRefunds: number
    completedRefunds: number
    failedRefunds: number
    totalRefundedPaise: number
  }
  analytics: {
    reasonBreakdown: Array<{ reason: string; count: number }>
    dailyTrend: Array<{ date: string; count: number; valuePaise: number }>
  }
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
  rows: CancellationRow[]
}

export function CancellationsPanel() {
  const [data, setData] = useState<CancellationsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [reason, setReason] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('')
  const [refundStatus, setRefundStatus] = useState('')
  const [cancelledBy, setCancelledBy] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  const fetchCancellations = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const supabase = supabaseBrowser()
      const session = supabase ? (await supabase.auth.getSession()).data.session : null
      const headers: Record<string, string> = {}
      if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`

      const params = new URLSearchParams()
      if (search.trim()) params.set('search', search.trim())
      if (reason) params.set('reason', reason)
      if (paymentMethod) params.set('paymentMethod', paymentMethod)
      if (refundStatus) params.set('refundStatus', refundStatus)
      if (cancelledBy) params.set('cancelledBy', cancelledBy)
      if (dateFrom) params.set('dateFrom', dateFrom)
      if (dateTo) params.set('dateTo', dateTo)
      params.set('page', String(page))

      const res = await timedFetch(`/api/admin/cancellations?${params.toString()}`, { headers })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Failed to load cancellations')
      setData(json)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load cancellations.')
    } finally {
      setLoading(false)
    }
  }, [search, reason, paymentMethod, refundStatus, cancelledBy, dateFrom, dateTo, page])

  useEffect(() => {
    const request = window.setTimeout(() => { void fetchCancellations() }, 0)
    return () => window.clearTimeout(request)
  }, [fetchCancellations])

  const [exporting, setExporting] = useState(false)
  async function handleExportCsv() {
    setExporting(true)
    try {
      const supabase = supabaseBrowser()
      const session = supabase ? (await supabase.auth.getSession()).data.session : null
      const headers: Record<string, string> = {}
      if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`

      const params = new URLSearchParams({ format: 'csv' })
      if (search.trim()) params.set('search', search.trim())
      if (reason) params.set('reason', reason)
      if (paymentMethod) params.set('paymentMethod', paymentMethod)
      if (refundStatus) params.set('refundStatus', refundStatus)
      if (cancelledBy) params.set('cancelledBy', cancelledBy)
      if (dateFrom) params.set('dateFrom', dateFrom)
      if (dateTo) params.set('dateTo', dateTo)

      const res = await timedFetch(`/api/admin/cancellations?${params.toString()}`, { headers })
      if (!res.ok) throw new Error()
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `rojfresh-cancellations.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      setError('Unable to export cancellations. Try again.')
    } finally {
      setExporting(false)
    }
  }

  async function handleMarkRefundCompleted(orderId: string) {
    const refId = window.prompt('Enter payment gateway refund reference ID:')
    if (!refId?.trim()) return
    setUpdatingId(orderId)
    try {
      const supabase = supabaseBrowser()
      const session = supabase ? (await supabase.auth.getSession()).data.session : null
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`

      const res = await timedFetch('/api/admin/cancellations', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          orderId,
          refundStatus: 'completed',
          providerRefundId: refId.trim(),
        }),
      })
      if (!res.ok) throw new Error()
      await fetchCancellations()
    } catch {
      setError('Unable to confirm the refund update. Refresh before trying again.')
    } finally {
      setUpdatingId(null)
    }
  }

  const allReasons = Array.from(new Set([...CANCELLATION_REASONS, ...ADMIN_CANCELLATION_REASONS]))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#0B1F3A]">Order Cancellations &amp; Refunds</h2>
          <p className="text-xs text-[#5A738C]">
            Real-time cancellation metrics, refund tracking, and audit-ready CSV export.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchCancellations}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE8F2] bg-white px-3 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-[#F3F8FC]"
          >
            {loading ? <ButtonLoader /> : <RefreshCw size={14} />}
            Refresh
          </button>
          <button
            type="button"
            disabled={exporting} onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D6EFD] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B5ED7]"
          >
            <Download className="h-3.5 w-3.5" />
            <BusyLabel busy={exporting}>Export CSV</BusyLabel>
          </button>
        </div>
      </div>

      {loading && !data && <DashboardSkeleton orders />}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* KPI Cards */}
      {data && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: 'Total Cancelled', value: data.kpis.totalCancelled },
            { label: "Today's Cancelled", value: data.kpis.todaysCancelled },
            { label: 'Cancellation Rate', value: `${data.kpis.cancellationRate}%` },
            { label: 'Customer / Admin', value: `${data.kpis.customerCancelled} / ${data.kpis.adminCancelled}` },
            { label: 'Cancelled Value', value: `₹${(data.kpis.totalCancelledValuePaise / 100).toFixed(0)}` },
            { label: 'Pending Refunds', value: data.kpis.pendingRefunds },
            { label: 'Completed Refunds', value: data.kpis.completedRefunds },
            { label: 'Failed Refunds', value: data.kpis.failedRefunds },
            { label: 'Total Refunded', value: `₹${(data.kpis.totalRefundedPaise / 100).toFixed(0)}` },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-xl border border-[#DCE8F2] bg-white p-3.5">
              <p className="text-[11px] font-medium text-[#5A738C]">{kpi.label}</p>
              <p className="mt-1 text-lg font-bold text-[#0B1F3A]">{kpi.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="grid gap-2.5 rounded-2xl border border-[#DCE8F2] bg-white p-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5A738C]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Search Order ID, name, phone..."
            className="w-full rounded-xl border border-[#DCE8F2] py-2 pl-8 pr-3 text-xs outline-none focus:border-[#0D6EFD]"
          />
        </div>
        <select
          value={reason}
          onChange={(e) => {
            setReason(e.target.value)
            setPage(1)
          }}
          className="rounded-xl border border-[#DCE8F2] px-2.5 py-2 text-xs outline-none focus:border-[#0D6EFD]"
        >
          <option value="">All Reasons</option>
          {allReasons.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          value={refundStatus}
          onChange={(e) => {
            setRefundStatus(e.target.value)
            setPage(1)
          }}
          className="rounded-xl border border-[#DCE8F2] px-2.5 py-2 text-xs outline-none focus:border-[#0D6EFD]"
        >
          <option value="">All Refund Statuses</option>
          <option value="none">Not Required</option>
          <option value="pending">Pending</option>
          <option value="processing">Processing</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
        </select>
        <select
          value={cancelledBy}
          onChange={(e) => {
            setCancelledBy(e.target.value)
            setPage(1)
          }}
          className="rounded-xl border border-[#DCE8F2] px-2.5 py-2 text-xs outline-none focus:border-[#0D6EFD]"
        >
          <option value="">Cancelled By (All)</option>
          <option value="customer">Customer</option>
          <option value="admin">Admin</option>
        </select>
        <select
          value={paymentMethod}
          onChange={(e) => {
            setPaymentMethod(e.target.value)
            setPage(1)
          }}
          className="rounded-xl border border-[#DCE8F2] px-2.5 py-2 text-xs outline-none focus:border-[#0D6EFD]"
        >
          <option value="">All Payments</option>
          <option value="cod">COD</option>
          <option value="razorpay">Razorpay</option>
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value)
            setPage(1)
          }}
          aria-label="Date from"
          className="rounded-xl border border-[#DCE8F2] px-2.5 py-2 text-xs outline-none focus:border-[#0D6EFD]"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => {
            setDateTo(e.target.value)
            setPage(1)
          }}
          aria-label="Date to"
          className="rounded-xl border border-[#DCE8F2] px-2.5 py-2 text-xs outline-none focus:border-[#0D6EFD]"
        />
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-[#DCE8F2] bg-white">
        <table className="w-full min-w-[900px] text-left text-xs">
          <thead className="border-b border-[#E5EEF6] bg-[#F7FAFD] text-[#4B647D]">
            <tr>
              <th className="px-4 py-3 font-semibold">Order ID</th>
              <th className="px-4 py-3 font-semibold">Customer</th>
              <th className="px-4 py-3 font-semibold">Amount</th>
              <th className="px-4 py-3 font-semibold">Payment</th>
              <th className="px-4 py-3 font-semibold">Prev Status</th>
              <th className="px-4 py-3 font-semibold">Reason</th>
              <th className="px-4 py-3 font-semibold">By</th>
              <th className="px-4 py-3 font-semibold">Refund</th>
              <th className="px-4 py-3 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0F5FA]">
            {(data?.rows ?? []).map((row) => (
              <tr key={row.id} className="hover:bg-[#F9FCFF]">
                <td className="px-4 py-3 font-semibold text-[#0B1F3A]">#{row.reference}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-[#0B1F3A]">{row.customer_name ?? 'Customer'}</div>
                  <div className="text-[11px] text-[#5A738C]">{row.customer_phone ?? '—'}</div>
                </td>
                <td className="px-4 py-3 font-semibold">₹{(row.total_paise / 100).toFixed(2)}</td>
                <td className="px-4 py-3 uppercase">{row.payment_method ?? '—'}</td>
                <td className="px-4 py-3">{row.previous_order_status ?? '—'}</td>
                <td className="max-w-[180px] truncate px-4 py-3" title={row.cancellation_reason ?? ''}>
                  {row.cancellation_reason ?? '—'}
                </td>
                <td className="px-4 py-3 capitalize">{row.cancelled_by_role ?? 'customer'}</td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-[#F3F8FC] px-2.5 py-0.5 text-[11px] font-semibold uppercase text-[#334E68]">
                    {row.refund_status ?? 'none'}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {(row.refund_status === 'pending' || row.refund_status === 'failed' || row.refund_status === 'processing') && (
                    <button
                      type="button"
                      disabled={updatingId === row.id}
                      onClick={() => handleMarkRefundCompleted(row.id)}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <BusyLabel busy={updatingId === row.id}>Mark Refunded</BusyLabel>
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
