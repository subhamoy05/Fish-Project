'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useLanguage } from '@/lib/i18n'

export function AnimatedSearchPlaceholder({ active, items }: { active: boolean; items?: string[] }) {
  const { t } = useLanguage()
  const phrases = useMemo(() => {
    const available = Array.from(new Set((items ?? []).map(name => name.trim()).filter(Boolean)))
    const names = ['Pabda', 'Rohu', 'Katla', 'Tangra', 'Hilsa']
      .flatMap(name => {
        const match = available.find(item => item.toLowerCase() === name.toLowerCase())
        return match ? [match] : []
      })
    if (!names.length) names.push(...available.slice(0, 5))
    return [...names, 'fresh fish'].map(name => 'Search for ' + name + '...')
  }, [items])
  const [focused, setFocused] = useState(false)
  const [text, setText] = useState('')
  const placeholder = useRef<HTMLSpanElement>(null)
  const [inView, setInView] = useState(true)
  useEffect(() => {
    if (!placeholder.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting))
    observer.observe(placeholder.current)
    return () => observer.disconnect()
  }, [active])
  useEffect(() => {
    const field = document.getElementById('fish-query')
    const focus = () => setFocused(true)
    const blur = () => setFocused(false)
    field?.addEventListener('focus', focus)
    field?.addEventListener('blur', blur)
    return () => {
      field?.removeEventListener('focus', focus)
      field?.removeEventListener('blur', blur)
    }
  }, [])
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let timer = 0
    let index = 0
    let length = phrases[0].length
    let deleting = true
    const tick = () => {
      if (!active || focused || !inView || document.hidden || motion.matches) return
      const phrase = phrases[index]
      length += deleting ? -1 : 1
      setText(phrase.slice(0, length))
      let delay = deleting ? 35 : 65
      if (length === phrase.length) { deleting = true; delay = 1500 }
      if (length === 0 && deleting) { deleting = false; index = (index + 1) % phrases.length; delay = 250 }
      timer = window.setTimeout(tick, delay)
    }
    const sync = () => {
      window.clearTimeout(timer)
      if (!active || focused || !inView || document.hidden || motion.matches) return
      timer = window.setTimeout(tick, 1500)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    motion.addEventListener('change', sync)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', sync)
      motion.removeEventListener('change', sync)
    }
  }, [active, focused, inView, phrases])
  if (!active) return null
  const display = text || phrases[0]
  return <>
    <span ref={placeholder} className="search-placeholder search-placeholder-animated" aria-hidden="true">{focused
      ? t('Search fish in English, Hindi or Bengali')
      : display.replace('Search for', t('Search for'))}</span>
    <span className="search-placeholder search-placeholder-mobile" aria-hidden="true">{t('Search fish')}</span>
  </>
}
