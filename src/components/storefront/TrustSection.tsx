'use client'

import {
  BadgeIndianRupee,
  Fish,
  Headphones,
  ShieldCheck,
  Sparkles,
  Truck,
} from 'lucide-react'

const TRUST_ITEMS = [
  {
    icon: Fish,
    title: 'Freshly Sourced',
    description: 'Directly sourced from trusted local markets for every morning batch.',
  },
  {
    icon: Sparkles,
    title: 'Hygienic Handling',
    description: 'Cleaned, cut to your preference, and packed in food-grade packaging.',
  },
  {
    icon: Truck,
    title: 'Morning Delivery',
    description: 'Delivered straight to your doorstep during the next morning slot.',
  },
  {
    icon: BadgeIndianRupee,
    title: 'Transparent Pricing',
    description: 'Clear per-kg and pack pricing with no hidden charges.',
  },
  {
    icon: ShieldCheck,
    title: 'Secure Checkout',
    description: 'Safe online payments and cash-on-delivery support.',
  },
  {
    icon: Headphones,
    title: 'Customer Support',
    description: 'Dedicated help for order tracking and delivery assistance.',
  },
]

export function TrustSection() {
  return (
    <section id="trust" className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10">
      <div className="mb-6">
        <h2 className="text-xl font-bold text-[#102A43] sm:text-2xl">
          Why Choose TazaMachh
        </h2>
        <p className="mt-1 text-sm text-[#64748B]">
          Simple, transparent, and built around morning freshness.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {TRUST_ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <div
              key={item.title}
              className="flex items-start gap-3.5 rounded-xl border border-[#DCE7F0] bg-white p-4 transition hover:border-[#0066CC]/40"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF6FF] text-[#0066CC]">
                <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#102A43]">{item.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  {item.description}
                </p>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
