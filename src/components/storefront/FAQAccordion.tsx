'use client'

import { useId, useState } from 'react'
import { CalendarDays, ChevronDown, CircleHelp, CreditCard, Headset, Package, Scale, Scissors, Truck } from 'lucide-react'
import { useAnimationVisibility, useSectionReveals } from './useAnimationVisibility'
import styles from './market-journey.module.css'
import { useLanguage } from '@/lib/i18n'

function questionIcon(question: string) {
  if (/fee|cost|charge|delivery\?/i.test(question)) return Truck
  if (/cut|clean/i.test(question)) return /weight|weigh/i.test(question) ? Scale : Scissors
  if (/weight|weigh/i.test(question)) return Scale
  if (/when|arrive|deliver/i.test(question)) return CalendarDays
  if (/pay/i.test(question)) return CreditCard
  return Package
}

export function FAQAccordion({ faqs, onSupport }: {
  faqs: { question: string; answer: string }[]
  onSupport: (trigger: HTMLButtonElement) => void
}) {
  const { t } = useLanguage()
  const [open, setOpen] = useState<number | null>(null)
  const id = useId()
  const { ref, isPaused } = useAnimationVisibility<HTMLElement>()
  useSectionReveals(ref)
  return (
    <section ref={ref} id="faq" className={styles.faq} data-paused={isPaused}>
      <div className={styles.faqInner}>
        <header className={styles.faqHead} data-reveal>
          <span className={styles.eyebrow}>{t('Customer Help')}</span>
          <h2>{t('Frequently Asked Questions')}</h2>
          <p>{t('Everything you need to know about ordering fresh fish.')}</p>
          <CircleHelp className={styles.helpArt} size={52} strokeWidth={1.25} aria-hidden="true" />
        </header>
        <div className={styles.questions} data-reveal>
          {faqs.map(({ question, answer }, index) => {
            const Icon = questionIcon(question)
            const expanded = open === index
            const panelId = id + '-answer-' + index
            const buttonId = id + '-question-' + index
            return <div key={question} className={styles.question} data-open={expanded}>
              <button id={buttonId} type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => setOpen(expanded ? null : index)}>
                <Icon size={21} aria-hidden="true" /><span>{t(question)}</span><ChevronDown className={styles.chevron} size={19} aria-hidden="true" />
              </button>
              <div id={panelId} role="region" aria-labelledby={buttonId} aria-hidden={!expanded} className={styles.answer}>
                <div><p>{t(answer)}</p></div>
              </div>
            </div>
          })}
        </div>
        <aside className={styles.support}>
          <Headset size={28} aria-hidden="true" />
          <div><h3>{t('Still have questions?')}</h3><p>We&apos;re here to help with your fresh fish orders.</p></div>
          <button type="button" aria-haspopup="dialog" onClick={event => onSupport(event.currentTarget)}>{t('Contact Support')}</button>
        </aside>
      </div>
    </section>
  )
}
