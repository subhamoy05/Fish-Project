'use client'

import { StoreImage } from '@/components/shared/StoreImage'
import { useAnimationVisibility, useSectionReveals } from './useAnimationVisibility'
import styles from './market-journey.module.css'

export function HowItWorksSection() {
  const { ref, isPaused } = useAnimationVisibility<HTMLElement>()
  useSectionReveals(ref)
  return (
    <section ref={ref} id="how" className={styles.intro} data-paused={isPaused}>
      <div className={styles.introInner}>
        <div className={styles.introCopy} data-reveal>
          <span className={styles.eyebrow}>How it works</span>
          <h2>How <em>RojFresh</em> Works</h2>
          <p>Choose your fish, preferred portion and cut. We source and prepare your order for the morning delivery window confirmed at checkout.</p>
        </div>
        <div className={styles.basket} data-reveal>
          <StoreImage src="/fish/market-basket.webp" alt="Fresh silver fish on ice in a woven bamboo basket" width={1200} height={800} sizes="(max-width: 760px) 100vw, 52vw" />
        </div>
      </div>
    </section>
  )
}
