export const CANCELLATION_REASONS = [
  'Changed my mind',
  'Ordered by mistake',
  'Incorrect delivery address',
  'Found a better price',
  'Delivery timing issue',
  'Ordered incorrect fish or quantity',
  'Payment issue',
  'Other',
] as const

export const ADMIN_CANCELLATION_REASONS = [
  'Fish unavailable',
  'Insufficient stock',
  'Quality issue',
  'Delivery area issue',
  'Delivery capacity unavailable',
  'Customer requested cancellation',
  'Payment verification failed',
  'Operational issue',
  'Other',
] as const

export type CancellationReason = (typeof CANCELLATION_REASONS)[number]
export type AdminCancellationReason = (typeof ADMIN_CANCELLATION_REASONS)[number]

export const DEFAULT_CANCELLATION_SUPPORT_MESSAGE =
  'Your order is already being prepared or is no longer eligible for cancellation. Please contact customer support for assistance.'

export const CUSTOMER_CANCELLABLE_STATUSES = new Set(['pending_payment', 'confirmed'])
export const ADMIN_NON_CANCELLABLE_STATUSES = new Set(['delivered', 'cancelled'])

export type RefundStatus = 'none' | 'pending' | 'processing' | 'completed' | 'failed'

export interface CancellationDeadlineInfo {
  allowed: boolean
  cutoffEnabled: boolean
  cutoffTime: string
  deadlineIso: string | null
  deadlineLabel: string
  reason?: string
}

/**
 * Computes whether an order is within the Asia/Kolkata cancellation cutoff.
 * For next-day delivery, the cutoff is `cutoffTime` (default 21:00 IST) on the day before `deliveryDate`.
 */
export function getCancellationDeadlineInfo(params: {
  deliveryDate?: string | null
  cutoffEnabled?: boolean
  cutoffTime?: string | null
  now?: Date
}): CancellationDeadlineInfo {
  const cutoffEnabled = params.cutoffEnabled ?? true
  const cutoffTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(params.cutoffTime ?? '') ? (params.cutoffTime as string) : '21:00'

  if (!cutoffEnabled || !params.deliveryDate) {
    return {
      allowed: true,
      cutoffEnabled,
      cutoffTime,
      deadlineIso: null,
      deadlineLabel: cutoffEnabled ? `Before ${cutoffTime} IST on the evening prior to delivery` : 'No cutoff restriction',
    }
  }

  const [y, m, d] = params.deliveryDate.split('-').map(Number)
  const parsedDay = new Date(Date.UTC(y || 0, (m || 0) - 1, d || 0))
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.deliveryDate) ||
      !Number.isFinite(parsedDay.getTime()) || parsedDay.toISOString().slice(0, 10) !== params.deliveryDate) {
    return {
      allowed: false,
      cutoffEnabled,
      cutoffTime,
      deadlineIso: null,
      deadlineLabel: 'Cancellation deadline unavailable',
      reason: 'Please contact support to check cancellation eligibility.',
    }
  }

  const [hh, mm] = cutoffTime.split(':').map(Number)
  // Day before deliveryDate at cutoffTime in Asia/Kolkata (+05:30)
  const deliveryMidnightUtc = Date.UTC(y, m - 1, d, 0, 0, 0)
  const priorDayUtc = new Date(deliveryMidnightUtc - 24 * 60 * 60 * 1000)
  const py = priorDayUtc.getUTCFullYear()
  const pm = String(priorDayUtc.getUTCMonth() + 1).padStart(2, '0')
  const pd = String(priorDayUtc.getUTCDate()).padStart(2, '0')
  const deadlineIso = `${py}-${pm}-${pd}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+05:30`
  const deadlineMs = Date.parse(deadlineIso)
  const nowMs = (params.now ?? new Date()).getTime()
  if (!Number.isFinite(deadlineMs)) {
    return {
      allowed: false, cutoffEnabled, cutoffTime, deadlineIso: null,
      deadlineLabel: 'Cancellation deadline unavailable',
      reason: 'Please contact support to check cancellation eligibility.',
    }
  }

  const formattedDate = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(deadlineMs))

  const allowed = nowMs <= deadlineMs
  return {
    allowed,
    cutoffEnabled,
    cutoffTime,
    deadlineIso,
    deadlineLabel: `${formattedDate} IST`,
    reason: allowed ? undefined : `Cancellation deadline (${formattedDate} IST) has passed.`,
  }
}

export function getCustomerCancellationEligibility(params: {
  status: string
  deliveryDate?: string | null
  cutoffEnabled?: boolean
  cutoffTime?: string | null
  customerCancellationEnabled?: boolean
  allowedStatuses?: string[] | null
  supportMessage?: string | null
  now?: Date
}): { eligible: boolean; reason?: string; deadline: CancellationDeadlineInfo } {
  const deadline = getCancellationDeadlineInfo({
    deliveryDate: params.deliveryDate,
    cutoffEnabled: params.cutoffEnabled,
    cutoffTime: params.cutoffTime,
    now: params.now,
  })

  if (params.customerCancellationEnabled === false) {
    return {
      eligible: false,
      reason: params.supportMessage || DEFAULT_CANCELLATION_SUPPORT_MESSAGE,
      deadline,
    }
  }

  if (params.status === 'cancelled') {
    return { eligible: false, reason: 'This order is already cancelled.', deadline }
  }

  const allowedSet =
    params.allowedStatuses && params.allowedStatuses.length > 0
      ? new Set(params.allowedStatuses)
      : CUSTOMER_CANCELLABLE_STATUSES

  if (!allowedSet.has(params.status)) {
    return {
      eligible: false,
      reason: params.supportMessage || DEFAULT_CANCELLATION_SUPPORT_MESSAGE,
      deadline,
    }
  }
  if (!deadline.allowed) {
    return { eligible: false, reason: deadline.reason || 'The cancellation window for this order has closed.', deadline }
  }
  return { eligible: true, deadline }
}

export function validateCancellationInput(params: {
  reason?: string | null
  note?: string | null
  isStaff?: boolean
}): { ok: true; reason: string; note: string | null } | { ok: false; error: string } {
  const reason = (params.reason ?? '').trim()
  const note = (params.note ?? '').trim() || null

  if (!reason) {
    return { ok: false, error: 'Please select a cancellation reason.' }
  }
  if (!params.isStaff && !CANCELLATION_REASONS.includes(reason as CancellationReason)) {
    return { ok: false, error: 'Please select a valid cancellation reason.' }
  }
  if (reason === 'Other' && !note) {
    return { ok: false, error: 'Please provide additional comments when selecting "Other".' }
  }
  return { ok: true, reason, note }
}
