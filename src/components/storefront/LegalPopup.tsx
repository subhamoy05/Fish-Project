'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { Headset, X } from 'lucide-react'
import { StoreImage } from '@/components/shared/StoreImage'
import { LegalPolicy, type LegalDeliveryArea, type LegalSchedule } from './LegalPolicy'
import { policyLinks, type PolicySlug } from '@/lib/legal-policies'
import { useRef, type RefObject } from 'react'

export default function LegalPopup({ slug, close, trigger, contact, areas, schedule }: {
  slug: PolicySlug
  close: () => void
  trigger: RefObject<HTMLElement | null>
  contact: () => void
  areas?: LegalDeliveryArea[]
  schedule?: LegalSchedule
}) {
  const openingContact = useRef(false)
  return <Dialog.Root open onOpenChange={open => { if (!open) close() }}>
    <Dialog.Portal>
      <Dialog.Overlay className="legal-scrim" />
      <Dialog.Content className="legal-dialog" aria-describedby={undefined}
        onCloseAutoFocus={event => {
          event.preventDefault()
          if (!openingContact.current) trigger.current?.focus({ preventScroll: true })
        }}>
        <div className="legal-bar">
          <StoreImage src="/rojfresh.svg" width={116} height={36} alt="RojFresh" />
          <Dialog.Title className="sr-only">{policyLinks.find(p => p.slug === slug)?.title}</Dialog.Title>
          <Dialog.Close className="legal-close" aria-label="Close policy"><X size={22} /></Dialog.Close>
        </div>
        <div className="legal-scroll">
          <LegalPolicy slug={slug} areas={areas} schedule={schedule} />
          <button className="legal-contact" type="button" onClick={() => { openingContact.current = true; contact() }}><Headset size={18} /> Contact Customer Care</button>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
