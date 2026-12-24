import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, ArrowUpRight, Fish } from 'lucide-react'
import styles from './NotFoundPage.module.css'

function OceanArtwork() {
  return (
    <div className={styles.art} aria-hidden="true">
      <svg viewBox="0 0 440 400" fill="none" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="water" x2="1" y2="1">
            <stop stopColor="#126c72" />
            <stop offset="1" stopColor="#063542" />
          </linearGradient>
          <linearGradient id="fish" x2="1" y2="1">
            <stop stopColor="#dcf7dd" />
            <stop offset=".55" stopColor="#83d7c5" />
            <stop offset="1" stopColor="#35a9a5" />
          </linearGradient>
        </defs>
        <path fill="url(#water)" d="M0 0h440v400H0z" />
        <circle className={styles.ring} cx="228" cy="184" r="126" stroke="#c2f5df" strokeOpacity=".16" />
        <circle className={styles.ring} cx="228" cy="184" r="100" stroke="#c2f5df" strokeOpacity=".14" />
        <g className={styles.waves} stroke="#b6f0df" strokeOpacity=".24" strokeWidth="1.2">
          {Array.from({ length: 9 }, (_, i) => (
            <path key={i} d={`M-55 ${240 + i * 17} C 60 ${160 + i * 18}, 150 ${330 + i * 13}, 260 ${248 + i * 17} S 420 ${190 + i * 19}, 490 ${230 + i * 18}`} />
          ))}
        </g>
        <g className={styles.swim}>
        <g transform="rotate(-15 220 177)">
          <path d="M136 177 82 140q12 36 0 74l54-37Z" fill="#42aaa6" stroke="#b7ead8" strokeWidth="2" />
          <path d="M165 146q22-34 66-38l-14 36M169 205q16 28 52 34l-7-31" fill="#49aaa5" stroke="#b7ead8" strokeWidth="2" />
          <path d="M126 177q43-52 105-49 61 3 104 49-45 48-104 49-62 0-105-49Z" fill="url(#fish)" stroke="#d5f6e4" strokeWidth="2" />
          <path d="M266 136q-23 42 0 81M133 177q55 7 108-2M177 149l10 12m5-18 10 14m5-18 11 15m-40 42 10-13m7 20 10-16m7 20 10-17" stroke="#267e79" strokeWidth="2" strokeLinecap="round" />
          <path d="m211 178-29 26q29-1 42-25" fill="#48a6a0" stroke="#267e79" strokeWidth="2" />
          <circle cx="294" cy="163" r="7" fill="#0b4650" />
          <circle cx="296" cy="161" r="2" fill="#e9fff4" />
          <path d="m316 183 12-4" stroke="#267e79" strokeWidth="2" strokeLinecap="round" />
        </g>
        </g>
        <g className={styles.bubbles} fill="#b7efde" fillOpacity=".7">
          <circle cx="343" cy="110" r="3" /><circle cx="360" cy="91" r="5" />
          <circle cx="98" cy="93" r="2" /><circle cx="112" cy="77" r="3" />
        </g>
      </svg>
      <span className={styles.artLabel}><Fish size={15} /> RojFresh waters</span>
    </div>
  )
}

export function NotFoundPage() {
  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <Link href="/" className={styles.brand} aria-label="RojFresh home">
          <Image src="/logo.svg" alt="RojFresh" width={155} height={32} priority />
        </Link>
        <section className={styles.card} aria-labelledby="not-found-title">
          <div className={styles.copy}>
            <span className={styles.badge}><span /> Error 404</span>
            <h1 id="not-found-title">This page got away.</h1>
            <p>The page you’re looking for may have moved or no longer exists. Head back to RojFresh to find your next fresh catch.</p>
            <div className={styles.actions}>
              <Link href="/" className={styles.primary}><ArrowLeft size={18} /> Back to home</Link>
              <Link href="/shop" className={styles.secondary}>Shop fish <ArrowUpRight size={17} /></Link>
            </div>
          </div>
          <OceanArtwork />
        </section>
        <p className={styles.footer}>RojFresh · Fresh fish delivered</p>
      </div>
    </main>
  )
}
