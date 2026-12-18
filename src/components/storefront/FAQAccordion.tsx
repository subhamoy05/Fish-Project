'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

const FAQS = [
  {
    q: 'How do I order fresh fish?',
    a: 'Browse our catalogue, select your preferred fish, weight, and cut, add it to your cart, and complete checkout with your delivery address.',
  },
  {
    q: 'When will my order be delivered?',
    a: 'Orders placed before the daily cutoff are delivered during the next available morning delivery schedule.',
  },
  {
    q: 'Which areas do you deliver to?',
    a: 'We currently deliver to Sodepur, Agarpara, Kamarhati, and Belgharia.',
  },
  {
    q: 'Can I choose the weight and cut?',
    a: 'Yes. Each fish lists its supported weights and cutting/cleaning options.',
  },
  {
    q: 'What payment methods are available?',
    a: 'You can pay using supported online payment methods or Cash on Delivery where available.',
  },
  {
    q: 'How can I track my order?',
    a: 'Visit My Orders in your account to view live order status updates from confirmation to delivery.',
  },
]

export function FAQAccordion() {
  const [openIndex, setOpenIndex] = useState<number | null>(0)

  return (
    <section id="faq" className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 lg:px-10">
      <div className="mb-6">
        <h2 className="text-xl font-bold text-[#102A43] sm:text-2xl">
          Frequently Asked Questions
        </h2>
        <p className="mt-1 text-sm text-[#64748B]">
          Everything you need to know about ordering fresh fish with TazaMachh.
        </p>
      </div>

      <div className="divide-y divide-[#DCE7F0] rounded-xl border border-[#DCE7F0] bg-white">
        {FAQS.map((item, idx) => {
          const isOpen = openIndex === idx
          return (
            <div key={item.q}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIndex(isOpen ? null : idx)}
                className="flex min-h-[52px] w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-[#102A43] transition hover:bg-[#F5F8FC]"
              >
                <span>{item.q}</span>
                <ChevronDown
                  size={18}
                  className={`shrink-0 text-[#64748B] transition-transform duration-200 ${
                    isOpen ? 'rotate-180 text-[#0066CC]' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
              <div
                className={`grid transition-all duration-200 ease-out ${
                  isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <p className="px-5 pb-4 text-sm leading-relaxed text-[#64748B]">
                    {item.a}
                  </p>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
