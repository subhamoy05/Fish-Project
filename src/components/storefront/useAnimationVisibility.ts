'use client'

import { useEffect, useRef, useState } from 'react'

export function useAnimationVisibility<T extends HTMLElement = HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [isInView, setIsInView] = useState(true)
  const [isTabHidden, setIsTabHidden] = useState(false)

  useEffect(() => {
    const handleVisibility = () => {
      setIsTabHidden(document.visibilityState === 'hidden')
    }
    handleVisibility()
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsInView(entry.isIntersecting)
      },
      { threshold: 0.05 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return {
    ref,
    isPaused: !isInView || isTabHidden,
  }
}
