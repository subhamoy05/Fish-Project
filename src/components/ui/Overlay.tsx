import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useState, type ReactNode, type RefObject } from 'react'
import { StoreImage } from '@/components/shared/StoreImage'

type OverlayProps = {
  title: string
  children: ReactNode
  onClose: () => void
  side?: boolean
  sheet?: boolean
  open?: boolean
  returnFocus?: RefObject<HTMLElement | null>
  variant?: 'location' | 'navigation'
}

export function Overlay({ title, children, onClose, side = false, sheet = false, open = true, returnFocus, variant }: OverlayProps) {
  const [trigger] = useState(() => typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
    ? document.activeElement : null)
  const panel = variant === 'location' ? 'modal location-modal' : side ? 'drawer' : sheet ? 'sheet' : 'modal'
  return <Dialog.Root open={open} onOpenChange={next => { if (!next) onClose() }}>
    <Dialog.Portal>
      <Dialog.Overlay className="scrim" data-variant={variant} />
      <Dialog.Content data-variant={variant} className={panel} aria-describedby={undefined}
        onCloseAutoFocus={event => {
          const target = returnFocus?.current ?? (side ? null : trigger)
          if (target?.isConnected) {
            event.preventDefault()
            target.focus({ preventScroll: !!returnFocus })
          }
        }}>
        <div className="panel-head">
          <Dialog.Title>
            {variant === 'navigation' ? <StoreImage src="/rojfresh.svg" width={150} height={40} alt={title}/> : title}
          </Dialog.Title>
          <Dialog.Close className="icon" aria-label="Close"><X size={21}/></Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
