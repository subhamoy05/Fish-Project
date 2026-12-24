'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { AlertTriangle, LoaderCircle, Trash2 } from 'lucide-react'
import { Overlay } from '@/components/ui/Overlay'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { deletionOAuthClient } from '@/lib/delete-oauth-browser'

const reasons = ['', 'I no longer need this account', 'Delivery issues', 'Product quality issues',
  'Prices are too high', 'Privacy concerns', 'Created another account', 'Other']
type Step = 'intro' | 'verify' | 'final' | 'blocked'
type Draft = { proof: string; reason: string; feedback: string }
const pendingKey = 'rojfresh:erasure-pending'
const oauthKey = 'rojfresh:erasure-oauth'

async function call(action: string, values: Record<string, unknown> = {}) {
  const session = (await supabaseBrowser()?.auth.getSession())?.data.session
  const response = await fetch('/api/customer/delete-account', {
    method: 'POST', headers: { 'Content-Type': 'application/json',
      ...(session ? { Authorization: 'Bearer ' + session.access_token } : {}) },
    body: JSON.stringify({ action, ...values }), cache: 'no-store',
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw Object.assign(new Error(data.error || 'Please try again.'), { code: data.code })
  return data as { challenge?: string; method?: 'password' | 'google' | 'phone'; proof?: string }
}

export function DeleteAccountPanel() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>('intro')
  const [reason, setReason] = useState('')
  const [feedback, setFeedback] = useState('')
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState('')
  const [sent, setSent] = useState(false)
  const [challenge, setChallenge] = useState('')
  const [method, setMethod] = useState<'password' | 'google' | 'phone'>('password')
  const [proof, setProof] = useState('')
  const [typed, setTyped] = useState('')
  const [understood, setUnderstood] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const inFlight = useRef(false)

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const value = sessionStorage.getItem(pendingKey)
        if (value) {
          const draft = JSON.parse(value) as Draft
          setProof(draft.proof); setReason(draft.reason); setFeedback(draft.feedback)
          setStep('final'); setOpen(true)
          sessionStorage.removeItem(pendingKey)
          sessionStorage.setItem(pendingKey, value)
        }
      } catch { sessionStorage.removeItem(pendingKey) }
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  useEffect(() => { if (open) heading.current?.focus() }, [open, step])

  function close() {
    if (inFlight.current) return
    setOpen(false); setStep('intro'); setError(''); setPassword(''); setOtp('')
    setChallenge(''); setProof(''); setTyped(''); setUnderstood(false); setSent(false)
    setReason(''); setFeedback('')
    try { sessionStorage.removeItem(pendingKey); sessionStorage.removeItem(oauthKey) } catch {}
  }
  async function run(work: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true; setBusy(true); setError('')
    try { await work() }
    catch (err) {
      const e = err as Error & { code?: string }
      setError(e.message || 'Please try again.')
      if (e.code === 'active_orders' || e.code === 'protected') setStep('blocked')
    } finally { inFlight.current = false; setBusy(false) }
  }
  function begin() {
    void run(async () => {
      const result = await call('start')
      if (!result.challenge || !result.method) throw new Error('Verification unavailable.')
      setChallenge(result.challenge); setMethod(result.method); setStep('verify')
    })
  }
  function verify() {
    void run(async () => {
      const result = await call(method === 'password' ? 'password' : 'otp_verify', { challenge, password, otp })
      if (!result.proof) throw new Error('Verification failed.')
      setProof(result.proof); setPassword(''); setOtp(''); setStep('final')
    })
  }
  function google() {
    void run(async () => {
      sessionStorage.setItem(oauthKey, JSON.stringify({ challenge, reason, feedback }))
      const client = deletionOAuthClient()
      const { data, error: err } = await client.auth.signInWithOAuth({
        provider: 'google', options: { redirectTo: window.location.origin + '/auth/delete-verify',
          queryParams: { prompt: 'select_account' }, skipBrowserRedirect: true },
      })
      if (err || !data.url) throw new Error('Google verification is unavailable.')
      window.location.assign(data.url)
    })
  }
  function remove() {
    void run(async () => {
      if (typed !== 'DELETE' || !understood || !proof) return
      sessionStorage.setItem(pendingKey, JSON.stringify({ proof, reason, feedback }))
      await call('delete', { proof, reason, feedback, confirmation: typed, understood })
      const client = supabaseBrowser()
      if (client) await client.auth.signOut({ scope: 'local' }).catch(() => {})
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('rojfresh:searches:') || ['freshcatch:cart', 'freshcatch:wishlist',
          'freshcatch:delivery-location'].includes(key)) localStorage.removeItem(key)
      }
      sessionStorage.removeItem(pendingKey); sessionStorage.removeItem(oauthKey)
      sessionStorage.setItem('rojfresh:erasure-success', 'scheduled')
      window.location.replace('/')
    })
  }
  const titles: Record<Step, string> = {
    intro: "We're sorry to see you go.", verify: 'Verify your identity',
    final: 'Permanently delete your account?', blocked: 'Account deletion unavailable',
  }
  return <section className="erasure-zone">
    <div><span className="erasure-eyebrow"><AlertTriangle size={15} aria-hidden="true" /> Danger Zone</span>
      <h3>Delete Account</h3>
      <p>Permanently delete your RojFresh account and associated personal information. Your account will be permanently deleted after a 72-hour recovery period.</p>
    </div>
    <button ref={trigger} type="button" className="erasure-outline" onClick={() => {
      setOpen(true)
      if (step === 'intro') void run(async () => { await call('status') })
    }}><Trash2 size={17} aria-hidden="true" /> Delete My Account</button>
    {open && <Overlay title="Delete account" sheet onClose={close} returnFocus={trigger}>
      <div className="erasure-content">
        <h2 ref={heading} tabIndex={-1}>{titles[step]}</h2>
        {step === 'intro' && <>
          <p>Deleting your account is permanent. You will lose access to your saved addresses, favourites and account benefits.</p>
          <ul><li>Profile and personal preferences</li><li>Saved addresses and favourites</li>
            <li>Cart, notifications and reviews</li></ul>
          <p>Required financial records will be retained with personal details removed where possible.</p>
          <label>Reason (optional)<select value={reason} onChange={e => setReason(e.target.value)}>
            {reasons.map(r => <option key={r} value={r}>{r || 'Select a reason'}</option>)}
          </select></label>
          <label>Feedback (optional)<textarea maxLength={1000} value={feedback} onChange={e => setFeedback(e.target.value)} rows={3} /></label>
        </>}
        {step === 'verify' && <>
          <p>Confirm your identity before continuing to the final step.</p>
          {method === 'password' && <label>Current password<input type="password" autoComplete="current-password"
            value={password} onChange={e => setPassword(e.target.value)} /></label>}
          {method === 'phone' && <><button type="button" className="btn secondary" disabled={busy}
            onClick={() => void run(async () => { await call('otp_send', { challenge }); setSent(true) })}>{sent ? 'Send another code' : 'Send verification code'}</button>
            {sent && <label>Verification code<input inputMode="numeric" autoComplete="one-time-code" value={otp}
              onChange={e => setOtp(e.target.value)} /></label>}</>}
          {method === 'google' && <p>Continue to Google to authenticate your linked account again.</p>}
        </>}
        {step === 'final' && <>
          <p>This is your last confirmation. Your account will be paused for 72 hours. You can sign in to restore it before the deadline.</p>
          <label>Type DELETE<input value={typed} autoComplete="off" spellCheck={false} onChange={e => setTyped(e.target.value)} /></label>
          <label className="check-row"><input type="checkbox" checked={understood} onChange={e => setUnderstood(e.target.checked)} />
            I understand that this action is permanent and cannot be undone.</label>
        </>}
        {step === 'blocked' && <p>{error || 'You have an active order or pending refund. Please complete it before deleting your account.'}</p>}
        {error && step !== 'blocked' && <p role="alert">{error}</p>}
        <div className="erasure-actions">
          <button type="button" className="btn secondary" disabled={busy} onClick={close}>{step === 'intro' ? 'Keep My Account' : 'Cancel'}</button>
          {step === 'intro' && <button type="button" className="btn primary" disabled={busy || !!error} onClick={begin}>Continue to Delete</button>}
          {step === 'verify' && <button type="button" className="btn primary" disabled={busy || (method === 'password' && !password) ||
            (method === 'phone' && (!sent || !otp))} onClick={method === 'google' ? google : verify}>
            {busy && <LoaderCircle className="erasure-spin" size={16} />} {method === 'google' ? 'Continue with Google' : 'Verify identity'}</button>}
          {step === 'final' && <button type="button" className="erasure-outline" disabled={busy || typed !== 'DELETE' || !understood}
            onClick={remove}>{busy ? <LoaderCircle className="erasure-spin" size={17} /> : <Trash2 size={17} />} Schedule Account Deletion</button>}
          {step === 'blocked' && <Link className="btn primary" href="/orders" onClick={() => { close(); router.push('/orders') }}>View My Orders</Link>}
        </div>
      </div>
    </Overlay>}
  </section>
}
export const deletionOAuthStorageKey = oauthKey
