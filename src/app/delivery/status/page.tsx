import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getRequestUser } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'
export default async function DeliveryStatus() {
  const { user, deliveryStatus, roles, error } = await getRequestUser()
  if (!user) redirect('/login?next=/delivery/dashboard')
  if (!error && roles.includes('delivery_staff')) redirect('/delivery/dashboard')
  const message = deliveryStatus === 'suspended' ? 'Your delivery account is suspended. Contact your administrator.'
    : deliveryStatus === 'pending' ? 'Open your invitation email to accept your delivery invitation. Ask your administrator to resend it if needed.'
    : 'Your delivery account is inactive or unavailable. Contact your administrator.'
  return <main className="mx-auto max-w-lg p-8"><h1 className="text-2xl font-bold">Delivery account status</h1>
    <p role="status" className="my-4">{message}</p><Link href="/workspaces">Choose workspace</Link></main>
}
