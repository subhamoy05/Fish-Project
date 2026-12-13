import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'

// Local shadcn-style dialog built on Radix primitives.
export function Overlay({ title, children, onClose, side = false, sheet = false, open = true, variant }: { title: string; children: ReactNode; onClose: () => void; side?: boolean; sheet?: boolean; open?: boolean; variant?: 'location' }) {
  const [trigger] = useState<HTMLElement | null>(() => typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null)
  return <Dialog.Root open={open} onOpenChange={next => { if (!next) onClose() }}>
    <Dialog.Portal>
      <Dialog.Overlay className="scrim" />
      <Dialog.Content className={variant === 'location' ? 'modal location-modal' : side ? 'drawer' : sheet ? 'sheet' : 'modal'} aria-describedby={undefined} onCloseAutoFocus={event => { if (!side && trigger?.isConnected) { event.preventDefault(); trigger.focus() } }}>
        <div className="panel-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="icon" aria-label="Close"><X size={21}/></Dialog.Close></div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
