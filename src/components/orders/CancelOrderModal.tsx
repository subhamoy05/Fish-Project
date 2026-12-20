'use client'

import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Clock, Loader2, ShoppingBag, X } from 'lucide-react'
import Link from 'next/link'
import {
  ADMIN_CANCELLATION_REASONS,
  CANCELLATION_REASONS,
  validateCancellationInput,
} from '../../lib/cancellation'
import { supabaseBrowser } from '../../lib/supabase-browser'

export interface CancelOrderModalOrder {
  id?: string
  reference: string
  totalPaise: number
  paymentMethod?: string
  paymentStatus?: string
  status?: string
  itemsSummary: string
  deadlineLabel?: string
}

export function CancelOrderModal({
  order,
  open,
  onClose,
  onCancelled,
  isAdmin = false,
}: {
  order: CancelOrderModalOrder | null
  open: boolean
  onClose: () => void
  onCancelled: (result: { reference: string; message: string; refundStatus?: string; paymentMessage?: string }) => void
  isAdmin?: boolean
}) {
  const prefersReducedMotion = useReducedMotion()
  const reasons = isAdmin ? ADMIN_CANCELLATION_REASONS : CANCELLATION_REASONS

  const [reason, setReason] = useState<string>('')
  const [note, setNote] = useState('')
  const [internalAdminNote, setInternalAdminNote] = useState('')
  const [overrideConfirmed, setOverrideConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [successInfo, setSuccessInfo] = useState<{
    reference: string
    cancelledAt: string
    reason: string
    refundMessage: string
  } | null>(null)

  useEffect(() => {
    if (open) return
    const reset = window.setTimeout(() => {
      setReason('')
      setNote('')
      setInternalAdminNote('')
      setOverrideConfirmed(false)
      setError('')
      setSuccessInfo(null)
    }, 0)
    return () => window.clearTimeout(reset)
  }, [open])

  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, busy, onClose])

  if (!order) return null

  const needsOverride =
    isAdmin && ['preparing', 'packed', 'out_for_delivery'].includes(order.status ?? '')
  const isOther = reason === 'Other'
  const isValid =
    Boolean(reason) &&
    (!isOther || note.trim().length > 0) &&
    (!needsOverride || overrideConfirmed)

  const isCod = (order.paymentMethod ?? '').toLowerCase() === 'cod' || order.paymentStatus !== 'paid'
  const refundInfoText = isCod
    ? 'Cash on Delivery: No payment is required.'
    : 'Prepaid order: Eligible refund will be initiated to your original payment method.'

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault()
    if (!order || busy) return
    setError('')

    const check = validateCancellationInput({ reason, note, isStaff: isAdmin })
    if (!check.ok) {
      setError(check.error)
      return
    }

    setBusy(true)
    try {
      const supabase = supabaseBrowser()
      const session = supabase ? (await supabase.auth.getSession()).data.session : null
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`
      }

      const idempotencyKey = `cancel_${order.reference}_${Date.now()}`
      const res = await fetch(`/api/orders/${encodeURIComponent(order.reference)}/cancel`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          reason: check.reason,
          note: check.note,
          internalAdminNote: isAdmin ? internalAdminNote : undefined,
          overrideConfirmed: needsOverride ? overrideConfirmed : undefined,
          idempotencyKey,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || 'Could not cancel order. Please try again.')
      }

      const refundMessage = isCod
        ? 'Your order has been cancelled successfully. No payment is required.'
        : 'Your order has been cancelled successfully. Your refund status is available in Order Details.'

      setSuccessInfo({
        reference: order.reference,
        cancelledAt: new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date()),
        reason: check.reason,
        refundMessage,
      })

      onCancelled({
        reference: order.reference,
        message: data.message || refundMessage,
        refundStatus: data.order?.refundStatus,
        paymentMessage: data.order?.paymentMessage,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn\'t complete your request. Please check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-modal-title"
        >
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => !busy && onClose()}
            className="fixed inset-0 bg-[#0B1F3A]/45 backdrop-blur-sm"
          />

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.22 }}
            className="relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#DCE8F2] bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl"
          >
            {successInfo ? (
              <div className="flex flex-col items-center p-6 text-center sm:p-8">
                <motion.div
                  initial={prefersReducedMotion ? false : { scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                  className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"
                >
                  <CheckCircle2 className="h-9 w-9" />
                </motion.div>
                <h2 id="cancel-modal-title" className="text-xl font-bold text-[#0B1F3A]">
                  Order Cancelled Successfully
                </h2>
                <p className="mt-2 text-sm text-[#4B647D]">{successInfo.refundMessage}</p>

                <div className="mt-5 w-full space-y-2 rounded-xl border border-[#DCE8F2] bg-[#F6FAFE] p-4 text-left text-xs text-[#334E68]">
                  <div className="flex justify-between">
                    <span className="text-[#5A738C]">Order Reference</span>
                    <span className="font-semibold text-[#0B1F3A]">#{successInfo.reference}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5A738C]">Cancelled On</span>
                    <span className="font-medium">{successInfo.cancelledAt} IST</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#5A738C]">Reason</span>
                    <span className="text-right font-medium text-[#0B1F3A]">{successInfo.reason}</span>
                  </div>
                </div>

                <div className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row">
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 rounded-xl border border-[#DCE8F2] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B1F3A] transition hover:bg-[#F3F8FC]"
                  >
                    Back to My Orders
                  </button>
                  <Link
                    href="/shop"
                    onClick={onClose}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0D6EFD] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0B5ED7]"
                  >
                    <ShoppingBag className="h-4 w-4" />
                    Continue Shopping
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between border-b border-[#E5EEF6] px-5 py-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
                      <AlertTriangle className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 id="cancel-modal-title" className="text-base font-bold text-[#0B1F3A] sm:text-lg">
                        Cancel your order?
                      </h2>
                      <p className="text-xs text-[#5A738C]">
                        We&apos;re sorry to see you cancel. Please tell us why you want to cancel this order.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onClose}
                    aria-label="Close modal"
                    className="rounded-lg p-1.5 text-[#5A738C] transition hover:bg-[#F3F8FC] hover:text-[#0B1F3A] disabled:opacity-40"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <form onSubmit={handleConfirm} className="flex flex-1 flex-col overflow-hidden">
                  <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
                    <div className="rounded-xl border border-[#DCE8F2] bg-[#F7FAFD] p-3.5 text-xs">
                      <div className="flex items-center justify-between font-semibold text-[#0B1F3A]">
                        <span>Order #{order.reference}</span>
                        <span>₹{(order.totalPaise / 100).toFixed(2)}</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[#4B647D]">{order.itemsSummary}</p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5EEF6] pt-2 text-[11px] text-[#5A738C]">
                        <span>Payment: {(order.paymentMethod ?? 'Online').toUpperCase()}</span>
                        {order.deadlineLabel && (
                          <span className="inline-flex items-center gap-1 text-[#0D6EFD]">
                            <Clock className="h-3 w-3" />
                            Cutoff: {order.deadlineLabel}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-[11px] font-medium text-[#334E68]">{refundInfoText}</p>
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#4B647D]">
                        Select Cancellation Reason *
                      </p>
                      <div className="grid gap-2">
                        {reasons.map((item) => {
                          const selected = reason === item
                          return (
                            <label
                              key={item}
                              className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition ${
                                selected
                                  ? 'border-[#0D6EFD] bg-[#F0F7FF] font-medium text-[#0B1F3A]'
                                  : 'border-[#DCE8F2] bg-white text-[#334E68] hover:border-[#B6D0E8]'
                              }`}
                            >
                              <input
                                type="radio"
                                name="cancellation_reason"
                                value={item}
                                checked={selected}
                                onChange={() => {
                                  setReason(item)
                                  setError('')
                                }}
                                disabled={busy}
                                className="h-4 w-4 accent-[#0D6EFD]"
                              />
                              <span>{item}</span>
                            </label>
                          )
                        })}
                      </div>
                    </div>

                    {(isOther || isAdmin) && (
                      <div>
                        <label htmlFor="cancel-note" className="mb-1.5 block text-xs font-semibold text-[#334E68]">
                          {isOther ? 'Please tell us more (required) *' : 'Additional note (optional)'}
                        </label>
                        <textarea
                          id="cancel-note"
                          rows={2}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          disabled={busy}
                          placeholder={isOther ? 'Please describe your reason...' : 'Optional details...'}
                          className="w-full rounded-xl border border-[#DCE8F2] px-3 py-2 text-sm text-[#0B1F3A] outline-none focus:border-[#0D6EFD]"
                        />
                      </div>
                    )}

                    {isAdmin && (
                      <div>
                        <label htmlFor="internal-admin-note" className="mb-1.5 block text-xs font-semibold text-[#334E68]">
                          Internal Admin Note (not visible to customer)
                        </label>
                        <textarea
                          id="internal-admin-note"
                          rows={2}
                          value={internalAdminNote}
                          onChange={(e) => setInternalAdminNote(e.target.value)}
                          disabled={busy}
                          placeholder="Internal operational notes..."
                          className="w-full rounded-xl border border-[#DCE8F2] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1F3A] outline-none focus:border-[#0D6EFD]"
                        />
                      </div>
                    )}

                    {needsOverride && (
                      <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                        <input
                          type="checkbox"
                          checked={overrideConfirmed}
                          onChange={(e) => setOverrideConfirmed(e.target.checked)}
                          disabled={busy}
                          className="mt-0.5 h-4 w-4 accent-amber-600"
                        />
                        <span>
                          <strong>Admin Override Required:</strong> This order is already in{' '}
                          <span className="font-semibold">{order.status}</span>. Confirm override to cancel and
                          notify the customer.
                        </span>
                      </label>
                    )}

                    {error && (
                      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                        {error}
                      </div>
                    )}
                  </div>

                  <div className="sticky bottom-0 flex flex-col-reverse gap-2 border-t border-[#E5EEF6] bg-white px-5 py-3.5 sm:flex-row sm:justify-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onClose}
                      className="rounded-xl border border-[#DCE8F2] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B1F3A] transition hover:bg-[#F3F8FC] disabled:opacity-50"
                    >
                      Keep My Order
                    </button>
                    <button
                      type="submit"
                      disabled={!isValid || busy}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busy ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Cancelling your order...
                        </>
                      ) : (
                        'Confirm Cancellation'
                      )}
                    </button>
                  </div>
                </form>
              </>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
