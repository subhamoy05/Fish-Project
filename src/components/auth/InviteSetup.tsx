'use client'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { createClient } from '@supabase/supabase-js'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { openInvitation } from '@/lib/accept-invite'

async function start(url: URL) {
  const browser = supabaseBrowser()
  if (!browser)
    throw Error('Authentication is unavailable. Contact the administrator.')
  // Isolate the invitation from storefront cookies until activation succeeds.
  const isolated = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: {
        storageKey: 'rojfresh-setup',
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  )
  return openInvitation(isolated.auth, browser.auth, url)
}
function explain(error: unknown) {
  return error instanceof Error && !(error instanceof TypeError)
    ? error.message
    : 'Connection failed. Check your network and try again.'
}
export default function InviteSetup() {
  const pending = useRef<ReturnType<typeof start> | null>(null)
  const [setup, setSetup] = useState<Awaited<ReturnType<typeof start>>>()
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [visible, show] = useState(false),
    [password, setPassword] = useState('')
  useEffect(() => {
    if (!pending.current) {
      const link = new URL(location.href)
      history.replaceState(history.state, '', '/auth/accept-invite')
      pending.current = start(link)
    }
    let mounted = true
    pending.current
      .then((value) => {
        if (mounted) setSetup(value)
      })
      .catch((e) => {
        if (mounted) setError(explain(e))
      })
    return () => {
      mounted = false
    }
  }, [])
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!setup || busy) return
    setBusy(true)
    setError('')
    try {
      const confirm = String(new FormData(e.currentTarget).get('confirm'))
      const destination = await setup.activate(password, confirm)
      setPassword('')
      location.replace(destination)
    } catch (err) {
      setError(explain(err))
      setBusy(false)
    }
  }
  const strength =
    password.length < 8
      ? 1
      : password.length >= 12 && /[^a-zA-Z]/.test(password)
        ? 3
        : 2
  return (
    <main className="min-h-dvh bg-page grid place-items-center px-4 py-8">
      <section className="w-full min-w-0 max-w-md rounded-3xl bg-white p-6 sm:p-9 shadow-lg grid gap-5">
        <Image
          src="/rojfresh.svg"
          width={148}
          height={44}
          alt="RojFresh"
          priority
        />
        <h1 className="text-3xl font-bold text-primary">Welcome to RojFresh</h1>
        {!setup && !error && <p role="status">Verifying your invitation…</p>}
        {setup && (
          <form className="grid gap-4" onSubmit={submit}>
            <label className="field">
              Invited email
              <input type="email" value={setup.info.email} readOnly />
            </label>
            <label className="field">
              Assigned role
              <input
                readOnly
                value={setup.info.role.replaceAll('_', ' ')}
                className="capitalize"
              />
            </label>
            <label className="field">
              Create Password
              <input
                required
                minLength={8}
                type={visible ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <div className="text-sm" aria-live="polite">
              {password
                ? 'Strength · ' + ['', 'Weak', 'Fair', 'Strong'][strength]
                : 'Use at least 8 characters.'}
              <meter
                className="block w-full"
                min={0}
                max={3}
                value={password ? strength : 0}
                aria-label="Password strength"
              />
            </div>
            <label className="field">
              Confirm Password
              <input
                required
                minLength={8}
                name="confirm"
                type={visible ? 'text' : 'password'}
                autoComplete="new-password"
              />
            </label>
            <button
              type="button"
              aria-pressed={visible}
              className="justify-self-start font-semibold text-primary"
              onClick={() => show(!visible)}
            >
              {visible ? 'Hide' : 'Show'} passwords
            </button>
            <button className="btn primary" disabled={busy}>
              {busy ? 'Activating…' : 'Activate Account'}
            </button>
          </form>
        )}
        {error && (
          <>
            <p role="alert" className="text-red-700">
              {error}
            </p>
            <p>
              Already opened the link without creating a password? Request a
              reset using your invited email. For an unconfirmed address, ask
              your administrator to resend the invitation.
            </p>
            <Link className="btn primary" href="/reset-password?request=1">
              Request password reset
            </Link>
            <Link className="underline text-primary" href="/login">
              Sign in
            </Link>
          </>
        )}
      </section>
    </main>
  )
}
