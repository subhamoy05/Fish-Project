'use client'

import { useEffect, useRef } from 'react'
import { MapPin, MapPinOff } from 'lucide-react'
import { Text } from '@/lib/i18n'

export type DeliveryAlertVariant = 'unavailable' | 'verification_failed'

export type DeliveryAlertPopupProps = {
  open: boolean
  variant: DeliveryAlertVariant
  description?: string
  onPrimary: () => void
  onSecondary: () => void
}

export default function DeliveryAlertPopup({
  open,
  variant,
  description,
  onPrimary,
  onSecondary,
}: DeliveryAlertPopupProps) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  if (!open) return null

  const isUnavailable = variant === 'unavailable'
  const title = isUnavailable ? "We're not there yet!" : "Let's verify your location"
  const body =
    description ||
    (isUnavailable
      ? 'Sorry, RojFresh is currently not delivering to this location. Please select a different delivery address.'
      : "We couldn't verify delivery availability right now. Please try again or adjust your location on the map.")
  const primaryLabel = isUnavailable ? 'Change Location' : 'Try Again'
  const secondaryLabel = isUnavailable ? 'Go Back' : 'Adjust Map Pin'

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delivery-alert-title"
      aria-describedby="delivery-alert-desc"
      className="delivery-alert-dialog"
      onCancel={e => {
        e.preventDefault()
        e.stopPropagation()
        onSecondary()
      }}
      onClick={e => {
        if (e.target === e.currentTarget) {
          e.stopPropagation()
          onSecondary()
        }
      }}
    >
      <div className="delivery-alert-card">
        <div
          className={`delivery-alert-icon ${isUnavailable ? 'is-amber' : 'is-blue'}`}
          aria-hidden
        >
          {isUnavailable ? <MapPinOff size={26} /> : <MapPin size={26} />}
        </div>
        <h3 id="delivery-alert-title" className="delivery-alert-title">
          <Text>{title}</Text>
        </h3>
        <p id="delivery-alert-desc" className="delivery-alert-desc">
          <Text>{body}</Text>
        </p>
        <div className="delivery-alert-actions">
          <button
            type="button"
            className="delivery-alert-btn-primary"
            onClick={e => {
              e.stopPropagation()
              onPrimary()
            }}
          >
            <Text>{primaryLabel}</Text>
          </button>
          <button
            type="button"
            className="delivery-alert-btn-secondary"
            onClick={e => {
              e.stopPropagation()
              onSecondary()
            }}
          >
            <Text>{secondaryLabel}</Text>
          </button>
        </div>
      </div>
    </dialog>
  )
}
