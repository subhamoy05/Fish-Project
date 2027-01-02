'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { StoreImage } from '@/components/shared/StoreImage'
import { timedFetch } from '@/lib/timed-fetch'
import { ButtonLoader, UploadProgress, BusyLabel, AuthLoader } from '@/components/loading'
import { useEffect, useEffectEvent, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Fish,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react'
import { supabaseBrowser } from '../../lib/supabase-browser'
import { clearGoogleLogin, rememberGoogleLogin } from '@/lib/oauth-intent'
import { formatIndianPhone10, sanitizeRedirectPath } from '../../lib/auth-utils'
import { Link } from '../shared/Link'

type AuthStep = 'entry' | 'forgot' | 'complete_profile'

export function CustomerAuthFlow({
  initialMode = 'signin',
  onAuthenticated,
  compact = false,
}: {
  initialMode?: 'signin' | 'signup'
  onAuthenticated?: () => Promise<void> | void
  compact?: boolean
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const reducedMotion = useReducedMotion()

  const rawNext = searchParams.get('next')
  const candidate = sanitizeRedirectPath(rawNext, '/')
  const safeNext = /^\/(checkout|shop|account|cart|orders|order\/[\w-]+|product\/[\w-]+|admin\/[\w-]+|delivery\/dashboard|super-admin\/dashboard|workspaces)?([?#].*)?$/.test(candidate)?candidate:'/'
  const urlError = searchParams.get('error')
  const forceComplete = searchParams.get('complete') === '1'

  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>(
    initialMode === 'signup' ? 'signup' : 'signin'
  )
  const [step, setStep] = useState<AuthStep>(
    forceComplete ? 'complete_profile' : 'entry'
  )

  // Email / password state
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [emailVerificationPending, setEmailVerificationPending] = useState(false)

  // Profile & delivery address completion state
  const [fullName, setFullName] = useState('')
  const [phone10, setPhone10] = useState('')
  const [profilePhone10, setProfilePhone10] = useState('')
  const [profileEmail, setProfileEmail] = useState('')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [termsAccepted, setTermsAccepted] = useState(false)

  // Optional initial delivery address during onboarding
  const [addrHouse, setAddrHouse] = useState('')
  const [addrStreet, setAddrStreet] = useState('')
  const [addrLocality, setAddrLocality] = useState('Agarpara')
  const [addrPin, setAddrPin] = useState('700109')

  // Feedback state
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(urlError ?? '')
  const [notice, setNotice] = useState('')

  // Check if already logged in and whether profile is complete
  const notifyAuthenticated = useEffectEvent(() => onAuthenticated?.())
  useEffect(() => {
    const supabase = supabaseBrowser()
    if (!supabase) return
    let active = true
    void (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session || !active) {
        if (active && forceComplete) {
          setStep('entry')
        }
        return
      }
      const res = await timedFetch('/api/customer/account?next='+encodeURIComponent(safeNext), {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (!active) return
      if(!res.ok) return setError('Account unavailable. Reload to retry.')
      const data = await res.json()
      if(data.destination?.startsWith('/admin/') || data.destination?.startsWith('/super-admin/') || data.destination?.startsWith('/delivery/') || data.destination === '/workspaces') return window.location.replace(data.destination)
        if (data.profile?.status === 'suspended') {
        await supabase.auth.signOut()
        setError('Your account has been suspended. Please contact support.')
        return
      }
      const needsCompletion =
        !data.profile?.full_name?.trim() || !data.profile?.mobile_e164?.trim()
      if (needsCompletion) {
        setFullName(data.profile?.full_name ?? '')
        setProfilePhone10(formatIndianPhone10(data.profile?.mobile_e164 ?? session.user.phone ?? ''))
        setProfileEmail(data.profile?.email ?? session.user.email ?? '')
        setAvatarUrl(data.profile?.avatar_url ?? null)
        setStep('complete_profile')
      } else if (forceComplete || !compact) {
        await notifyAuthenticated()
        router.replace(data.destination)
      }
    })().catch(() => {
      if (active) setError('Account unavailable. Reload to retry.')
    })
    return () => {
      active = false
    }
  }, [compact, forceComplete, initialMode, router, safeNext])

  async function finishLogin(accessToken?: string) {
    const supabase = supabaseBrowser()
    const token =
      accessToken ?? (supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined)
    if (token) {
      const res = await timedFetch('/api/customer/account?next='+encodeURIComponent(safeNext), {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) return setError('Account unavailable. Reload to retry.')
      if (res.ok) {
        const data = await res.json()
        if(data.destination?.startsWith('/admin/') || data.destination?.startsWith('/super-admin/') || data.destination?.startsWith('/delivery/') || data.destination === '/workspaces') return window.location.replace(data.destination)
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
    }
    await onAuthenticated?.()
    router.push(/^\/(admin|delivery|super-admin|login|register|auth|api)/.test(safeNext)?'/':safeNext)
  }

  const [google,setGoogle] = useState(false)
  async function handleGoogleLogin() {
    setError('')
    const supabase = supabaseBrowser()
    if (!supabase) {
      setError('Authentication is not configured.')
      return
    }
    setGoogle(true)
    setBusy(true)
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`
      rememberGoogleLogin(safeNext)
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      })
      if (oauthErr) throw oauthErr
    } catch (err) {
      clearGoogleLogin()
      setError(err instanceof Error ? err.message : 'Google sign-in failed.')
    } finally {
      setGoogle(false)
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
    setBusy(true)
    try {
      if (emailMode === 'signin') {
        const { data, error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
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
          email: email.trim().toLowerCase(),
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
              email: email.trim().toLowerCase(),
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
    setBusy(true)
    try {
      const redirectTo = `${window.location.origin}/reset-password`
      clearGoogleLogin()
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo,
      })
      if (resetErr) throw resetErr
      setNotice('If the email matches an account, a reset link is on its way. Open it in this browser.')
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
        throw new Error('Your session expired. Please sign in again to complete your profile.')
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

      // Save optional initial delivery address if provided
      if (addrHouse.trim() && addrStreet.trim() && /^\d{6}$/.test(addrPin.trim())) {
        await timedFetch('/api/customer/addresses', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            label: 'Home',
            houseNo: addrHouse.trim(),
            street: addrStreet.trim(),
            locality: addrLocality.trim() || 'Agarpara',
            pin: addrPin.trim(),
            isDefault: true,
          }),
        }).catch(() => null)
      }

      await onAuthenticated?.()
      router.push(/^\/(admin|delivery|super-admin|login|register|auth|api)/.test(safeNext)?'/':safeNext)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete profile.')
    } finally {
      setBusy(false)
    }
  }

  const transition = reducedMotion ? { duration: 0 } : { duration: 0.2 }

  const formContent = (
    <div className="auth-panel">
      <div className="auth-panel-head">
        <span className="eyebrow">
          <Fish size={15} /> RojFresh Account
        </span>
        <h1>
          {step === 'forgot'
            ? 'Reset your password'
            : step === 'complete_profile'
            ? 'Complete your profile'
            : emailMode === 'signup'
            ? 'Create your account'
            : 'Welcome back'}
        </h1>
        <p>
          {step === 'complete_profile'
            ? 'Add your contact details so our morning delivery team can reach you.'
            : 'Sign in with Google or Email for faster checkout, saved delivery addresses, and order status updates.'}
        </p>
      </div>

      {error && (
        <p className="notice auth-alert" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice auth-success" role="status">
          <CheckCircle2 size={16} /> {notice}
        </p>
      )}

      <AnimatePresence mode="wait">
        {step === 'entry' && (
          <motion.div
            key="entry"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={transition}
            style={{ display: 'grid', gap: 14 }}
          >
            <button
              type="button"
              className="btn primary full google-btn"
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
              {google ? <AuthLoader /> : 'Continue with Google'}
            </button>

            <div className="auth-divider">
              <span>or use email &amp; password</span>
            </div>

            <form className="auth-form" onSubmit={handleEmailSubmit}>
              <div className="pills" style={{ marginBottom: 4 }}>
                <button
                  type="button"
                  className={emailMode === 'signin' ? 'selected' : ''}
                  onClick={() => {
                    setEmailMode('signin')
                    setError('')
                  }}
                >
                  {<LocalizedText>{"Sign In"}</LocalizedText>}
                </button>
                <button
                  type="button"
                  className={emailMode === 'signup' ? 'selected' : ''}
                  onClick={() => {
                    setEmailMode('signup')
                    setError('')
                  }}
                >
                  {<LocalizedText>{"Register"}</LocalizedText>}
                </button>
              </div>

              {emailMode === 'signup' && (
                <>
                  <label className="field">
                    {<LocalizedText>{"Full Name *"}</LocalizedText>}
                    <input
                      required
                      autoComplete="name"
                      placeholder="e.g. Ananya Chatterjee"
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    Indian Mobile Number (+91) *
                    <div className="phone-input-group">
                      <span className="phone-prefix">+91</span>
                      <input
                        required
                        type="tel"
                        inputMode="numeric"
                        placeholder="98765 43210"
                        maxLength={10}
                        value={phone10}
                        onChange={e => setPhone10(formatIndianPhone10(e.target.value))}
                      />
                    </div>
                  </label>
                </>
              )}

              <label className="field">
                Email Address *
                <input
                  required
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                />
              </label>

              <label className="field">
                Password *
                <div className="password-input-wrap">
                  <input
                    required
                    type={showPassword ? 'text' : 'password'}
                    minLength={6}
                    autoComplete={emailMode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="icon"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>

              {emailMode === 'signup' && (
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={e => setTermsAccepted(e.target.checked)}
                  />
                  <span>
                    I agree to the RojFresh <a className="underline" href="/policies/terms" target="_blank" rel="noopener noreferrer">{<LocalizedText>{"Terms and Conditions"}</LocalizedText>}</a> and <a className="underline" href="/policies/privacy" target="_blank" rel="noopener noreferrer">{<LocalizedText>{"Privacy Policy"}</LocalizedText>}</a>.
                  </span>
                </label>
              )}

              {emailMode === 'signin' && (
                <div className="auth-row-between">
                  <button
                    type="button"
                    className="text-link"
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

              <button className="btn secondary full auth-submit" disabled={busy}>
                <Mail size={16} />{' '}
                {busy
                  ? <ButtonLoader />
                  : emailMode === 'signin'
                  ? 'Sign In with Email'
                  : 'Create Account'}
              </button>

              {emailVerificationPending && (
                <button
                  type="button"
                  className="btn secondary full"
                  disabled={busy}
                  onClick={handleResendVerification}
                >
                  <RefreshCw size={15} /> {<LocalizedText>{"Resend Verification Email"}</LocalizedText>}
                </button>
              )}
            </form>

            <p className="auth-trust-note">
              <ShieldCheck size={15} /> Secured by Supabase Auth · Never shared with third parties
            </p>
          </motion.div>
        )}

        {step === 'forgot' && (
          <motion.form
            key="forgot"
            className="auth-form"
            onSubmit={handleForgotPassword}
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={transition}
          >
            <label className="field">
              {<LocalizedText>{"Registered Email Address"}</LocalizedText>}
              <input
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
              />
            </label>
            <button className="btn primary full auth-submit" disabled={busy}>
              <BusyLabel busy={busy}>Send Password Reset Link</BusyLabel>
            </button>
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setStep('entry')
                setError('')
              }}
            >
              <ArrowLeft size={14} /> Back to sign in
            </button>
          </motion.form>
        )}

        {step === 'complete_profile' && (
          <motion.form
            key="complete"
            className="auth-form"
            onSubmit={handleCompleteProfile}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={transition}
          >
            <div className="avatar-upload-row">
              <div className="avatar-preview">
                {avatarUrl ? (
                  <StoreImage src={avatarUrl} alt="Profile preview" />
                ) : (
                  <UserRound size={26} />
                )}
              </div>
              <label className="btn secondary">
                <Camera size={15} />
                {avatarUploading ? <UploadProgress /> : 'Add Photo (Optional)'}
                <input
                  type="file" disabled={avatarUploading}
                  accept="image/*"
                  hidden
                  onChange={e => {
                    const f = e.target.files?.[0]
                    if (f) void handleAvatarUpload(f)
                  }}
                />
              </label>
            </div>

            <label className="field">
              {<LocalizedText>{"Full Name *"}</LocalizedText>}
              <input
                required
                autoComplete="name"
                placeholder="e.g. Subhankar Roy"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
              />
            </label>

            <label className="field">
              Indian Mobile Number (+91) *
              <div className="phone-input-group">
                <span className="phone-prefix">+91</span>
                <input
                  required
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="98765 43210"
                  value={profilePhone10}
                  onChange={e => setProfilePhone10(formatIndianPhone10(e.target.value))}
                />
              </div>
            </label>

            <label className="field">
              Email Address (Optional)
              <input
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                suppressHydrationWarning
                value={profileEmail}
                onChange={e => setProfileEmail(e.target.value)}
              />
            </label>

            <div className="address-two-col">
              <label className="field">
                House / Flat No (Optional)
                <input
                  placeholder="e.g. 12B"
                  value={addrHouse}
                  onChange={e => setAddrHouse(e.target.value)}
                />
              </label>
              <label className="field">
                PIN Code
                <input
                  maxLength={6}
                  inputMode="numeric"
                  value={addrPin}
                  onChange={e => setAddrPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </label>
            </div>

            <div className="address-two-col">
              <label className="field">
                Street / Road (Optional)
                <input
                  placeholder="e.g. B.T. Road"
                  value={addrStreet}
                  onChange={e => setAddrStreet(e.target.value)}
                />
              </label>
              <label className="field">
                Locality
                <input
                  placeholder="Agarpara / Sodepur"
                  value={addrLocality}
                  onChange={e => setAddrLocality(e.target.value)}
                />
              </label>
            </div>

            <label className="check-row">
              <input
                type="checkbox"
                required
                checked={termsAccepted}
                onChange={e => setTermsAccepted(e.target.checked)}
              />
              <span>
                I accept the RojFresh <a className="underline" href="/policies/terms" target="_blank" rel="noopener noreferrer">{<LocalizedText>{"Terms and Conditions"}</LocalizedText>}</a> and <a className="underline" href="/policies/privacy" target="_blank" rel="noopener noreferrer">{<LocalizedText>{"Privacy Policy"}</LocalizedText>}</a>.
              </span>
            </label>

            <button className="btn primary full auth-submit" disabled={busy || avatarUploading}>
              <Sparkles size={16} /> <BusyLabel busy={busy}>{<LocalizedText>{"Save & Continue"}</LocalizedText>}</BusyLabel>
            </button>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  )

  if (compact) {
    return formContent
  }

  return (
    <section className="wrap auth-page">
      <div className="auth-split">
        <div className="auth-visual">
          <StoreImage
            width={960} height={720} sizes="50vw" src="/fish/market.webp"
            alt="Fresh morning catch on crushed ice at the Kolkata fish market"
          />
          <div className="auth-visual-caption">
            <span className="hero-kicker">
              <span /> Order Today · Fresh Tomorrow
            </span>
            <h2>Caught at dawn. Cleaned to order. Delivered by morning.</h2>
            <p>
              Serving Agarpara, Sodepur, Kamarhati, and Belghoria with daily sourced river &amp; sea fish.
            </p>
            <div className="auth-visual-meta">
              <span>
                <Lock size={14} /> Google OAuth &amp; Email Sign-In
              </span>
              <Link to="/shop" className="text-link">
                Browse Catch First <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </div>
        <div className="auth-card-wrap">{formContent}</div>
      </div>
    </section>
  )
}
