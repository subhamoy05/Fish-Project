'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react'
import { StoreImage } from '@/components/shared/StoreImage'
import { ButtonLoader, BusyLabel, UploadProgress } from '@/components/loading'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { formatIndianPhone10, sanitizeRedirectPath } from '@/lib/auth-utils'
import { timedFetch } from '@/lib/timed-fetch'

type AuthStep = 'entry' | 'forgot' | 'complete_profile' | 'success'

export interface LoginModalProps {
  open: boolean
  initialMode?: 'signin' | 'signup'
  initialStep?: 'entry' | 'complete_profile'
  initialError?: string
  nextPath?: string
  onClose: () => void
  onAuthenticated?: () => Promise<void> | void
}

export function LoginModal({
  open,
  initialMode = 'signin',
  initialStep = 'entry',
  initialError = '',
  nextPath = '/',
  onClose,
  onAuthenticated,
}: LoginModalProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const reducedMotion = useReducedMotion()
  const dialogRef = useRef<HTMLDivElement>(null)

  const candidate = sanitizeRedirectPath(nextPath || searchParams.get('next'), '/')
  const safeNext = /^\/(checkout|shop|account|cart|orders|order\/[\w-]+|product\/[\w-]+|admin\/[\w-]+|delivery\/dashboard|super-admin\/dashboard|workspaces)?([?#].*)?$/.test(candidate)
    ? candidate
    : '/'

  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>(initialMode)
  const [step, setStep] = useState<AuthStep>(initialStep)

  // Form state
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [emailVerificationPending, setEmailVerificationPending] = useState(false)

  // Registration / Profile completion state
  const [fullName, setFullName] = useState('')
  const [phone10, setPhone10] = useState('')
  const [profilePhone10, setProfilePhone10] = useState('')
  const [profileEmail, setProfileEmail] = useState('')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [termsAccepted, setTermsAccepted] = useState(false)

  // Feedback state
  const [busy, setBusy] = useState(false)
  const [googleBusy, setGoogleBusy] = useState(false)
  const [error, setError] = useState(initialError)
  const [notice, setNotice] = useState('')

  // Sync props when modal opens
  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => {
      setEmailMode(initialMode)
      setStep(initialStep)
      setError(initialError)
      setNotice('')
      setEmailVerificationPending(false)
    }, 0)
    return () => clearTimeout(timer)
  }, [open, initialMode, initialStep, initialError])

  // Prevent background scrolling while modal is open
  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [open])

  // Close on Escape key
  const handleClose = useEffectEvent(() => onClose())
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        handleClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  // If opened directly for profile completion, load existing profile values
  useEffect(() => {
    if (!open || initialStep !== 'complete_profile') return
    const supabase = supabaseBrowser()
    if (!supabase) return
    let active = true
    void (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session || !active) {
        if (active) setStep('entry')
        return
      }
      const res = await timedFetch('/api/customer/account?next=' + encodeURIComponent(safeNext), {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (!active || !res.ok) return
      const data = await res.json()
      setFullName(data.profile?.full_name ?? '')
      setProfilePhone10(formatIndianPhone10(data.profile?.mobile_e164 ?? session.user.phone ?? ''))
      setProfileEmail(data.profile?.email ?? session.user.email ?? '')
      setAvatarUrl(data.profile?.avatar_url ?? null)
    })().catch(() => null)
    return () => {
      active = false
    }
  }, [open, initialStep, safeNext])

  async function finishLogin(accessToken?: string) {
    const supabase = supabaseBrowser()
    const token =
      accessToken ??
      (supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined)
    if (token) {
      const res = await timedFetch('/api/customer/account?next=' + encodeURIComponent(safeNext), {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 423) { window.location.replace('/account/recover'); return }
      if (!res.ok) {
        setError('Account unavailable. Please try again.')
        return
      }
      const data = await res.json()
      if (
        data.destination?.startsWith('/admin/') ||
        data.destination?.startsWith('/super-admin/') ||
        data.destination?.startsWith('/delivery/') ||
        data.destination === '/workspaces'
      ) {
        window.location.replace(data.destination)
        return
      }
      if (data.profile?.status === 'suspended') {
        await supabase?.auth.signOut()
        setError('Your account has been suspended. Please contact customer support.')
        return
      }
      const needsCompletion =
        !data.profile?.full_name?.trim() || !data.profile?.mobile_e164?.trim()
      if (needsCompletion) {
        setFullName(data.profile?.full_name ?? '')
        setProfilePhone10(formatIndianPhone10(data.profile?.mobile_e164 ?? ''))
        setProfileEmail(data.profile?.email ?? data.user?.email ?? '')
        setAvatarUrl(data.profile?.avatar_url ?? null)
        setStep('complete_profile')
        setNotice('Signed in! Please complete your profile to continue.')
        return
      }
    }

    setStep('success')
    setNotice('Welcome back! You are now signed in.')
    await onAuthenticated?.()

    window.setTimeout(() => {
      onClose()
      if (safeNext !== '/' && safeNext !== window.location.pathname) {
        router.push(/^\/(admin|delivery|super-admin|login|register|auth|api)/.test(safeNext) ? '/' : safeNext)
      }
    }, 650)
  }

  async function handleGoogleLogin() {
    setError('')
    const supabase = supabaseBrowser()
    if (!supabase) {
      setError('Authentication is not configured.')
      return
    }
    setGoogleBusy(true)
    setBusy(true)
    try {
      const returnPath = safeNext || '/'
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(returnPath)}`
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      })
      if (oauthErr) throw oauthErr
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.')
      setGoogleBusy(false)
      setBusy(false)
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setNotice('')
    setEmailVerificationPending(false)
    const supabase = supabaseBrowser()
    if (!supabase) {
      setError('Authentication is not configured.')
      return
    }
    const cleanEmail = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.')
      return
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }
    setBusy(true)
    try {
      if (emailMode === 'signin') {
        const { data, error: signInErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        })
        if (signInErr) throw signInErr
        await finishLogin(data.session?.access_token)
      } else {
        if (!fullName.trim()) {
          throw new Error('Please enter your full name.')
        }
        const cleanedPhone = formatIndianPhone10(phone10)
        if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
          throw new Error('Enter a valid 10-digit Indian mobile number starting with 6-9.')
        }
        if (!termsAccepted) {
          throw new Error('Please accept the Terms of Service and Privacy Policy.')
        }
        const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: redirectTo,
            data: {
              full_name: fullName.trim(),
              mobile_e164: `+91${cleanedPhone}`,
            },
          },
        })
        if (signUpErr) throw signUpErr
        if (data.session) {
          await timedFetch('/api/customer/account', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${data.session.access_token}`,
            },
            body: JSON.stringify({
              fullName: fullName.trim(),
              mobile: `+91${cleanedPhone}`,
              email: cleanEmail,
              acceptTerms: true,
            }),
          })
          await finishLogin(data.session.access_token)
        } else {
          setEmailVerificationPending(true)
          setNotice('Verification link sent! Please check your email inbox to confirm your account.')
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.')
    } finally {
      setBusy(false)
    }
  }

  async function handleResendVerification() {
    const supabase = supabaseBrowser()
    if (!supabase || !email.trim()) return
    setBusy(true)
    setError('')
    try {
      const { error: resendErr } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim().toLowerCase(),
      })
      if (resendErr) throw resendErr
      setNotice('Verification email resent! Please check your inbox and spam folder.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend verification email.')
    } finally {
      setBusy(false)
    }
  }

  async function handleForgotPassword(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setNotice('')
    const supabase = supabaseBrowser()
    if (!supabase) return
    const cleanEmail = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter your registered email address.')
      return
    }
    setBusy(true)
    try {
      const redirectTo = `${window.location.origin}/auth/reset-password`
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo,
      })
      if (resetErr) throw resetErr
      setNotice('If the email matches an account, a password reset link is on its way.')
    } catch {
      setError('Unable to send reset email. Please try again later.')
    } finally {
      setBusy(false)
    }
  }

  async function handleAvatarUpload(file: File) {
    const supabase = supabaseBrowser()
    if (!supabase) return
    setAvatarUploading(true)
    setError('')
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) throw new Error('Please sign in first.')
      const ext = file.name.split('.').pop()?.toLowerCase() || 'webp'
      const path = `${session.user.id}/avatar-${Date.now()}.${ext}`
      const { error: upErr } = await supabase.storage
        .from('customer-avatars')
        .upload(path, file, { upsert: true })
      if (upErr) throw upErr
      const { data: pub } = supabase.storage.from('customer-avatars').getPublicUrl(path)
      setAvatarUrl(pub.publicUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Avatar upload failed.')
    } finally {
      setAvatarUploading(false)
    }
  }

  async function handleCompleteProfile(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    const cleaned = formatIndianPhone10(profilePhone10)
    if (!fullName.trim()) {
      setError('Full name is required.')
      return
    }
    if (!/^[6-9]\d{9}$/.test(cleaned)) {
      setError('Enter a valid 10-digit Indian mobile number starting with 6-9.')
      return
    }
    if (!termsAccepted) {
      setError('Please accept the Terms of Service and Privacy Policy to continue.')
      return
    }
    const supabase = supabaseBrowser()
    if (!supabase) return
    setBusy(true)
    try {
      let {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        const refreshed = await supabase.auth.refreshSession()
        session = refreshed.data.session
      }
      if (!session) {
        setStep('entry')
        throw new Error('Your session expired. Please sign in again.')
      }
      const res = await timedFetch('/api/customer/account', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          fullName: fullName.trim(),
          mobile: `+91${cleaned}`,
          email: profileEmail.trim() || undefined,
          avatarUrl,
          acceptTerms: true,
        }),
      })
      const data = (await res.json()) as { error?: string }
      if (!res.ok) throw new Error(data.error || 'Could not save profile.')

      setStep('success')
      setNotice('Profile saved! Welcome to RojFresh.')
      await onAuthenticated?.()
      window.setTimeout(() => {
        onClose()
      }, 650)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete profile.')
    } finally {
      setBusy(false)
    }
  }

  const transition = reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] as const }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="rf-login-backdrop-root"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rf-login-title"
          ref={dialogRef}
        >
          {/* Darkened overlay */}
          <motion.div
            className="rf-login-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Centered white modal card */}
          <motion.div
            className="rf-login-card"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 12 }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={transition}
            onClick={e => e.stopPropagation()}
          >
            {/* Top controls row (Back / Close) */}
            <div className="rf-login-topbar">
              {step === 'forgot' ? (
                <button
                  type="button"
                  className="rf-login-icon-btn"
                  aria-label="Back to sign in"
                  onClick={() => {
                    setStep('entry')
                    setError('')
                    setNotice('')
                  }}
                >
                  <ArrowLeft size={20} />
                </button>
              ) : (
                <span style={{ width: 36 }} aria-hidden="true" />
              )}

              <button
                type="button"
                className="rf-login-icon-btn"
                aria-label="Close login modal"
                onClick={onClose}
              >
                <X size={20} />
              </button>
            </div>

            {/* Brand header */}
            <div className="rf-login-brand">
              <div className="rf-login-logo-badge">
                <svg role="img" aria-label="RojFresh" style={{display: "block", width: 160, height: 33, opacity: 1, visibility: "visible"}} viewBox="0 0 258 52"><g transform="translate(0 3.904761904761905) scale(0.09523809523809523)" fillRule="evenodd"><path fill="#08377F" d="M1 2L246 2L269 6L287 12L316 28L336 45L336 47L347 58L359 76L363 86L366 89L375 113L381 146L381 173L377 199L364 235L362 236L355 251L345 263L345 265L341 268L341 270L323 288L321 288L309 299L289 310L288 312L266 321L266 323L326 384L326 386L345 404L345 406L373 433L373 435L397 458L400 463L247 463L244 458L236 451L236 449L229 443L229 441L215 427L215 425L200 410L200 408L185 393L185 391L178 385L172 376L165 370L159 361L152 355L152 353L150 353L148 357L112 461L1 461L10 434L31 394L45 374L48 372L48 370L53 366L53 364L76 341L78 341L82 336L104 321L127 310L155 302L194 298L221 293L238 287L260 275L281 257L281 255L288 249L298 234L309 209L314 180L311 153L302 133L286 116L266 105L246 100L87 100L87 230L64 262L38 309L38 312L32 322L18 357L1 413L1 2Z"/><path fill="#009FF3" d="M453 0L672 0L672 3L661 29L657 43L649 59L643 68L639 71L639 73L629 83L613 94L597 100L583 102L462 103L452 106L437 114L425 125L425 127L417 136L411 149L407 166L613 165L614 167L584 233L576 242L576 244L566 254L557 260L536 267L439 267L402 389L394 421L391 429L389 429L374 413L374 411L350 387L350 385L338 374L338 372L326 361L326 359L312 346L312 344L296 328L296 326L325 308L336 297L338 297L359 274L379 241L392 204L397 172L397 151L392 119L378 84L376 83L367 66L357 55L356 50L371 32L373 32L379 25L391 17L419 5L453 0ZM1 1L236 2L1 1ZM0 3L1 406L0 3ZM87 100L88 230L86 231L87 100ZM264 157L270 158L257 163L206 190L182 206L171 216L165 219L160 225L158 225L152 232L150 232L105 279L105 281L92 295L92 297L77 315L75 320L66 330L57 345L54 346L66 313L89 267L115 230L137 208L139 208L142 204L164 189L193 175L219 166L264 157ZM336 274L337 275L327 284L336 274ZM266 321L273 329L266 323L266 321ZM283 340L291 348L283 340ZM63 353L64 354L56 361L63 353ZM305 363L314 372L305 363ZM326 385L335 394L326 385ZM345 405L356 416L345 405ZM397 459L401 462L401 464L383 464L400 463L397 459ZM20 461L112 462L20 461ZM248 463L264 464L248 463Z"/></g><g fontFamily="Arial,Helvetica,sans-serif" fontWeight="700" fontSize="42" letterSpacing="-2.5"><text x="72" y="41" fill="#082F63">Roj<tspan fill="#008FE5">Fresh</tspan></text></g></svg>
              </div>
              <h2 id="rf-login-title">
                {step === 'success'
                  ? 'You’re signed in!'
                  : step === 'forgot'
                  ? 'Reset your password'
                  : step === 'complete_profile'
                  ? 'Complete your profile'
                  : emailMode === 'signup'
                  ? 'Create your account'
                  : 'Freshness delivered daily'}
              </h2>
              <p className="rf-login-subtitle">
                {step === 'success'
                  ? 'Returning you to RojFresh...'
                  : step === 'forgot'
                  ? 'Enter your email and we’ll send a secure reset link'
                  : step === 'complete_profile'
                  ? 'Add your contact details for smooth morning delivery'
                  : emailMode === 'signup'
                  ? 'Join RojFresh for fresh morning catch'
                  : 'Log in or Sign up'}
              </p>
            </div>

            {/* Alerts */}
            {error && (
              <div className="rf-login-alert rf-login-alert-error" role="alert">
                {error}
              </div>
            )}
            {notice && step !== 'success' && (
              <div className="rf-login-alert rf-login-alert-success" role="status">
                <CheckCircle2 size={16} />
                <span>{notice}</span>
              </div>
            )}

            <AnimatePresence mode="wait">
              {step === 'success' && (
                <motion.div
                  key="success"
                  className="rf-login-success-state"
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={transition}
                >
                  <div className="rf-login-success-circle">
                    <CheckCircle2 size={36} />
                  </div>
                  <p>{notice || 'Signed in successfully.'}</p>
                </motion.div>
              )}

              {step === 'entry' && (
                <motion.div
                  key="entry"
                  className="rf-login-body"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={transition}
                >
                  {/* Google OAuth button */}
                  <button
                    type="button"
                    className="rf-login-google-btn"
                    disabled={busy}
                    onClick={handleGoogleLogin}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span>{googleBusy ? 'Connecting to Google...' : 'Continue with Google'}</span>
                  </button>

                  <div className="rf-login-divider">
                    <span>or continue with email</span>
                  </div>

                  {/* Segmented toggle */}
                  <div className="rf-login-tabs" role="tablist" aria-label="Authentication mode">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={emailMode === 'signin'}
                      className={emailMode === 'signin' ? 'active' : ''}
                      onClick={() => {
                        setEmailMode('signin')
                        setError('')
                        setNotice('')
                      }}
                    >
                      {<LocalizedText>{"Sign In"}</LocalizedText>}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={emailMode === 'signup'}
                      className={emailMode === 'signup' ? 'active' : ''}
                      onClick={() => {
                        setEmailMode('signup')
                        setError('')
                        setNotice('')
                      }}
                    >
                      {<LocalizedText>{"Register"}</LocalizedText>}
                    </button>
                  </div>

                  <form className="rf-login-form" onSubmit={handleEmailSubmit}>
                    {emailMode === 'signup' && (
                      <>
                        <label className="rf-login-field">
                          <span>{<LocalizedText>{"Full Name"}</LocalizedText>}</span>
                          <input
                            required
                            autoComplete="name"
                            placeholder="e.g. Ananya Chatterjee"
                            value={fullName}
                            onChange={e => setFullName(e.target.value)}
                          />
                        </label>
                        <label className="rf-login-field">
                          <span>{<LocalizedText>{"Mobile Number"}</LocalizedText>}</span>
                          <div className="rf-login-phone-wrap">
                            <span className="rf-login-phone-prefix">+91</span>
                            <input
                              required
                              type="tel"
                              inputMode="numeric"
                              placeholder="Enter mobile number"
                              maxLength={10}
                              value={phone10}
                              onChange={e => setPhone10(formatIndianPhone10(e.target.value))}
                            />
                          </div>
                        </label>
                      </>
                    )}

                    <label className="rf-login-field">
                      <span>{<LocalizedText>{"Email Address"}</LocalizedText>}</span>
                      <input
                        required
                        type="email"
                        autoComplete="email"
                        placeholder="you@example.com"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                      />
                    </label>

                    <label className="rf-login-field">
                      <span>{<LocalizedText>{"Password"}</LocalizedText>}</span>
                      <div className="rf-login-password-wrap">
                        <input
                          required
                          type={showPassword ? 'text' : 'password'}
                          minLength={6}
                          autoComplete={emailMode === 'signin' ? 'current-password' : 'new-password'}
                          placeholder={emailMode === 'signin' ? 'Enter your password' : 'Minimum 6 characters'}
                          value={password}
                          onChange={e => setPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          className="rf-login-eye-btn"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          onClick={() => setShowPassword(!showPassword)}
                        >
                          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </label>

                    {emailMode === 'signup' && (
                      <label className="rf-login-check">
                        <input
                          type="checkbox"
                          checked={termsAccepted}
                          onChange={e => setTermsAccepted(e.target.checked)}
                        />
                        <span>
                          I agree to the{' '}
                          <a href="/policies/terms" target="_blank" rel="noopener noreferrer">
                            {<LocalizedText>{"Terms of Service"}</LocalizedText>}
                          </a>{' '}
                          and{' '}
                          <a href="/policies/privacy" target="_blank" rel="noopener noreferrer">
                            {<LocalizedText>{"Privacy Policy"}</LocalizedText>}
                          </a>
                          .
                        </span>
                      </label>
                    )}

                    {emailMode === 'signin' && (
                      <div className="rf-login-forgot-row">
                        <button
                          type="button"
                          className="rf-login-text-btn"
                          onClick={() => {
                            setStep('forgot')
                            setError('')
                            setNotice('')
                          }}
                        >
                          {<LocalizedText>{"Forgot password?"}</LocalizedText>}
                        </button>
                      </div>
                    )}

                    <button type="submit" className="rf-login-submit-btn" disabled={busy}>
                      {busy ? (
                        <ButtonLoader />
                      ) : emailMode === 'signin' ? (
                        'Sign In'
                      ) : (
                        'Create Account'
                      )}
                    </button>

                    {emailVerificationPending && (
                      <button
                        type="button"
                        className="rf-login-secondary-btn"
                        disabled={busy}
                        onClick={handleResendVerification}
                      >
                        <RefreshCw size={15} /> {<LocalizedText>{"Resend Verification Email"}</LocalizedText>}
                      </button>
                    )}
                  </form>

                  <p className="rf-login-footer-note">
                    By continuing, you agree to our{' '}
                    <a href="/policies/terms" target="_blank" rel="noopener noreferrer">
                      Terms of service
                    </a>{' '}
                    &amp;{' '}
                    <a href="/policies/privacy" target="_blank" rel="noopener noreferrer">
                      Privacy policy
                    </a>
                  </p>
                  <p className="rf-login-security-note">
                    <ShieldCheck size={14} /> {<LocalizedText>{"Secured by Supabase Auth"}</LocalizedText>}
                  </p>
                </motion.div>
              )}

              {step === 'forgot' && (
                <motion.form
                  key="forgot"
                  className="rf-login-form"
                  onSubmit={handleForgotPassword}
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={transition}
                >
                  <label className="rf-login-field">
                    <span>{<LocalizedText>{"Registered Email Address"}</LocalizedText>}</span>
                    <input
                      required
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                    />
                  </label>
                  <button type="submit" className="rf-login-submit-btn" disabled={busy}>
                    <BusyLabel busy={busy}>{<LocalizedText>{"Send Reset Link"}</LocalizedText>}</BusyLabel>
                  </button>
                  <button
                    type="button"
                    className="rf-login-text-btn"
                    style={{ justifySelf: 'center', marginTop: 4 }}
                    onClick={() => {
                      setStep('entry')
                      setError('')
                      setNotice('')
                    }}
                  >
                    <Mail size={14} /> {<LocalizedText>{"Back to Sign In"}</LocalizedText>}
                  </button>
                </motion.form>
              )}

              {step === 'complete_profile' && (
                <motion.form
                  key="complete"
                  className="rf-login-form"
                  onSubmit={handleCompleteProfile}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={transition}
                >
                  <div className="rf-login-avatar-row">
                    <div className="rf-login-avatar-preview">
                      {avatarUrl ? (
                        <StoreImage src={avatarUrl} alt="Profile preview" />
                      ) : (
                        <UserRound size={24} />
                      )}
                    </div>
                    <label className="rf-login-secondary-btn" style={{ width: 'auto', cursor: 'pointer' }}>
                      <Camera size={15} />
                      {avatarUploading ? <UploadProgress /> : 'Add Photo'}
                      <input
                        type="file"
                        disabled={avatarUploading}
                        accept="image/*"
                        hidden
                        onChange={e => {
                          const f = e.target.files?.[0]
                          if (f) void handleAvatarUpload(f)
                        }}
                      />
                    </label>
                  </div>

                  <label className="rf-login-field">
                    <span>{<LocalizedText>{"Full Name *"}</LocalizedText>}</span>
                    <input
                      required
                      autoComplete="name"
                      placeholder="e.g. Subhankar Roy"
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                    />
                  </label>

                  <label className="rf-login-field">
                    <span>{<LocalizedText>{"Mobile Number (+91) *"}</LocalizedText>}</span>
                    <div className="rf-login-phone-wrap">
                      <span className="rf-login-phone-prefix">+91</span>
                      <input
                        required
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        placeholder="Enter 10-digit number"
                        value={profilePhone10}
                        onChange={e => setProfilePhone10(formatIndianPhone10(e.target.value))}
                      />
                    </div>
                  </label>

                  <label className="rf-login-field">
                    <span>{<LocalizedText>{"Email Address"}</LocalizedText>}</span>
                    <input
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={profileEmail}
                      onChange={e => setProfileEmail(e.target.value)}
                    />
                  </label>

                  <label className="rf-login-check">
                    <input
                      type="checkbox"
                      required
                      checked={termsAccepted}
                      onChange={e => setTermsAccepted(e.target.checked)}
                    />
                    <span>
                      I accept the{' '}
                      <a href="/policies/terms" target="_blank" rel="noopener noreferrer">
                        {<LocalizedText>{"Terms of Service"}</LocalizedText>}
                      </a>{' '}
                      and{' '}
                      <a href="/policies/privacy" target="_blank" rel="noopener noreferrer">
                        {<LocalizedText>{"Privacy Policy"}</LocalizedText>}
                      </a>
                      .
                    </span>
                  </label>

                  <button
                    type="submit"
                    className="rf-login-submit-btn"
                    disabled={busy || avatarUploading}
                  >
                    <Sparkles size={16} /> <BusyLabel busy={busy}>{<LocalizedText>{"Save & Continue"}</LocalizedText>}</BusyLabel>
                  </button>
                </motion.form>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
