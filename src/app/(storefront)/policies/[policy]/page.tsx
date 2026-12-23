import Link from 'next/link'
import { notFound } from 'next/navigation'
import { LegalPolicy } from '@/components/storefront/LegalPolicy'
import { policyLinks, type PolicySlug } from '@/lib/legal-policies'
import { createSupabaseAdmin } from '@/lib/supabase-server'
import { loadDeliveryDataset } from '@/lib/storefront-data'

export const dynamic = 'force-dynamic'

export function generateStaticParams() {
  return policyLinks.map(({ slug }) => ({ policy: slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ policy: string }> }) {
  const { policy } = await params
  return { title: policyLinks.find(p => p.slug === policy)?.title ?? 'Policy' }
}

export default async function PolicyPage({ params }: { params: Promise<{ policy: string }> }) {
  const { policy } = await params
  if (!policyLinks.some(p => p.slug === policy)) notFound()
  let areas
  let schedule
  const admin = policy === 'delivery' ? createSupabaseAdmin() : null
  if (admin) {
    try {
      const delivery = await loadDeliveryDataset(admin)
      areas = delivery.zones
      schedule = delivery.operating
    } catch { /* Checkout remains authoritative when unavailable. */ }
  }
  return <main className="legal-page">
    <Link href="/">← RojFresh home</Link>
    <LegalPolicy slug={policy as PolicySlug} areas={areas} schedule={schedule} />
    <nav aria-label="Other policies">{policyLinks.map(p => <Link key={p.slug} href={'/policies/' + p.slug}>{p.title}</Link>)}</nav>
    <a href="mailto:hello@rojfresh.in">Contact Customer Care</a>
  </main>
}
