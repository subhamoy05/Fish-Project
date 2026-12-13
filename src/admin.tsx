import { AdminAccess } from './admin-access'

type AdminProps = {
  products: unknown[]; orders: unknown[]; settings: unknown; setting: (...args: any[]) => void
  availability: Record<string, boolean>; toggle: (id: string) => void
  reprice: (id: string, price: number) => void; updateOrder: (ref: string, status: string) => void
  time: Date; notify: (message: string) => void; deliveryConfig: unknown; setDeliveryConfig: (...args: any[]) => void
}

export function Admin(_props: AdminProps) {
  return <AdminAccess />
}
