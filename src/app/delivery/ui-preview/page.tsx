import { notFound } from 'next/navigation'
import DeliveryWorkspace from '@/components/delivery/DeliveryWorkspace'

// Local browser tests intercept the API with fixtures. Never available in production.
export default function DeliveryUiPreview() {
  if (process.env.NODE_ENV !== 'development' || process.env.DELIVERY_UI_PREVIEW !== '1') notFound()
  return <DeliveryWorkspace/>
}
