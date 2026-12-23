'use client'
import { Text as LocalizedText, useLanguage } from '@/lib/i18n'

import { StoreImage } from '@/components/shared/StoreImage'
import { Leaf, Scissors, Truck } from 'lucide-react'
import { useAnimationVisibility, useSectionReveals } from './useAnimationVisibility'
import styles from './market-journey.module.css'

function JourneyIcon({ step }: { step: number }) {
  if (step === 0) return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g className={styles.fishSwim}>
        <path d="M7 23c7-10 20-12 29-2l7-5v13l-7-5C26 34 14 32 7 23Z" />
        <path d="M21 15l4-5 6 6M20 29l5 5 5-5" />
        <circle cx="15" cy="22" r="1.4" fill="currentColor" stroke="none" />
      </g>
    </svg>
  )
  if (step === 1) return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g className={styles.scissorArm}>
        <circle cx="11" cy="15" r="5" />
        <path d="m15 18 23 17" />
      </g>
      <g className={styles.scissorArmOther}>
        <circle cx="11" cy="33" r="5" />
        <path d="m15 30 23-17" />
      </g>
      <circle cx="24" cy="24" r="2" fill="currentColor" stroke="none" />
    </svg>
  )
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g className={styles.truckMove}>
        <path d="M5 29V13h23v16M28 19h8l7 8v3h-4M5 30h7m8 0h12M29 20v7h13" />
        <g className={styles.wheelBack}>
          <circle cx="16" cy="31" r="4.5" />
          <path d="M16 29v4" />
        </g>
        <g className={styles.wheelFront}>
          <circle cx="35.5" cy="31" r="4.5" />
          <path d="M35.5 29v4" />
        </g>
      </g>
    </svg>
  )
}

const journeySteps = [
  'Fresh Sourcing',
  'Clean & Prepare',
  'Morning Delivery',
]
const journeyPhotos = ['/fish/market.webp', '/fish/market-prepared.webp', '/fish/market-delivery.webp']
const descriptions = [
  'We source fish from the market for your order.',
  'Cleaned and cut to your preference.',
  'Delivered in your confirmed morning window.',
]

export function HowItWorksSection() {
  const { t } = useLanguage()
  const { ref, isPaused } = useAnimationVisibility<HTMLElement>()
  useSectionReveals(ref)
  return (
    <section ref={ref} id="how" className={styles.intro} data-paused={isPaused}>
      <div className={styles.introInner}>
        <div className={styles.introCopy} data-reveal>
          <span className={styles.eyebrow}>{t('The RojFresh Journey')}</span>
          <h2>From market to <em>kitchen.</em></h2>
          <p>RojFresh brings the Bengali fish market to your kitchen. Order the amount you need, pick your preparation, and see your expected delivery window.</p>
        </div>
      </div>
      <div id="about" className={styles.journeyProcess}>
        <ol className={styles.journeySteps} aria-label="Market to kitchen process">
          {journeySteps.map((step, index) => (
            <li key={step} className={styles.journeyStep}>
              {index < 2 && <div className={styles.journeyLink} aria-hidden="true">
                <svg viewBox="0 0 100 8" preserveAspectRatio="none">
                  <path className={styles.linkBase} d="M2 4 H98" />
                  <path className={styles.linkFill} d="M2 4 H98" pathLength="1" />
                  <path className={styles.linkDot} d="M2 4 H98" pathLength="1" />
                </svg>
              </div>}
              <div className={styles.journeyPhoto}>
                <StoreImage src={journeyPhotos[index]} alt="" width={400} height={400} sizes="(max-width: 767px) 28vw, 180px" loading="lazy" />
              </div>
              <div className={styles.journeyBadge}><JourneyIcon step={index} /></div>
              <span className={styles.journeyNumber}>Step 0{index + 1}</span>
              <h3>{t(step)}</h3>
              <p>{t(descriptions[index])}</p>
            </li>
          ))}
        </ol>
        <div className={styles.journeyProgress} aria-hidden="true"><span /></div>
        <p className={styles.journeyTagline}>Freshly sourced. Prepared for you.</p>
        <div className={styles.benefits}>
          <div><Leaf size={20} aria-hidden="true" /> Daily Market Sourcing</div>
          <div><Scissors size={20} aria-hidden="true" /> {<LocalizedText>{"Prepared to Order"}</LocalizedText>}</div>
          <div><Truck size={20} aria-hidden="true" /> Clear Delivery Windows</div>
        </div>
      </div>
    </section>
  )
}
