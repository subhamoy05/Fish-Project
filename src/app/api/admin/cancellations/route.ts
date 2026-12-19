import { NextResponse } from 'next/server'
import { STAFF_ROLES, requireAuthUser, writeAuditLog } from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response
  if (!auth.roles.some((role) => STAFF_ROLES.includes(role))) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 })
  }

  const url = new URL(request.url)
  const search = (url.searchParams.get('search') ?? '').trim().toLowerCase()
  const reasonFilter = (url.searchParams.get('reason') ?? '').trim()
  const paymentMethodFilter = (url.searchParams.get('paymentMethod') ?? '').trim()
  const refundStatusFilter = (url.searchParams.get('refundStatus') ?? '').trim()
  const cancelledByFilter = (url.searchParams.get('cancelledBy') ?? '').trim()
  const dateFrom = (url.searchParams.get('dateFrom') ?? '').trim()
  const dateTo = (url.searchParams.get('dateTo') ?? '').trim()
  const sortBy = url.searchParams.get('sortBy') ?? 'cancelled_at'
  const sortDir = url.searchParams.get('sortDir') === 'asc' ? 'asc' : 'desc'
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1))
  const pageSize = Math.min(100, Math.max(5, Number(url.searchParams.get('pageSize') ?? 20)))
  const format = url.searchParams.get('format')

  // Fetch all cancelled orders + total orders count for rate calculation
  const [{ data: cancelledOrders, error: cErr }, { count: totalOrdersCount }] = await Promise.all([
    auth.admin
      .from('orders')
      .select(
        'id, reference, customer_id, customer_name, customer_phone, total_paise, payment_method, payment_status, status, previous_order_status, cancellation_reason, cancellation_note, cancelled_by, cancelled_by_role, cancelled_at, refund_status, refund_amount_paise, refunded_at, created_at'
      )
      .eq('status', 'cancelled')
      .order('cancelled_at', { ascending: false, nullsFirst: false }),
    auth.admin.from('orders').select('id', { count: 'exact', head: true }),
  ])

  if (cErr) {
    return NextResponse.json({ error: cErr.message }, { status: 500 })
  }

  const allCancelled = cancelledOrders ?? []

  // Fetch refund transactions for provider_refund_id
  const orderIds = allCancelled.map((o) => o.id)
  const refundTxMap = new Map<string, { provider_refund_id: string | null; failure_reason: string | null }>()
  if (orderIds.length > 0) {
    const { data: refundTxs } = await auth.admin
      .from('refund_transactions')
      .select('order_id, provider_refund_id, failure_reason')
      .in('order_id', orderIds)
    for (const tx of refundTxs ?? []) {
      refundTxMap.set(tx.order_id, {
        provider_refund_id: tx.provider_refund_id,
        failure_reason: tx.failure_reason,
      })
    }
  }

  // Compute KPIs from actual database records
  const now = new Date()
  const todayIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now)

  let todaysCancelled = 0
  let customerCancelled = 0
  let adminCancelled = 0
  let totalCancelledValuePaise = 0
  let pendingRefunds = 0
  let completedRefunds = 0
  let failedRefunds = 0
  let totalRefundedPaise = 0

  const reasonCounts = new Map<string, number>()
  const dailyTrendMap = new Map<string, { date: string; count: number; valuePaise: number }>()

  for (const o of allCancelled) {
    const cancelledAtIso = o.cancelled_at ?? o.created_at
    const cancelledIstDate = cancelledAtIso
      ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(cancelledAtIso))
      : ''
    if (cancelledIstDate === todayIst) todaysCancelled += 1

    const role = o.cancelled_by_role ?? 'customer'
    if (role === 'admin' || role === 'super_admin') {
      adminCancelled += 1
    } else {
      customerCancelled += 1
    }

    const totalPaise = Number(o.total_paise ?? 0)
    totalCancelledValuePaise += totalPaise

    const rStatus = o.refund_status ?? 'none'
    const rAmount = Number(o.refund_amount_paise ?? 0)
    if (rStatus === 'pending' || rStatus === 'processing') pendingRefunds += 1
    if (rStatus === 'completed') {
      completedRefunds += 1
      totalRefundedPaise += rAmount
    }
    if (rStatus === 'failed') failedRefunds += 1

    const reason = o.cancellation_reason || 'Unspecified'
    reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1)

    if (cancelledIstDate) {
      const existing = dailyTrendMap.get(cancelledIstDate) ?? { date: cancelledIstDate, count: 0, valuePaise: 0 }
      existing.count += 1
      existing.valuePaise += totalPaise
      dailyTrendMap.set(cancelledIstDate, existing)
    }
  }

  const totalOrders = totalOrdersCount ?? allCancelled.length
  const cancellationRate = totalOrders > 0 ? Number(((allCancelled.length / totalOrders) * 100).toFixed(2)) : 0

  // Filter rows
  const filtered = allCancelled.filter((o) => {
    if (search) {
      const ref = (o.reference ?? '').toLowerCase()
      const name = (o.customer_name ?? '').toLowerCase()
      const phone = (o.customer_phone ?? '').toLowerCase()
      if (!ref.includes(search) && !name.includes(search) && !phone.includes(search)) return false
    }
    if (reasonFilter && o.cancellation_reason !== reasonFilter) return false
    if (paymentMethodFilter && o.payment_method !== paymentMethodFilter) return false
    if (refundStatusFilter && (o.refund_status ?? 'none') !== refundStatusFilter) return false
    if (cancelledByFilter) {
      const role = o.cancelled_by_role ?? 'customer'
      if (cancelledByFilter === 'customer' && role !== 'customer') return false
      if (cancelledByFilter === 'admin' && role !== 'admin' && role !== 'super_admin') return false
    }
    if (dateFrom || dateTo) {
      const cDate = (o.cancelled_at ?? o.created_at ?? '').slice(0, 10)
      if (dateFrom && cDate < dateFrom) return false
      if (dateTo && cDate > dateTo) return false
    }
    return true
  })

  // Sort
  filtered.sort((a, b) => {
    const dir = sortDir === 'asc' ? 1 : -1
    if (sortBy === 'total_paise') return (Number(a.total_paise ?? 0) - Number(b.total_paise ?? 0)) * dir
    if (sortBy === 'refund_amount_paise')
      return (Number(a.refund_amount_paise ?? 0) - Number(b.refund_amount_paise ?? 0)) * dir
    const aTime = Date.parse(a.cancelled_at ?? a.created_at ?? '') || 0
    const bTime = Date.parse(b.cancelled_at ?? b.created_at ?? '') || 0
    return (aTime - bTime) * dir
  })

  // CSV export
  if (format === 'csv') {
    const header = [
      'Order ID',
      'Customer Name',
      'Customer Phone',
      'Order Amount (INR)',
      'Payment Method',
      'Previous Status',
      'Cancellation Reason',
      'Cancelled By',
      'Cancellation Date',
      'Refund Amount (INR)',
      'Refund Status',
      'Provider Refund ID',
    ].join(',')

    const csvRows = filtered.map((o) => {
      const tx = refundTxMap.get(o.id)
      const cols = [
        o.reference,
        o.customer_name ?? '',
        o.customer_phone ?? '',
        (Number(o.total_paise ?? 0) / 100).toFixed(2),
        o.payment_method ?? '',
        o.previous_order_status ?? '',
        o.cancellation_reason ?? '',
        o.cancelled_by_role ?? 'customer',
        o.cancelled_at ?? '',
        (Number(o.refund_amount_paise ?? 0) / 100).toFixed(2),
        o.refund_status ?? 'none',
        tx?.provider_refund_id ?? '',
      ]
      return cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')
    })

    return new NextResponse([header, ...csvRows].join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="tazamachh-cancellations-${todayIst}.csv"`,
      },
    })
  }

  const totalFiltered = filtered.length
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize).map((o) => ({
    ...o,
    provider_refund_id: refundTxMap.get(o.id)?.provider_refund_id ?? null,
    refund_failure_reason: refundTxMap.get(o.id)?.failure_reason ?? null,
  }))

  return NextResponse.json({
    kpis: {
      totalCancelled: allCancelled.length,
      todaysCancelled,
      customerCancelled,
      adminCancelled,
      cancellationRate,
      totalCancelledValuePaise,
      pendingRefunds,
      completedRefunds,
      failedRefunds,
      totalRefundedPaise,
    },
    analytics: {
      reasonBreakdown: Array.from(reasonCounts.entries())
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count),
      dailyTrend: Array.from(dailyTrendMap.values())
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-30),
    },
    pagination: {
      page: safePage,
      pageSize,
      total: totalFiltered,
      totalPages,
    },
    rows: paginated,
  })
}

export async function PATCH(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response
  if (!auth.roles.some((role) => STAFF_ROLES.includes(role))) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 })
  }

  const body = (await request.json().catch(() => ({}))) as {
    orderId?: string
    refundStatus?: 'pending' | 'processing' | 'completed' | 'failed'
    providerRefundId?: string
    failureReason?: string
  }

  if (!body.orderId || !body.refundStatus) {
    return NextResponse.json({ error: 'orderId and refundStatus are required.' }, { status: 400 })
  }

  if (body.refundStatus === 'completed' && !body.providerRefundId?.trim()) {
    return NextResponse.json(
      { error: 'A refund reference ID is required before marking a refund as completed.' },
      { status: 400 }
    )
  }

  const nowIso = new Date().toISOString()
  const { error: ordErr } = await auth.admin
    .from('orders')
    .update({
      refund_status: body.refundStatus,
      refunded_at: body.refundStatus === 'completed' ? nowIso : null,
      updated_at: nowIso,
    })
    .eq('id', body.orderId)
    .eq('status', 'cancelled')

  if (ordErr) {
    return NextResponse.json({ error: ordErr.message }, { status: 500 })
  }

  await auth.admin
    .from('refund_transactions')
    .update({
      refund_status: body.refundStatus,
      provider_refund_id: body.providerRefundId?.trim() || null,
      failure_reason: body.failureReason?.trim() || null,
      processed_by: auth.user.id,
      updated_at: nowIso,
    })
    .eq('order_id', body.orderId)

  await writeAuditLog(auth.admin, auth.user.id, 'admin.refund.update', 'orders', body.orderId, {
    refund_status: body.refundStatus,
    provider_refund_id: body.providerRefundId?.trim() || null,
  })

  return NextResponse.json({ ok: true })
}
