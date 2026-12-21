import Link from 'next/link'
import { notFound } from 'next/navigation'

const policies = [
  {
    slug: 'privacy',
    title: 'Privacy Policy',
    intro:
      'RojFresh uses your account details, delivery address and order information to process orders and provide support.',
    detail:
      'If you share a map pin, it helps confirm the delivery location. Delivery records may include a handover photo. You can manage communication preferences and request account deletion under Privacy & Data.',
    review: 'Retention periods, service providers, rights requests and privacy contact details.',
  },
  {
    slug: 'terms',
    title: 'Terms and Conditions',
    intro:
      'RojFresh offers fresh fish in supported delivery areas. Review the selected weight, preparation, price and delivery date before ordering.',
    detail:
      'Availability depends on current stock and delivery capacity. Check the total at checkout for discounts and delivery charges. Keep your delivery code private until handover.',
    review:
      'Legal entity, business address, applicable registration and tax details, grievance process and dispute terms.',
  },
  {
    slug: 'cancellation',
    title: 'Cancellation Policy',
    intro: 'Open My Orders and select the order to check whether cancellation is available.',
    detail:
      'Eligibility depends on the order stage and cutoff. Select a reason and check for confirmation. If cancellation is unavailable, use Help & Support and include your order reference.',
    review: 'Cutoffs, exceptions for prepared fish and any applicable charges.',
  },
  {
    slug: 'refund',
    title: 'Refund Policy',
    intro:
      'If there is an issue with an order, use Help & Support and include your order reference and a description of the problem.',
    detail:
      'A cancelled order that has not been paid does not require a refund. For a paid order, cancellation and refund completion are separate steps. Check the refund status before assuming a credit has been issued.',
    review: 'Eligibility, evidence requirements, refund method, processing time and escalation contact.',
  },
  {
    slug: 'delivery',
    title: 'Delivery Policy',
    intro: 'Confirm your PIN code, locality and address to see available morning delivery dates.',
    detail:
      'Next-morning availability depends on the cutoff, stock and remaining capacity. Check the date, delivery window, minimum and fee shown during checkout. Show the delivery code only when you receive your order.',
    review: 'Missed deliveries, delays, coverage exceptions and support contact details.',
  },
]
export const metadata = { robots: { index: false } }
export function generateStaticParams() {
  return policies.map(({ slug }) => ({ policy: slug }))
}
export default async function PolicyPage({ params }: { params: Promise<{ policy: string }> }) {
  const { policy } = await params
  const page = policies.find((p) => p.slug === policy)
  if (!page) notFound()
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 leading-7 text-slate-800">
      <Link className="font-bold text-sky-800" href="/">
        ← RojFresh
      </Link>
      <h1 className="my-6 text-3xl font-bold">{page.title}</h1>
      <p className="border-l-4 border-sky-600 bg-sky-50 p-4">
        Draft for owner and legal review. These terms are awaiting approval.
      </p>
      <p className="my-5">{page.intro}</p>
      <p>{page.detail}</p>
      <h2 className="mt-8 text-xl font-semibold">Awaiting owner confirmation</h2>
      <p>{page.review}</p>
      <nav aria-label="Policies" className="mt-8 flex flex-wrap gap-4 border-t pt-6">
        {policies.map((p) => (
          <Link
            className="text-sky-800 underline"
            key={p.slug}
            href={'/policies/' + p.slug}
            aria-current={p === page ? 'page' : undefined}
          >
            {p.title}
          </Link>
        ))}
      </nav>
    </main>
  )
}
