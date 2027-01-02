'use client'

import { useEffect, useRef, useState } from 'react'
import styles from './RojFreshSplash.module.css'

const GREETINGS = [
  'Hello!',
  'নমস্কার!',
  'नमस्ते!',
  'Bonjour!',
  'Hola!',
  'こんにちは!',
  'مرحبا!',
  'Hallo!',
] as const

const GREETING_DURATION_MS = 420
const EXIT_DURATION_MS = 550
const MAX_WAIT_FALLBACK_MS = 8000
const SESSION_KEY = 'rojfresh-splash-seen'

// Survives React StrictMode double-mount on the same page load,
// resets automatically on a brand-new browser tab/window.
let splashAllowedThisLoad: boolean | null = null

type Phase = 'idle' | 'greetings' | 'exiting' | 'done'

interface Bubble {
  x: number
  y: number
  r: number
  speed: number
  wobbleAmp: number
  wobbleSpeed: number
  phase: number
  alpha: number
}

interface Droplet {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  life: number
  maxLife: number
}

export function RojFreshSplash() {
  const [phase, setPhase] = useState<Phase>('idle')
  const [greetingIndex, setGreetingIndex] = useState(0)
  const [isPageReady, setIsPageReady] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)

  const overlayRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  // Decide whether to show splash:
  // - First open in this browser session: show
  // - Browser closed & reopened (new session): show
  // - Refresh (F5 / Ctrl+R), other pages, back/forward: do NOT show
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')

    let shouldShow = false
    if (splashAllowedThisLoad !== null) {
      shouldShow = splashAllowedThisLoad && !mq.matches
    } else {
      try {
        const seen = sessionStorage.getItem(SESSION_KEY)
        const navEntry = performance.getEntriesByType('navigation')[0] as
          | PerformanceNavigationTiming
          | undefined
        const isReloadOrHistory =
          navEntry?.type === 'reload' || navEntry?.type === 'back_forward'

        if (!seen && !isReloadOrHistory && !mq.matches) {
          shouldShow = true
          sessionStorage.setItem(SESSION_KEY, '1')
        }
      } catch {
        shouldShow = false
      }
      splashAllowedThisLoad = shouldShow
    }

    const frame = window.requestAnimationFrame(() => {
      setReducedMotion(mq.matches)
      setPhase(shouldShow && !mq.matches ? 'greetings' : 'done')
    })

    const onChange = (e: MediaQueryListEvent) => {
      setReducedMotion(e.matches)
      if (e.matches) setPhase('done')
    }
    mq.addEventListener('change', onChange)
    return () => {
      window.cancelAnimationFrame(frame)
      mq.removeEventListener('change', onChange)
    }
  }, [])

  // Track actual website readiness (not fake progress)
  useEffect(() => {
    if (document.readyState === 'complete') {
      const frame = window.requestAnimationFrame(() => setIsPageReady(true))
      return () => window.cancelAnimationFrame(frame)
    }
    const onLoad = () => setIsPageReady(true)
    window.addEventListener('load', onLoad, { once: true })
    const safety = window.setTimeout(() => setIsPageReady(true), MAX_WAIT_FALLBACK_MS)
    return () => {
      window.removeEventListener('load', onLoad)
      window.clearTimeout(safety)
    }
  }, [])

  // 1. Multilingual greeting sequence (fast, transitions straight to exit when ready)
  useEffect(() => {
    if (phase !== 'greetings' || reducedMotion) return

    const timer = window.setTimeout(() => {
      if (greetingIndex < GREETINGS.length - 1) {
        setGreetingIndex((prev) => prev + 1)
      } else if (isPageReady) {
        setPhase('exiting')
      }
    }, GREETING_DURATION_MS)

    return () => window.clearTimeout(timer)
  }, [phase, greetingIndex, isPageReady, reducedMotion])

  // Exit immediately if greetings already finished and page becomes ready
  useEffect(() => {
    if (phase === 'greetings' && greetingIndex === GREETINGS.length - 1 && isPageReady) {
      const done = window.setTimeout(() => setPhase('exiting'), GREETING_DURATION_MS)
      return () => window.clearTimeout(done)
    }
  }, [phase, greetingIndex, isPageReady])

  // 3. Unmount cleanly after cinematic exit transition completes
  useEffect(() => {
    if (phase !== 'exiting') return
    const done = window.setTimeout(() => setPhase('done'), EXIT_DURATION_MS)
    return () => window.clearTimeout(done)
  }, [phase])

  // Subtle GPU-composited parallax response on desktop
  useEffect(() => {
    if (phase === 'done' || reducedMotion) return
    const el = overlayRef.current
    if (!el) return

    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * -14
      const ny = (e.clientY / window.innerHeight - 0.5) * -10
      el.style.setProperty('--px', `${nx.toFixed(1)}px`)
      el.style.setProperty('--py', `${ny.toFixed(1)}px`)
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    return () => window.removeEventListener('pointermove', onPointerMove)
  }, [phase, reducedMotion])

  // Canvas 2D: realistic rising underwater bubbles + fish splash droplets
  useEffect(() => {
    if (phase === 'done' || reducedMotion) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = 0
    let height = 0
    let rafId = 0

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    window.addEventListener('resize', resize, { passive: true })

    const bubbles: Bubble[] = Array.from({ length: 28 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.5 + Math.random() * 5.2,
      speed: 18 + Math.random() * 44,
      wobbleAmp: 8 + Math.random() * 18,
      wobbleSpeed: 0.7 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.16 + Math.random() * 0.44,
    }))

    const droplets: Droplet[] = []
    let splashCooldown = 0
    let lastTime = performance.now()

    const spawnSplashBurst = () => {
      const originX = width * 0.39
      const originY = height * 0.74
      for (let i = 0; i < 10; i++) {
        const angle = -Math.PI * (0.2 + Math.random() * 0.65)
        const speed = 75 + Math.random() * 145
        droplets.push({
          x: originX + (Math.random() - 0.5) * 42,
          y: originY + (Math.random() - 0.5) * 14,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          r: 1.2 + Math.random() * 2.8,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.55,
        })
      }
    }

    const render = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05)
      lastTime = now
      ctx.clearRect(0, 0, width, height)

      // Rising bubbles
      for (const b of bubbles) {
        b.y -= b.speed * dt
        b.phase += b.wobbleSpeed * dt
        const drawX = b.x + Math.sin(b.phase) * b.wobbleAmp

        if (b.y < -b.r * 2) {
          b.y = height + b.r * 2 + Math.random() * 40
          b.x = Math.random() * width
        }

        ctx.beginPath()
        ctx.arc(drawX, b.y, b.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(180, 248, 255, ${b.alpha * 0.28})`
        ctx.fill()
        ctx.strokeStyle = `rgba(210, 252, 255, ${b.alpha})`
        ctx.lineWidth = 0.8
        ctx.stroke()

        // Specular highlight
        ctx.beginPath()
        ctx.arc(drawX - b.r * 0.32, b.y - b.r * 0.32, b.r * 0.26, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(b.alpha + 0.25, 0.9)})`
        ctx.fill()
      }

      // Splash droplets around jumping fish
      splashCooldown -= dt
      if (splashCooldown <= 0 && droplets.length < 40) {
        spawnSplashBurst()
        splashCooldown = 0.9 + Math.random() * 0.8
      }

      for (let i = droplets.length - 1; i >= 0; i--) {
        const d = droplets[i]
        d.life += dt
        d.x += d.vx * dt
        d.y += d.vy * dt
        d.vy += 260 * dt // gravity

        if (d.life >= d.maxLife) {
          droplets.splice(i, 1)
          continue
        }

        const t = 1 - d.life / d.maxLife
        ctx.beginPath()
        ctx.arc(d.x, d.y, d.r * (0.6 + t * 0.4), 0, Math.PI * 2)
        ctx.fillStyle = `rgba(224, 252, 255, ${t * 0.78})`
        ctx.fill()
      }

      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
    }
  }, [phase, reducedMotion])

  if (phase === 'idle' || phase === 'done' || reducedMotion) return null

  const isExiting = phase === 'exiting'

  return (
    <div
      ref={overlayRef}
      className={`${styles.overlay} ${isExiting ? styles.overlayExiting : ''}`}
      role="status"
      aria-live="polite"
      aria-label="RojFresh"
    >
      {/* Deep teal underwater background (no photo) */}
      <div className={styles.underwaterBg} aria-hidden="true" />

      {/* Animated underwater sunlight rays */}
      <div className={styles.raysLayer} aria-hidden="true">
        <div className={`${styles.ray} ${styles.rayOne}`} />
        <div className={`${styles.ray} ${styles.rayTwo}`} />
        <div className={`${styles.ray} ${styles.rayThree}`} />
      </div>

      {/* Subtle moving underwater caustic light reflections */}
      <div className={styles.caustics} aria-hidden="true" />

      {/* Rising bubbles & subtle water droplets */}
      <canvas ref={canvasRef} className={styles.particleCanvas} aria-hidden="true" />

      {/* Animated lower water waves */}
      <div className={styles.waveLayer} aria-hidden="true">
        <svg
          className={`${styles.waveSvg} ${styles.waveBack}`}
          viewBox="0 0 1440 160"
          preserveAspectRatio="none"
        >
          <path
            fill="rgba(22, 163, 184, 0.2)"
            d="M0,76 C240,124 480,28 720,76 C960,124 1200,28 1440,76 L1440,160 L0,160 Z"
          />
        </svg>
        <svg
          className={`${styles.waveSvg} ${styles.waveFront}`}
          viewBox="0 0 1440 160"
          preserveAspectRatio="none"
        >
          <path
            fill="rgba(43, 227, 198, 0.14)"
            d="M0,98 C300,52 540,136 720,98 C900,58 1140,138 1440,98 L1440,160 L0,160 Z"
          />
        </svg>
      </div>

      {/* 1. Multilingual Hello Intro */}
      {phase === 'greetings' && (
        <div className={styles.greetingStage}>
          <span key={greetingIndex} className={styles.greetingText}>
            {GREETINGS[greetingIndex]}
          </span>
        </div>
      )}

      {/* 5. Bottom three glowing loading dots + subtle wave indicator */}
      <div className={styles.loaderFooter} aria-hidden="true">
        <div className={styles.dots}>
          <span className={styles.dot} />
          <span className={styles.dot} />
          <span className={styles.dot} />
        </div>
        <div className={styles.waveIndicator}>
          <span className={styles.waveIndicatorFill} />
        </div>
      </div>

      {/* 6. Cinematic homepage exit: sweeping wave + expanding water ripple */}
      <div
        className={`${styles.exitWaveSweep} ${isExiting ? styles.exitWaveSweepActive : ''}`}
        aria-hidden="true"
      />
      <div
        className={`${styles.exitRipple} ${isExiting ? styles.exitRippleActive : ''}`}
        aria-hidden="true"
      />
    </div>
  )
}
