'use client'

import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, Pause, Play, Scissors, Truck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAnimationVisibility } from './useAnimationVisibility'
import styles from './HeroBanner.module.css'

const slides = [
  ['catch', 'Fresh fish,', 'cut your way.'],
  ['hilsa', "Bengal’s favourite,", 'fresh Hilsa.'],
  ['prawns', 'Fresh prawns,', 'full of flavour.'],
  ['cuts', 'Your favourite fish,', 'your perfect cut.'],
  ['premium', 'Premium catch,', 'exceptional taste.'],
  ['market', 'Bengal’s markets,', 'fresh to your door.'],
] as const

const wrap = (n: number) => (n + slides.length) % slides.length

export function HeroBanner({ tomorrow }: { tomorrow: boolean }) {
  const { ref, isPaused } = useAnimationVisibility<HTMLElement>()
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [previous, setPrevious] = useState<number>()
  const [requested, setRequested] = useState<number>()
  const images = useRef(new Map<number, HTMLImageElement>())
  const [failed, setFailed] = useState<number[]>([])
  const touch = useRef<{ x: number; y: number } | null>(null)
  const running = playing && !isPaused
  const next = requested ?? wrap(current + 1)
  const headline = current === 5 && tomorrow
    ? ['Order today.', 'Fresh tomorrow.']
    : slides[current].slice(1)

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setPlaying(!motion.matches)
    sync()
    motion.addEventListener('change', sync)
    return () => motion.removeEventListener('change', sync)
  }, [])

  // Keep the outgoing photograph fully opaque until its replacement has decoded.
  function show(index: number) {
    const image = images.current.get(index)
    if (index !== current && (!image?.complete || !image.naturalWidth)) {
      setRequested(index)
      return
    }
    setRequested(undefined)
    if (index === current) return
    setPrevious(current)
    setCurrent(index)

  }

  function select(index: number) {
    setPlaying(false)
    show(wrap(index))
  }

  const layers = new Set([previous, current, running || requested !== undefined ? next : undefined])
  return (
    <section
      className={styles.hero}
      aria-label="Fresh fish selection"
      aria-roledescription="carousel"
      ref={ref}
      data-running={running}
      data-slide={current}
      onFocusCapture={event => {
        if (!(event.target as HTMLElement).closest('[data-playback]')) setPlaying(false)
      }}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        const index = wrap(current + (event.key === 'ArrowRight' ? 1 : -1))
        select(index)
        ref.current?.querySelectorAll<HTMLButtonElement>('[data-dot]')[index]?.focus({ preventScroll: true })
      }}
      onTouchStart={({ touches }) => {
        touch.current = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null
      }}
      onTouchEnd={({ changedTouches }) => {
        const start = touch.current
        touch.current = null
        if (!start) return
        const dx = changedTouches[0].clientX - start.x
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(changedTouches[0].clientY - start.y) * 1.5)
          select(current + (dx < 0 ? 1 : -1))
      }}
    >
      <div className={styles.stage}>
      {Array.from(layers).map(index => {
        if (index === undefined) return null
        const name = slides[index][0]
        const fallback = failed.includes(index)
        const src = fallback ? '/fish/editorial-hero.webp'
          : name === 'market' ? '/fish/market.webp' : '/fish/banner-' + name + '.webp'
        return (
          <div key={index} className={styles.layer}
            data-state={index === current ? 'current' : index === previous ? 'previous' : 'next'}
            data-market={name === 'market'} data-reverse={index % 2 === 1}>
            <Image ref={node => {
                if (node) images.current.set(index, node)
                else images.current.delete(index)
              }} src={src} alt="" fill sizes="(max-width: 1440px) 100vw, 1400px"
              {...(index === 0 && current === 0 && previous === undefined ? { preload: true } : { loading: 'eager' as const })}
              onLoad={() => {
                if (index === requested) show(index)
              }}
              onError={() => {
                if (!fallback) setFailed(list => [...list,index])
                else setPlaying(false)
              }}
            />
          </div>
        )
      })}
      <div className={styles.copy} aria-live={playing ? 'off' : 'polite'}>
        <span className={styles.eyebrow}>FRESH FROM THE MARKET</span>
        <h1 key={current}><span>{headline[0]}</span><span>{headline[1]}</span></h1>
        <svg className={styles.underline} viewBox="0 0 150 10" aria-hidden="true"><path d="M2 8 Q68 0 148 4" pathLength="1" /></svg>
        <div className={styles.features}>
          <span><Scissors aria-hidden="true"/>Your Preferred Cut</span>
          <span><Truck aria-hidden="true"/>Morning Delivery</span>
        </div>
        <Link href="/shop">Shop Fresh Fish <ArrowRight size={18} aria-hidden="true" /></Link>
      </div>
      </div>
      <div className={styles.navigation}>
      <div className={styles.dots}>
        {slides.map(([name, first, second], index) => (
          <button type="button" key={name} data-dot="" aria-current={index === current ? 'true' : undefined}
            aria-label={'Slide ' + (index+1) + ': ' + (index === 5 && tomorrow ? 'Order today. Fresh tomorrow.' : first + ' ' + second)}
            onClick={() => select(index)}>
            <span>{index === current && <i onAnimationEnd={() => { if (running) show(wrap(current + 1)) }} />}</span>
          </button>
        ))}
      </div>
      <button className={styles.toggle} data-playback type="button" aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}
        onClick={() => { setRequested(undefined); setPlaying(value => !value) }}>
        {playing ? <Pause size={17} /> : <Play size={17} />}
      </button>
      </div>
      <div className={styles.mobileFeatures}>
        <span><Scissors aria-hidden="true"/>Your Preferred Cut</span>
        <span><Truck aria-hidden="true"/>Morning Delivery</span>
      </div>
    </section>
  )
}
