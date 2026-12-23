import Link from 'next/link'
import { notFound } from 'next/navigation'
import { LegalPolicy } from '@/components/storefront/LegalPolicy'
import { policyLinks, type PolicySlug } from '@/lib/legal-policies'
import { createSupabaseAdmin } from '@/lib/supabase-server'
import { loadDeliveryDataset } from '@/lib/storefront-data'
import { breadcrumbs, JsonLd, siteUrl } from '@/lib/seo'
import { LanguageProvider, LanguageSelector, Text } from '@/lib/i18n'

export const dynamic = 'force-dynamic'

export function generateStaticParams() {
  return policyLinks.map(({ slug }) => ({ policy: slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ policy: string }> }) {
  const { policy } = await params
  const title = policyLinks.find(p => p.slug === policy)?.title ?? 'Policy'
  const base = siteUrl()
  return { title, description: 'Read the RojFresh ' + title + ' for information about our services and customer policies.',
    alternates: { canonical: base ? new URL('/policies/' + encodeURIComponent(policy), base).href : undefined } }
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
  return <LanguageProvider><LanguageSelector /><main className="legal-page">
    <JsonLd data={breadcrumbs([{ name: 'Home', path: '/' }, { name: 'Policies', path: '/policies/' + policy }, { name: policyLinks.find(p => p.slug === policy)?.title ?? 'Policy', path: '/policies/' + policy }])} />
    <Link href="/">← RojFresh home</Link>
    <LegalPolicy slug={policy as PolicySlug} areas={areas} schedule={schedule} />
    <nav aria-label="Other policies">{policyLinks.map(p => <Link key={p.slug} href={'/policies/' + p.slug}><Text>{p.title}</Text></Link>)}</nav>
    <a href="mailto:hello@rojfresh.in">Contact Customer Care</a>
  </main></LanguageProvider>
}
