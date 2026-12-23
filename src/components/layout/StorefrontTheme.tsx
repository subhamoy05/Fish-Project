'use client'

import { createContext, useContext, useEffect, useState, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Sun, Moon } from 'lucide-react'

type Preference = 'light' | 'dark' | 'system'
const key = 'rojfresh-appearance'
const ThemeContext = createContext<{ preference: Preference; change: (value: Preference, origin?: { x: number; y: number }) => void }>({
  preference: 'light', change: () => {},
})

function readPreference(): Preference {
  try {
    const value = localStorage.getItem(key)
    return value === 'dark' || value === 'system' ? value : 'light'
  } catch { return 'light' }
}

function applyPreference(preference: Preference) {
  const dark = preference === 'dark' || (preference === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.appearance = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#081D29' : '#F5FAFC')
}

export function StorefrontTheme({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<Preference>('light')
  useEffect(() => {
    const sync = () => {
      const value = readPreference()
      setPreference(value)
      applyPreference(value)
    }
    sync()
    const media = matchMedia('(prefers-color-scheme: dark)')
    const systemChange = () => { if (readPreference() === 'system') applyPreference('system') }
    media.addEventListener('change', systemChange)
    window.addEventListener('storage', sync)
    return () => {
      media.removeEventListener('change', systemChange)
      window.removeEventListener('storage', sync)
    }
  }, [])
  const change = (value: Preference, origin?: { x: number; y: number }) => {
    const commit = () => {
      setPreference(value)
      try { localStorage.setItem(key, value) } catch {}
      applyPreference(value)
    }
    const doc = document as Document & { startViewTransition?: (callback: () => void) => { ready: Promise<void>; finished: Promise<void> } }
    if (!origin || !doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (origin && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        document.documentElement.classList.add('appearance-fallback')
        window.setTimeout(() => document.documentElement.classList.remove('appearance-fallback'), 450)
      }
      commit()
      return
    }
    const root = document.documentElement
    const radius = Math.hypot(Math.max(origin.x, innerWidth - origin.x), Math.max(origin.y, innerHeight - origin.y))
    root.style.setProperty('--appearance-origin', `${origin.x}px ${origin.y}px`)
    root.style.setProperty('--appearance-radius', `${radius}px`)
    root.classList.add('appearance-transition')
    const transition = doc.startViewTransition(() => { flushSync(commit) })
    void transition.ready.catch(() => {})
    void transition.finished.catch(() => {}).finally(() => { root.classList.remove('appearance-transition') })
  }
  return <ThemeContext.Provider value={{ preference, change }}><div className="storefront-route">{children}</div></ThemeContext.Provider>
}

export function AppearanceSelector() {
  const { preference, change } = useContext(ThemeContext)
  const [systemDark, setSystemDark] = useState(false)
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const sync = () => setSystemDark(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  const active = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference
  const options = [
    { value: 'light', label: 'Light', Icon: Sun },
    { value: 'dark', label: 'Dark', Icon: Moon },
  ] as const
  function select(value: Preference, button: HTMLButtonElement) {
    if (value === preference) return
    const icon = button.querySelector('svg')!.getBoundingClientRect()
    change(value, { x: icon.x + icon.width / 2, y: icon.y + icon.height / 2 })
  }
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % 2
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index + 1) % 2
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = 1
    else return
    event.preventDefault()
    const button = event.currentTarget.parentElement!.querySelectorAll('button')[next]
    button.focus()
    select(options[next].value, button)
  }
  return <div className="appearance-selector">
    <div className="appearance-track" role="radiogroup" aria-label="Appearance" data-active={active}>
      <span className="appearance-indicator" aria-hidden="true" />
      {options.map(({ value, label, Icon }, index) => <button key={value} type="button" role="radio"
        aria-label={label} aria-checked={active === value} tabIndex={active === value ? 0 : -1}
        className={`appearance-option appearance-${value}`} onClick={event => select(value, event.currentTarget)}
        onKeyDown={event => navigate(event, index)}>
        <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
        <span className="appearance-tooltip" aria-hidden="true">{label}</span>
      </button>)}
    </div>
  </div>
}
