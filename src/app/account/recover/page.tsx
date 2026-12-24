'use client'

import Link from 'next/link'

import { useEffect, useRef, useState } from 'react'
import { Clock3, Leaf, LogOut, RotateCcw, ShieldCheck, Sparkles } from 'lucide-react'
import { StoreImage } from '@/components/shared/StoreImage'
import { supabaseBrowser } from '@/lib/supabase-browser'

type Recovery = { status: string; scheduledAt?: string; serverNow?: string; canRecover?: boolean }
export default function RecoverAccount() {
  const [data, setData] = useState<Recovery | null>(null)
  const [remaining, setRemaining] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const deadline = useRef(0)
  const offset = useRef(0)
  useEffect(() => {
    let live = true
    async function load() {
      try {
        const session = (await supabaseBrowser()?.auth.getSession())?.data.session
        if (!session) { if (live) setData({ status: 'signin' }); return }
        const res = await fetch('/api/customer/recovery', { headers: { Authorization: 'Bearer ' + session.access_token }, cache: 'no-store' })
        const result = await res.json() as Recovery
        if (!res.ok) throw Error()
        if (!live) return
        deadline.current = result.scheduledAt ? Date.parse(result.scheduledAt) : 0
        offset.current = result.serverNow ? Date.parse(result.serverNow) - Date.now() : 0
        setRemaining(Math.max(0, Math.ceil((deadline.current - Date.now() - offset.current) / 1000)))
        setData(result)
      } catch { if (live) setError('Unable to load recovery status. Please refresh and try again.') }
    }
    void load()
    const timer = window.setInterval(() => setRemaining(Math.max(0, Math.ceil((deadline.current - Date.now() - offset.current) / 1000))), 1000)
    return () => { live = false; clearInterval(timer) }
  }, [])
  async function restore() {
    if (busy) return
    setBusy(true); setError('')
    try {
      const session = (await supabaseBrowser()?.auth.getSession())?.data.session
      if (!session) throw Error('Sign in again to restore your account.')
      const res = await fetch('/api/customer/recovery', { method: 'POST',
        headers: { Authorization: 'Bearer ' + session.access_token } })
      if (!res.ok) throw Error('The recovery period has ended or this session cannot restore the account.')
      setDone(true)
      sessionStorage.setItem('rojfresh:restored', '1')
      window.setTimeout(() => window.location.replace('/account'), 1100)
    } catch (err) { setError(err instanceof Error ? err.message : 'Recovery failed.'); setBusy(false) }
  }
  async function logout() {
    await supabaseBrowser()?.auth.signOut({ scope: 'local' }).catch(() => {})
    window.location.replace('/')
  }
  const units = [
    ['Days', Math.floor(remaining / 86400)], ['Hours', Math.floor(remaining / 3600) % 24],
    ['Minutes', Math.floor(remaining / 60) % 60], ['Seconds', remaining % 60],
  ] as const
  const date = data?.scheduledAt ? new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric',
    hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
  }).format(new Date(data.scheduledAt)) + ' IST' : ''
  return <main className="recovery-page">
    <header className="recovery-header"><Link href="/" aria-label="RojFresh home"><StoreImage src="/rojfresh.svg" width={135} height={38} alt="RojFresh" /></Link>
      <span><ShieldCheck size={16} /> Account recovery</span></header>
    <section className="recovery-card">
      <div className={"recovery-art" + (done ? " recovery-art-success" : "")} aria-hidden="true">{done ? <ShieldCheck size={56} /> : <><Leaf className="recovery-leaf" size={24} /><Sparkles className="recovery-sparkles" size={17} /><Clock3 className="recovery-clock" size={62} /></>}</div>
      {done ? <><h1>Welcome back!</h1><p>Your account has been successfully restored. We’re happy to have you back.</p></>
        : data?.status === 'pending_deletion' ? <>
          <span className="recovery-badge">Pending deletion</span>
          <h1>Your account is scheduled for deletion</h1>
          <p>Your account will be permanently deleted 3 days from your deletion request. Restore it before the deadline.</p>
          <strong className="recovery-date">{date}</strong>
          <div className="recovery-countdown" role="timer" aria-label="Time remaining">
            {units.map(([label, value]) => <div key={label}><b key={value}>{String(value).padStart(2, '0')}</b><small>{label}</small></div>)}
          </div>
          <div className="recovery-divider" />
          <h2>Changed your mind?</h2>
          <p>Restore your account to keep your orders, saved addresses, favourites and other account information.</p>
          {data.canRecover && remaining > 0 ? <button className="recovery-primary" disabled={busy} onClick={() => void restore()}>
            <RotateCcw size={17} /> {busy ? 'Restoring…' : 'Restore My Account'}</button>
            : <p role="status">{remaining === 0 ? 'The recovery deadline has passed.' : 'Sign out and sign in again to restore your account.'}</p>}
          <button className="recovery-logout" onClick={() => void logout()}><LogOut size={16} /> Log Out</button>
        </> : data?.status === 'signin' ? <>
          <h1>Sign in to recover</h1><p>Use the account scheduled for deletion to continue.</p>
          <Link className="recovery-primary" href="/?auth=login&next=%2Faccount%2Frecover">Sign In</Link>
        </> : data ? <>
          <h1>Recovery unavailable</h1><p>This account cannot be restored here.</p>
          <button className="recovery-logout" onClick={() => void logout()}>Log Out</button>
        </> : <p role="status">Loading recovery details…</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  </main>
}
