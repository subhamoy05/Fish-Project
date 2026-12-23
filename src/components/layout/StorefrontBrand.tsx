'use client'

import { useEffect, useRef } from 'react'
import { StoreImage } from '@/components/shared/StoreImage'
import { Link } from '../shared/Link'

export function StorefrontBrand() {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (document.documentElement.dataset.brandEntered) return
    document.documentElement.dataset.brandEntered = 'true'
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      ref.current?.animate([{ opacity: 0.65 }, { opacity: 1 }], { duration: 400, easing: 'ease-out' })
    }
  }, [])
  return (
    <Link to="/" className="brand" aria-label="RojFresh home">
      <span ref={ref}><StoreImage src="/logo.svg" width={258} height={52} alt="RojFresh" loading="eager" /><StoreImage src="/logo-white.svg" width={258} height={52} alt="" aria-hidden="true" loading="eager" className="brand-dark-logo" /></span>
    </Link>
  )
}
