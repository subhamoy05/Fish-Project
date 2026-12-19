'use client'

import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, Loader2, X } from 'lucide-react'
import { CANCELLATION_REASONS, validateCancellationInput } from '../../lib/cancellation'
import { supabaseBrowser } from '../../lib/supabase-browser'

export interface CancelOrderModalOrder {
  id?: string
  reference: string
  totalPaise: number
  paymentMethod?: string
  itemsSummary: string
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
  const [reason, setReason] = useState<string>(CANCELLATION_REASONS[0])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!order) return null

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

      const res = await fetch(`/api/orders/${encodeURIComponent(order.reference)}/cancel`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ reason: check.reason, note: check.note }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || 'Could not cancel order. Please try again.')
      }

      onCancelled({
        reference: order.reference,
        message: data.message || 'Your order has been cancelled successfully.',
        refundStatus: data.order?.refundStatus,
        paymentMessage: data.order?.paymentMessage,
      })
      setNote('')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => !busy && onClose()}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-order-title"
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18 }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <h2 id="cancel-order-title" className="text-lg font-bold text-slate-900">
                    Cancel Order {order.reference}
                  </h2>
                  <p className="text-xs text-slate-500">This action cannot be undone once confirmed.</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                disabled={busy}
                onClick={onClose}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Items</span>
                <span className="text-right font-medium text-slate-800">{order.itemsSummary}</span>
              </div>
              <div className="mt-1.5 flex justify-between gap-2">
                <span className="text-slate-500">Total Amount</span>
                <span className="font-semibold text-slate-900">
                  ₹{(order.totalPaise / 100).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="mt-1.5 flex justify-between gap-2">
                <span className="text-slate-500">Payment Method</span>
                <span className="font-medium text-slate-800">{order.paymentMethod || 'Cash on Delivery'}</span>
              </div>
            </div>

            <form onSubmit={handleConfirm} className="mt-4 space-y-4">
              <div>
                <label htmlFor="cancel-reason" className="block text-sm font-medium text-slate-700">
                  Reason for cancellation
                </label>
                <select
                  id="cancel-reason"
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  disabled={busy}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {CANCELLATION_REASONS.map(r => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cancel-note" className="block text-sm font-medium text-slate-700">
                  Additional comments {reason === 'Other' ? <span className="text-red-600">*</span> : '(optional)'}
                </label>
                <textarea
                  id="cancel-note"
                  rows={3}
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  disabled={busy}
                  placeholder={reason === 'Other' ? 'Please tell us why you are cancelling...' : 'Any extra details...'}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              {error && (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Keep My Order
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {busy && <Loader2 size={16} className="animate-spin" />}
                  {busy ? 'Cancelling...' : 'Confirm Cancellation'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
