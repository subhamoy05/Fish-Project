'use client'
import { BusyLabel } from '@/components/loading'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { establishRecovery, recoveryUrl } from '@/lib/recovery'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { clearGoogleLogin, googleCallbackForFallback } from '@/lib/oauth-intent'
import { ArrowLeft, ArrowRight, Eye, EyeOff, Mail } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { RecoveryIllustration, RecoveryWaves } from './RecoveryIllustration'
import styles from './RecoveryForm.module.css'

type Stage = 'checking' | 'invalid' | 'request' | 'sent' | 'ready' | 'logout' | 'done'

export default function RecoveryForm() {
  const verification = useRef<ReturnType<typeof establishRecovery> | null>(null)
  const oauthRedirecting = useRef(false)
  const request = useRef(false)
  const admin = useRef(false)
  const [login, setLogin] = useState('/?auth=login')
  const [stage, setStage] = useState<Stage>('checking')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState('')
  const [email, setEmail] = useState('')
  const [resendAt, setResendAt] = useState(0)
  const [now, setNow] = useState(0)
  const submitting = useRef(false)

  useEffect(() => {
    if (stage !== 'sent') return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [stage])

  useEffect(() => {
    // Strict Mode can replay effects. Consume the one-time code just once.
    if (oauthRedirecting.current) return
    if (!verification.current) {
      const url = new URL(location.href)
      const callback = googleCallbackForFallback(url)
      if (callback) {
        oauthRedirecting.current = true
        window.location.replace(callback)
        return
      }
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
    } catch {
      setError('Password updated. Sign out failed. Please retry.')
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    const form = new FormData(event.currentTarget)
    const client = supabaseBrowser()
    if (!client) return setError('Authentication is unavailable.')
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      if (stage === 'request' || stage === 'sent') {
        if (stage === 'sent' && Date.now() < resendAt) return
        const address = stage === 'sent' ? email : String(form.get('email')).trim()
        clearGoogleLogin()
        const { error } = await client.auth.resetPasswordForEmail(address, {
          redirectTo: recoveryUrl(admin.current),
        })
        if (error) throw error
        setEmail(address)
        const time = Date.now()
        setNow(time)
        setResendAt(time + 60_000)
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
      submitting.current = false
      setBusy(false)
    }
  }

  const strength = password.length < 8 ? 1 : password.length >= 12 && /[^a-zA-Z]/.test(password) ? 3 : 2
  const cooldown = Math.max(0, Math.ceil((resendAt - now) / 1000))
  const content = {
    invalid: ['This link can’t be used', 'Your password reset link may have expired or already been used. Request a new one to continue.'],
    request: ['Reset your password', 'Enter your email address and we’ll send you a link to reset your password.'],
    sent: ['Check your inbox', 'If an account exists for this email, you’ll receive a password reset link shortly.'],
    ready: ['Create a new password', 'Choose a new password to keep your account secure.'],
    done: ['Password updated!', 'Your password has been changed successfully. You can now sign in with your new password.'],
    checking: ['Checking your link', 'Please wait while we verify your recovery link.'],
    logout: ['Finish signing out', 'Your password has been updated. Sign out to continue.'],
  }[stage]
  function changeEmail() {
    setError('')
    setStage('request')
  }
  const primary = (label: string) => <>{label} <ArrowRight size={18} aria-hidden="true" /></>
  const passwordField = (isConfirm: boolean) => <div className={styles.field}>
    <label htmlFor={isConfirm ? 'recovery-confirm' : 'recovery-password'}>{isConfirm ? 'Confirm new password' : 'New password'}</label>
    <span className={styles.inputWrap}>
      <input required id={isConfirm ? 'recovery-confirm' : 'recovery-password'} name={isConfirm ? 'confirm' : 'password'} minLength={8} type={visible ? 'text' : 'password'} autoComplete="new-password"
        value={isConfirm ? confirm : password}
        onChange={e => isConfirm ? setConfirm(e.target.value) : setPassword(e.target.value)} />
      <button type="button" className={styles.eye} aria-label={visible ? 'Hide passwords' : 'Show passwords'}
        aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={19} /> : <Eye size={19} />}</button>
    </span>
  </div>
  return <main className={styles.page}>
    <header className={styles.header}>
      <Link href="/" className={styles.logo} aria-label="RojFresh home">
        <Image src="/logo.svg" width={145} height={30} alt="RojFresh" priority />
      </Link>
      <span>Account recovery</span>
    </header>
    <div className={styles.center}>
      <section key={stage} className={styles.content} aria-labelledby="recovery-title">
        <RecoveryIllustration kind={stage === 'done' ? 'success' : stage === 'sent' ? 'sent' : 'clock'} />
        <h1 id="recovery-title" className={styles.heading}>{content[0]}</h1>
        <p className={styles.description} role={stage === 'invalid' ? 'alert' : stage === 'checking' || stage === 'sent' || stage === 'done' ? 'status' : undefined}>{content[1]}</p>
        {stage === 'invalid' && <button className={styles.primary} onClick={changeEmail}>{primary('Get a new link')}</button>}
        {(stage === 'request' || stage === 'ready' || stage === 'sent') && <form className={styles.form} onSubmit={submit}>
          {stage === 'request' && <label className={styles.field}>Email address
            <span className={styles.inputWrap}><Mail size={19} aria-hidden="true" />
              <input required name="email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
            </span>
          </label>}
          {stage === 'ready' && <>
            {passwordField(false)}
            <div className={styles.strength} aria-live="polite">
              {password ? <>Strength · {['', 'Weak', 'Fair', 'Strong'][strength]}
                <meter min={0} max={3} value={strength} aria-label="Password strength" /></> : 'Use at least 8 characters.'}
            </div>
            {passwordField(true)}
            {confirm && <span className={styles.strength} aria-live="polite">{password === confirm ? 'Passwords match.' : 'Passwords do not match.'}</span>}
          </>}
          <button className={styles.primary} disabled={busy || (stage === 'sent' && cooldown > 0)}>
            {busy ? <><span className={styles.spinner} /> Please wait…</> : stage === 'sent' && cooldown > 0
              ? `Resend email in ${cooldown}s` : primary(stage === 'request' ? 'Send reset link' : stage === 'sent' ? 'Resend email' : 'Update password')}
          </button>
        </form>}
        {stage === 'logout' && <button className={styles.primary} disabled={busy} onClick={finish}><BusyLabel busy={busy}>Retry sign out</BusyLabel></button>}
        {stage === 'done' && <a className={styles.primary} href={login}>{primary('Back to sign in')}</a>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {stage === 'sent' ? <button className={styles.back} onClick={changeEmail}><ArrowLeft size={15} /> Change email</button>
          : (stage === 'invalid' || stage === 'request') && <a className={styles.back} href={login}><ArrowLeft size={15} /> Back to sign in</a>}
      </section>
    </div>
    <RecoveryWaves />
  </main>
}
