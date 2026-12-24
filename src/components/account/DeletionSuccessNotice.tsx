'use client'
import { useEffect, useState } from 'react'

export function DeletionSuccessNotice() {
  const [visible, setVisible] = useState('')
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const message = sessionStorage.getItem('rojfresh:erasure-success') || (sessionStorage.getItem('rojfresh:restored') ? 'restored' : '')
        if (message) {
          sessionStorage.removeItem('rojfresh:erasure-success')
          sessionStorage.removeItem('rojfresh:restored')
          setVisible(message)
        }
      } catch {}
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  return visible ? <div className="erasure-success" role="status">
    {visible === 'restored' ? "Welcome back! Your account has been successfully restored. We’re happy to have you back." : "Your account is paused. Sign in within 72 hours to restore it."}
    <button type="button" onClick={() => setVisible('')} aria-label="Dismiss message">×</button>
  </div> : null
}
