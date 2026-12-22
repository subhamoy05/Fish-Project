'use client'

import { AlertTriangle, CheckCircle2, Clock3, PackageCheck, RotateCcw, ShoppingBag, Truck } from 'lucide-react'

export type OrderHistoryRow = {
  id?: string
  from_status?: string | null
  to_status: string
  note?: string | null
  created_at: string
}

const TIMELINE_STAGES = [
  {
    key: 'placed',
    label: 'Order Placed',
    description: 'Your order has been received.',
    statuses: ['pending_payment'],
    Icon: ShoppingBag,
  },
  {
    key: 'confirmed',
    label: 'Order Confirmed',
    description: 'Confirmed for next-morning market sourcing.',
    statuses: ['confirmed'],
    Icon: CheckCircle2,
  },
  {
    key: 'preparing',
    label: 'Preparing Your Order',
    description: 'We source, clean and pack your order.',
    statuses: ['procurement_pending', 'procured', 'preparing', 'packed', 'assigned'],
    Icon: PackageCheck,
  },
  {
    key: 'delivery',
    label: 'Out for Delivery',
    description: 'On the way to your doorstep.',
    statuses: ['out_for_delivery'],
    Icon: Truck,
  },
  {
    key: 'delivered',
    label: 'Delivered',
    description: 'Delivered fresh to you.',
    statuses: ['delivered'],
    Icon: CheckCircle2,
  },
]

function stageIndex(status: string) {
  return TIMELINE_STAGES.findIndex(stage => stage.statuses.includes(status))
}

function formatTimestamp(iso?: string | null) {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function OrderTrackingTimeline({
  status,
  paymentStatus,
  createdAt,
  history = [],
}: {
  status: string
  paymentStatus?: string
  createdAt?: string
  history?: OrderHistoryRow[]
}) {
  const isCancelled = status === 'cancelled'
  const isFailed = status === 'delivery_failed'
  const isRefunded = paymentStatus === 'refunded' || paymentStatus === 'partially_refunded'

  const activeStageIndex = stageIndex(status)

  const timestampByStage = new Map<string, { time: string; note?: string | null }>()
  if (createdAt) {
    timestampByStage.set('placed', { time: createdAt })
  }
  for (const h of history) {
    const stage = TIMELINE_STAGES[stageIndex(h.to_status)]
    if (stage && (!timestampByStage.has(stage.key) || h.created_at < timestampByStage.get(stage.key)!.time)) {
      timestampByStage.set(stage.key, { time: h.created_at, note: h.note })
    }
  }

  return (
    <div className="tracking-timeline-wrap">
      {(isCancelled || isFailed || isRefunded) && (
        <div className={`tracking-alert ${isCancelled || isFailed ? 'error' : 'info'}`} role="status">
          {isCancelled ? (
            <>
              <AlertTriangle size={18} />
              <div>
                <strong>Order Cancelled</strong>
                <p>
                  {history.find(h => h.to_status === 'cancelled')?.note ||
                    'This order was cancelled. Any eligible refund is processed automatically.'}
                </p>
              </div>
            </>
          ) : isFailed ? (
            <>
              <AlertTriangle size={18} />
              <div>
                <strong>Delivery Attempt Failed</strong>
                <p>
                  {history.find(h => h.to_status === 'delivery_failed')?.note ||
                    'Our delivery partner could not complete delivery. Support will reach out shortly.'}
                </p>
              </div>
            </>
          ) : null}
          {isRefunded && (
            <div className="refund-pill">
              <RotateCcw size={14} />{' '}
              {paymentStatus === 'partially_refunded' ? 'Partially Refunded' : 'Refunded'}
            </div>
          )}
        </div>
      )}

      <ol className="tm-timeline" aria-label="Order tracking timeline">
        {TIMELINE_STAGES.map((stage, index) => {
          const Icon = stage.Icon
          const completed = index <= activeStageIndex || (activeStageIndex < 0 && timestampByStage.has(stage.key))
          const current = index === activeStageIndex
          if (activeStageIndex < 0 && !completed) return null
          const stamp = timestampByStage.get(stage.key)

          return (
            <li
              key={stage.key}
              aria-current={current ? 'step' : undefined}
              className={`tm-timeline-step ${completed ? 'done' : ''} ${current ? 'current' : ''}`}
            >
              <span className="tm-timeline-icon" aria-hidden="true">
                <Icon size={16} />
              </span>
              <div className="tm-timeline-body">
                <div className="tm-timeline-head">
                  <strong>{stage.label}</strong>
                  {stamp?.time ? (
                    <time dateTime={stamp.time}>{formatTimestamp(stamp.time)}</time>
                  ) : !completed ? (
                    <span className="tm-pending-tag">
                      <Clock3 size={12} /> Pending
                    </span>
                  ) : null}
                </div>
                <p>{stamp?.note || stage.description}</p>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
