'use client'

import { useEffect, useState } from 'react'

export function useCancellationClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function schedule() {
      const current = Date.now()
      const offset = 330 * 60 * 1000
      const nextMidnight = (Math.floor((current + offset) / 86400000) + 1) * 86400000 - offset
      timer = setTimeout(() => { setNow(new Date()); schedule() }, nextMidnight - current + 10)
    }
    function refresh() { setNow(new Date()) }
    schedule()
    document.addEventListener('visibilitychange', refresh)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [])
  return now
}
