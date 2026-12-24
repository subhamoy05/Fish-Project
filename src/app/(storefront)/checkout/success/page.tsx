import Link from 'next/link'
import { redirect } from 'next/navigation'

export default async function CheckoutSuccess({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string | string[] }>
}) {
  const { ref } = await searchParams
  if (typeof ref === 'string' && /^[A-Za-z0-9-]{1,80}$/.test(ref)) {
    redirect('/order/' + encodeURIComponent(ref) + '?placed=1')
  }
  return <section className="wrap page">
    <h1>Order reference missing</h1>
    <p>Open My Orders to find your confirmation.</p>
    <Link className="btn primary" href="/orders">My Orders</Link>
  </section>
}
