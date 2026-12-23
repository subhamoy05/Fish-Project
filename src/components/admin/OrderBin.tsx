import { Text as LocalizedText } from '@/lib/i18n'
import { BusyLabel } from '@/components/loading'
import * as Dialog from '@radix-ui/react-dialog'
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminFetch, formatInr, type AdminOrder } from './admin-types'
import './order-bin.css'

type Action = 'delete' | 'restore' | 'purge'
const labels = { delete: 'Delete Order', restore: 'Restore Order', purge: 'Permanently Delete' }

export function useOrderBin(
  supabase: SupabaseClient,
  notify: (message: string) => void,
  onSaved: () => Promise<void>,
  closeDetails: () => void,
) {
  const [bin, setBin] = useState(false)
  const [page, setPage] = useState(0)
  const [checked, setChecked] = useState<string[]>([])
  const [pending, setPending] = useState<{ action: Action; orders: AdminOrder[] } | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  function reset() {
    setPage(0)
    setChecked([])
    closeDetails()
  }
  function ask(action: Action, orders: AdminOrder[]) {
    if (lock.current) return
    setTyped('')
    setError('')
    setPending({ action, orders })
  }
  async function submit() {
    if (!pending || lock.current || (pending.action === 'purge' && typed !== 'DELETE')) return
    const { action, orders } = pending
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await adminFetch(supabase, '/api/admin/orders/bin', {
        method: 'POST',
        body: JSON.stringify({ action, ids: orders.map((o) => o.id), confirmation: typed }),
      })
      setPending(null)
      setChecked([])
      closeDetails()
      const subject = orders.length === 1 ? 'Order' : orders.length + ' orders'
      notify(
        subject +
          (action === 'restore'
            ? ' restored successfully.'
            : action === 'delete'
              ? ' moved to Recycle Bin.'
              : ' permanently deleted.'),
      )
      await onSaved()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Order update failed.'
      setError(message)
      notify(message)
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  function actions(o: AdminOrder, superAdmin: boolean, details = false) {
    return bin ? (
      <>
        <button className="btn secondary" onClick={() => ask('restore', [o])}>
          <RotateCcw size={16} />
          Restore Order
        </button>
        {superAdmin && (
          <button className="order-danger" onClick={() => ask('purge', [o])}>
            <Trash2 size={16} />
            Permanently Delete
          </button>
        )}
      </>
    ) : o.canArchive ? (
      <button
        className="order-danger"
        title="Delete Order"
        aria-label="Delete Order"
        onClick={() => ask('delete', [o])}
      >
        <Trash2 size={17} />
        {details && 'Delete Order'}
      </button>
    ) : null
  }
  const action = pending?.action ?? 'delete'
  const count = pending?.orders.length ?? 0
  const single = count === 1 ? pending?.orders[0] : null
  const label = single ? labels[action] : action === 'restore' ? 'Restore Selected' : 'Delete Selected'
  const modal = pending && (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !lock.current) setPending(null)
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="order-shade" />
        <Dialog.Content className="order-confirm" onPointerDownOutside={(e) => e.preventDefault()}>
          {action === 'restore' ? <RotateCcw color="#12735c" /> : <AlertTriangle color="#bc2828" />}
          <Dialog.Title>
            {action === 'purge'
              ? 'Permanently Delete Order'
              : single
                ? label
                : (action === 'restore' ? 'Restore ' : 'Delete ') + count + ' orders'}
            ?
          </Dialog.Title>
          <Dialog.Description>
            {action === 'delete'
              ? single
                ? 'Are you sure you want to move this order to the Recycle Bin?'
                : 'Move all ' + count + ' selected orders to the Recycle Bin?'
              : action === 'restore'
                ? 'Return ' + (single ? 'this order' : count + ' orders') + ' to Order History?'
                : 'This cannot be undone. Orders under retention or with linked records are protected.'}
          </Dialog.Description>
          {single && (
            <dl>
              {Object.entries({
                'Order ID': single.reference,
                Customer: single.customer?.full_name || 'Customer',
                Amount: formatInr(single.totalPaise),
                'Order date': new Date(single.createdAt).toLocaleDateString('en-IN'),
                Status: single.status.replaceAll('_', ' '),
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {action === 'purge' && (
            <label className="field">
              Type DELETE to confirm
              <input autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="order-tools">
            <Dialog.Close className="btn secondary" disabled={busy}>
              {<LocalizedText>{"Cancel"}</LocalizedText>}
            </Dialog.Close>
            <button
              className={action === 'restore' ? 'btn' : 'order-danger solid'}
              disabled={busy || (action === 'purge' && typed !== 'DELETE')}
              onClick={submit}
            >
              <BusyLabel busy={busy}>{label}</BusyLabel>
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
  return { bin, setBin, page, setPage, checked, setChecked, ask, reset, modal, actions, busy }
}
