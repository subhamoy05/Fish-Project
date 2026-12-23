'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

type Preference = 'light' | 'dark' | 'system'
const key = 'rojfresh-appearance'
const ThemeContext = createContext<{ preference: Preference; change: (value: Preference) => void }>({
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
  const change = (value: Preference) => {
    setPreference(value)
    try { localStorage.setItem(key, value) } catch {}
    applyPreference(value)
  }
  return <ThemeContext.Provider value={{ preference, change }}><div className="storefront-route">{children}</div></ThemeContext.Provider>
}

export function AppearanceSelector() {
  const { preference, change } = useContext(ThemeContext)
  return <label className="appearance-selector">
    <span>Appearance</span>
    <select aria-label="Appearance" value={preference} onChange={event => change(event.target.value as Preference)}>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
      <option value="system">System</option>
    </select>
  </label>
}
