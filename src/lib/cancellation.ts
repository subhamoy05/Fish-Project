export const CANCELLATION_REASONS = [
  'Ordered by mistake',
  'Changed my mind',
  'Incorrect delivery address',
  'Delivery timing issue',
  'Found a better price',
  'Other',
] as const

export type CancellationReason = (typeof CANCELLATION_REASONS)[number]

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
  const cutoffTime = /^\d{2}:\d{2}$/.test(params.cutoffTime ?? '') ? (params.cutoffTime as string) : '21:00'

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
  if (!y || !m || !d) {
    return {
      allowed: true,
      cutoffEnabled,
      cutoffTime,
      deadlineIso: null,
      deadlineLabel: `Before ${cutoffTime} IST`,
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
  now?: Date
}): { eligible: boolean; reason?: string; deadline: CancellationDeadlineInfo } {
  const deadline = getCancellationDeadlineInfo({
    deliveryDate: params.deliveryDate,
    cutoffEnabled: params.cutoffEnabled,
    cutoffTime: params.cutoffTime,
    now: params.now,
  })

  if (params.status === 'cancelled') {
    return { eligible: false, reason: 'This order is already cancelled.', deadline }
  }
  if (!CUSTOMER_CANCELLABLE_STATUSES.has(params.status)) {
    return {
      eligible: false,
      reason: 'Cancellation is unavailable once fish preparation, cutting, packaging, or delivery has started.',
      deadline,
    }
  }
  if (!deadline.allowed) {
    return { eligible: false, reason: deadline.reason, deadline }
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
