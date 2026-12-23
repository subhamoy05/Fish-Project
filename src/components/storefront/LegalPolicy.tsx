'use client'

import { Banknote, FileText, ShieldCheck, Truck, XCircle } from 'lucide-react'
import { policyLinks, policySections, policyUpdated, type PolicySlug } from '@/lib/legal-policies'
import './legal.css'

const icons = { terms: FileText, privacy: ShieldCheck, refund: Banknote, cancellation: XCircle, delivery: Truck }

export type LegalDeliveryArea = { name: string; deliveryFeePaise: number; freeDeliveryAbovePaise?: number | null }
export type LegalSchedule = { cutoff: string; deliveryStart: string; deliveryEnd: string }
export function LegalPolicy({ slug, areas, schedule }: { slug: PolicySlug; areas?: LegalDeliveryArea[]; schedule?: LegalSchedule }) {
  const Icon = icons[slug]
  const sections = policySections[slug]
  return <article className="legal-article">
    <div className="legal-intro">
      <span className="legal-icon"><Icon size={25} aria-hidden="true" /></span>
      <div>
        <p className="legal-eyebrow">RojFresh · Legal &amp; Policies</p>
        <h1>{policyLinks.find(p => p.slug === slug)?.title}</h1>
        <p className="legal-date">Last updated <time dateTime={policyUpdated}>23 December 2026</time></p>
      </div>
    </div>
    {sections.length >= 5 && <nav className="legal-toc" aria-label="Table of contents">
      <h2>On this page</h2>
      <ol>{sections.map(([heading], i) => <li key={heading}>
        <a href={`#policy-section-${i + 1}`} onClick={event => {
          event.preventDefault()
          const section = event.currentTarget.closest('article')?.querySelector<HTMLElement>(`#policy-section-${i + 1}`)
          if (section) {
            section.focus({ preventScroll: true })
            section.scrollIntoView({ block: 'nearest' })
          }
        }}>{i + 1}. {heading}</a>
      </li>)}</ol>
    </nav>}
    <div className="legal-sections">{sections.map(([heading, text], i) => <section key={heading} tabIndex={-1} id={`policy-section-${i + 1}`}>
      <h2>{i + 1}. {heading}</h2><p>{text}</p>
    </section>)}</div>
    {slug === 'delivery' && !!areas?.length && <section className="legal-sections">
      <h2 className="font-bold">Current delivery areas</h2>
      <ul>{areas.map((area, i) => <li key={i}>{area.name} · ₹{(area.deliveryFeePaise / 100).toFixed(2)} standard delivery
        {area.freeDeliveryAbovePaise != null && ` · Free from ₹${(area.freeDeliveryAbovePaise / 100).toFixed(2)}`}</li>)}</ul>
    </section>}
    {slug === 'delivery' && schedule && <section className="legal-sections">
      <h2 className="font-bold">Standard schedule</h2>
      <p>Order cutoff · {schedule.cutoff} IST. Morning window · {schedule.deliveryStart}–{schedule.deliveryEnd} IST.
        Available dates and any area-specific windows are confirmed at checkout.</p>
    </section>}
  </article>
}

