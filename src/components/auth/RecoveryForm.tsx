'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { BusyLabel } from '@/components/loading'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { establishRecovery, recoveryUrl } from '@/lib/recovery'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Mail, ShieldAlert, ShieldCheck } from 'lucide-react'
import styles from './RecoveryForm.module.css'

type Stage = 'checking' | 'invalid' | 'request' | 'sent' | 'ready' | 'logout' | 'done'

export default function RecoveryForm() {
  const verification = useRef<ReturnType<typeof establishRecovery> | null>(null)
  const request = useRef(false)
  const admin = useRef(false)
  const [login, setLogin] = useState('/?auth=login')
  const [stage, setStage] = useState<Stage>('checking')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    // Strict Mode can replay effects. Consume the one-time code just once.
    if (!verification.current) {
      const url = new URL(location.href)
      request.current = url.searchParams.has('request')
      admin.current = url.searchParams.get('admin') === '1'
      history.replaceState(history.state, '', recoveryUrl(admin.current))
      const client = supabaseBrowser()
      verification.current = client ? establishRecovery(client.auth, url).then(async check => {
        if (check && new URLSearchParams(url.hash.slice(1)).get('type') === 'recovery') {
          const response = await fetch('/api/admin/session', {
            cache: 'no-store',
            signal: AbortSignal.timeout(5000),
          }).catch(() => null)
          if (response?.status === 204) admin.current = true
        }
        return check
      }).catch(() => null) : Promise.resolve(null)
    }
    let active = true
    verification.current.then(check => {
      if (!active) return
      setLogin(admin.current ? '/admin/login' : '/?auth=login')
      setStage(check ? 'ready' : request.current ? 'request' : 'invalid')
    })
    return () => { active = false }
  }, [])

  async function finish() {
    setStage('logout')
    setError('')
    setBusy(true)
    try {
      const client = supabaseBrowser()
      if (!client || (await client.auth.signOut()).error) throw new Error()
      setStage('done')
      setTimeout(() => location.replace(login), 1200)
    } catch {
      setError('Password updated. Sign out failed. Please retry.')
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const client = supabaseBrowser()
    if (!client) return setError('Authentication is unavailable.')
    setBusy(true)
    setError('')
    try {
      if (stage === 'request') {
        const { error } = await client.auth.resetPasswordForEmail(String(form.get('email')).trim(), {
          redirectTo: recoveryUrl(admin.current),
        })
        if (error) throw error
        setStage('sent')
        return
      }
      if (password.length < 8) return setError('Use at least 8 characters.')
      if (password !== form.get('confirm')) return setError('Passwords do not match.')
      const check = await verification.current
      if (!check || !(await check())) return setStage('invalid')
      const { error } = await client.auth.updateUser({ password })
      if (error) {
        if (error.status === 401 || error.status === 403 || error.code === 'session_not_found') return setStage('invalid')
        if (error.code === 'same_password') return setError('Choose a different password.')
        if (error.code === 'weak_password') return setError('Choose a stronger password.')
        throw error
      }
      verification.current = null
      setPassword('')
      await finish()
    } catch {
      setError('Could not complete your request. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const strength = password.length < 8 ? 1 : password.length >= 12 && /[^a-zA-Z]/.test(password) ? 3 : 2
  const status = stage === 'invalid' ? 'This link is invalid, expired or already used.'
    : stage === 'sent' ? 'If the email matches an account, a link is on its way. Open it in this browser.'
    : stage === 'checking' ? 'Checking your link…'
    : stage === 'done' ? 'Password updated. Returning to sign in…'
    : ''
  const StatusIcon = stage === 'invalid' ? ShieldAlert : stage === 'sent' ? Mail : ShieldCheck
  return <main className={styles.page}>
    <div className={styles.atmosphere} aria-hidden="true" />
    <section className={styles.card} aria-labelledby="recovery-title">
      <div className={styles.brand}><span className={styles.brandMark}><KeyRound size={17} /></span> RojFresh</div>
      <div className={styles.heroIcon} aria-hidden="true"><ShieldCheck size={30} strokeWidth={1.7} /></div>
      <div className={styles.intro}>
        <span className={styles.kicker}>Account security</span>
        <h1 id="recovery-title">Reset your password</h1>
        {(stage === 'ready' || stage === 'request') && <p>{stage === 'request' ? 'Enter your email to receive a new reset link.' : 'Choose a new password to secure your account.'}</p>}
      </div>
      {status && <div className={styles.status} data-kind={stage} role={stage === 'invalid' ? 'alert' : 'status'}>
        <StatusIcon size={20} aria-hidden="true" /><span>{status}</span>
      </div>}
      {(stage === 'sent' || stage === 'invalid') &&
        <button className={styles.primary} onClick={() => setStage('request')}>Request New Link <ArrowRight size={19} /></button>}
      {(stage === 'ready' || stage === 'request') && <form className={styles.form} onSubmit={submit}>
        {stage === 'request' ? <label className="field">{<LocalizedText>{"Email address"}</LocalizedText>}<input required name="email" type="email" autoComplete="email" /></label> : <>
          <label className="field">New password
            <input required minLength={8} type={visible ? 'text' : 'password'} autoComplete="new-password"
              value={password} onChange={e => setPassword(e.target.value)} />
          </label>
          <div className={styles.strength} aria-live="polite">
            {password ? <>Strength · {['', 'Weak', 'Fair', 'Strong'][strength]}
              <meter className="block w-full" min={0} max={3} value={strength} aria-label="Password strength" /></> : 'Use at least 8 characters.'}
          </div>
          <label className="field">Confirm password
            <input required name="confirm" type={visible ? 'text' : 'password'} autoComplete="new-password" />
          </label>
          <button type="button" className={styles.textButton} onClick={() => setVisible(!visible)}>
            {visible ? 'Hide' : 'Show'} passwords
          </button>
        </>}
        <button className={styles.primary} disabled={busy}>{busy ? 'Please wait…' : stage === 'request' ? 'Send reset link' : 'Update Password'} <ArrowRight size={19} /></button>
      </form>}
      {stage === 'logout' && <button className={styles.primary} disabled={busy} onClick={finish}><BusyLabel busy={busy}>Retry sign out</BusyLabel></button>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {['invalid', 'request', 'sent'].includes(stage) && <a className={styles.back} href={login}><ArrowLeft size={17} /> Back to sign in</a>}
    </section>
  </main>
}
