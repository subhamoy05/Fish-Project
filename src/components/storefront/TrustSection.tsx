'use client'

import { ShoppingBasket, Check, Leaf, Scissors, Truck } from 'lucide-react'
import { StoreImage } from '@/components/shared/StoreImage'
import { useAnimationVisibility, useSectionReveals } from './useAnimationVisibility'
import styles from './market-journey.module.css'

const steps = [
  { title: 'Fresh from the Market', description: 'We source fish from the market based on your order.', image: '/fish/market.webp', alt: 'Fish being selected on ice at a Bengali market', icon: ShoppingBasket },
  { title: 'Prepared Your Way', description: 'Your fish is cleaned and cut according to your selected preference.', image: '/fish/market-prepared.webp', alt: 'Fresh fish portions on a clean preparation board', icon: Scissors },
  { title: 'Fresh to Your Door', description: 'Receive your order during the morning delivery window confirmed at checkout.', image: '/fish/market-delivery.webp', alt: 'Delivery partner holding a RojFresh package at a doorstep', icon: Truck },
]
const benefits = [
  { title: 'Daily Market Sourcing', icon: Leaf },
  { title: 'Prepared to Order', icon: Scissors },
  { title: 'Clear Delivery Windows', icon: Truck },
]

export function TrustSection() {
  const { ref, isPaused } = useAnimationVisibility<HTMLElement>()
  useSectionReveals(ref)
  return (
    <section ref={ref} id="about" className={styles.story} data-paused={isPaused}>
      <div className={styles.storyInner}>
        <header className={styles.storyHead} data-reveal>
          <span className={styles.eyebrow}>Why RojFresh</span>
          <h2>Good fish starts at the <em>market<svg viewBox="0 0 130 13" preserveAspectRatio="none" aria-hidden="true"><path d="M3 9 Q56 1 126 6 M28 11 Q77 5 120 9" pathLength="1" /></svg></em>.</h2>
          <p>RojFresh brings the rhythm of the Bengali fish market to your kitchen. Order the amount you need, pick your preparation, and see exactly when your fish is due to arrive.</p>
        </header>
        <ol className={styles.steps}>
          {steps.map(({ title, description, image, alt, icon: Icon }, index) => (
            <li key={title} className={styles.step}>
              <div className={styles.stepPhoto} data-reveal>
                <StoreImage src={image} alt={alt} width={800} height={533} sizes="(max-width: 600px) 110px, (max-width: 900px) 33vw, 390px" />
                <span className={styles.number}>0{index + 1}</span>
              </div>
              <div className={styles.stepCopy}>
                <span className={styles.stepIcon}><Icon size={20} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
              {index < 2 && <svg className={styles.route} viewBox="0 0 100 16" preserveAspectRatio="none" aria-hidden="true"><path d="M1 8 H99" pathLength="1" /></svg>}
              {index === 2 && <span className={styles.complete} aria-hidden="true"><Check size={13} /></span>}
            </li>
          ))}
        </ol>
        <div className={styles.benefits}>
          {benefits.map(({ title, icon: Icon }) => <div key={title} data-reveal><Icon size={24} aria-hidden="true" /><span>{title}</span></div>)}
        </div>
      </div>
    </section>
  )
}
