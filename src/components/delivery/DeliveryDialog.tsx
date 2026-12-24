'use client'
import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export default function DeliveryDialog({ title, closeLabel, onClose, children, variant }: {
  title: string; closeLabel: string; onClose: () => void; children: ReactNode; variant?: 'notifications' | 'details'
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => { dialog?.close() }
  }, [])
  return <dialog ref={ref} className={'delivery-dialog ' + (variant === 'notifications' ? 'dw-notification-dialog' : variant === 'details' ? 'dw-details-dialog' : '')} aria-label={title}
    onCancel={e => { e.preventDefault(); onClose() }}
    onClick={e => { if (e.target === e.currentTarget) onClose() }}>
    <div className="dw-dialog-head"><h2>{title}</h2>
      <button className="dw-icon" type="button" onClick={onClose} aria-label={closeLabel}><X size={20}/></button>
    </div>
    {children}
  </dialog>
}
