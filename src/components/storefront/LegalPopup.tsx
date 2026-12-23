'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import * as Dialog from '@radix-ui/react-dialog'
import { Banknote, MapPin, Package, ShoppingBag, XCircle, Headset, X } from 'lucide-react'
import Link from 'next/link'
import { StoreImage } from '@/components/shared/StoreImage'
import { LegalPolicy, type LegalDeliveryArea, type LegalSchedule } from './LegalPolicy'
import { policyLinks, type PolicySlug } from '@/lib/legal-policies'
import { useEffect, useRef, useState, type RefObject } from 'react'

export default function LegalPopup({ slug, combined = false, close, trigger, contact, viewAreas, areas, schedule, scrollPosition }: {
  slug: PolicySlug
  combined?: boolean
  close: () => void
  trigger: RefObject<HTMLElement | null>
  contact: () => void
  viewAreas?: () => void
  areas?: LegalDeliveryArea[]
  schedule?: LegalSchedule
  scrollPosition: RefObject<number>
}) {
  const openingContact = useRef(false)
  const [tab, setTab] = useState<'cancellation' | 'refund'>('cancellation')
  const [closing, setClosing] = useState(false)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const closeRef = useRef(close)
  useEffect(() => { closeRef.current = close }, [close])
  useEffect(() => {
    if (!closing) return
    const timer = setTimeout(() => closeRef.current(), 200)
    return () => clearTimeout(timer)
  }, [closing])
  const title = combined ? 'Refund and Cancellation Policy' : policyLinks.find(p => p.slug === slug)?.title
  function selectTab(index: number, focus = false) {
    setTab(index === 0 ? 'cancellation' : 'refund')
    if (focus) tabs.current[index]?.focus()
  }
  function transition(action: () => void) {
    openingContact.current = true
    action()
  }
  return <Dialog.Root open={!closing} onOpenChange={open => { if (!open) setClosing(true) }}>
    <Dialog.Portal>
      <Dialog.Overlay className="legal-scrim" />
      <Dialog.Content className="legal-dialog" aria-describedby={undefined}
        onCloseAutoFocus={event => {
          event.preventDefault()
          if (!openingContact.current) {
            trigger.current?.focus({ preventScroll: true })
            window.scrollTo({ top: scrollPosition.current, behavior: 'instant' })
          }
        }}>
        <div className="legal-bar">
          <StoreImage src="/rojfresh.svg" width={116} height={36} alt="RojFresh" />
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          <Dialog.Close className="legal-close" aria-label="Close policy"><X size={22} /></Dialog.Close>
        </div>
        <div className="legal-scroll">
          {combined && <p className="legal-group-title">{<LocalizedText>{"Refund and Cancellation Policy"}</LocalizedText>}</p>}
          {combined && <div className="legal-tabs" role="tablist" aria-label="Refund and cancellation policies">
            {(['cancellation', 'refund'] as const).map((name, index) => {
              const Icon = index === 0 ? XCircle : Banknote
              return <button key={name} ref={node => { tabs.current[index] = node }} type="button" role="tab"
                id={`legal-tab-${name}`} aria-controls="legal-tab-panel" aria-selected={tab === name}
                tabIndex={tab === name ? 0 : -1} onClick={() => selectTab(index)}
                onKeyDown={event => {
                  const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 :
                    ['ArrowLeft', 'ArrowRight'].includes(event.key) ? 1 - index : -1
                  if (next < 0) return
                  event.preventDefault()
                  selectTab(next, true)
                }}><Icon size={18} aria-hidden="true" />{index === 0 ? 'Cancellation Policy' : 'Refund Policy'}</button>
            })}
          </div>}
          <div key={combined ? tab : slug} className="legal-content-enter"
            {...(combined ? { role: 'tabpanel', id: 'legal-tab-panel', 'aria-labelledby': `legal-tab-${tab}`, tabIndex: 0 } : {})}>
            <LegalPolicy slug={combined ? tab : slug} areas={areas} schedule={schedule} />
          </div>
          <div className="legal-actions">
            {combined && <Link className="legal-secondary" href="/orders" onClick={() => transition(close)}>
              <ShoppingBag size={18} aria-hidden="true" /> {<LocalizedText>{"My Orders"}</LocalizedText>}</Link>}
            {slug === 'delivery' && viewAreas && <button className="legal-secondary" type="button" onClick={() => transition(viewAreas)}>
              <MapPin size={18} aria-hidden="true" /> View Delivery Areas</button>}
            <button className="legal-contact" type="button" onClick={() => transition(contact)}>
              <Headset size={18} aria-hidden="true" /> Contact Customer Care</button>
          </div>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
