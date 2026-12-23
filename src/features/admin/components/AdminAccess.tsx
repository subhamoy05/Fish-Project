'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { timedFetch } from '@/lib/timed-fetch'
import { BusyLabel } from '@/components/loading'
import { type FormEvent, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase/client'

export function AdminAccess() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const supabase = supabaseBrowser()
    if (!supabase) return setMessage('Sign-in is unavailable.')
    setBusy(true)
    setMessage('')
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (error) return setMessage('Sign-in failed. Check your credentials.')
      const response = await timedFetch('/api/admin/session', { method: 'POST' })
      if (!response.ok) {
        await supabase.auth.signOut({ scope: 'local' })
        return setMessage('This account could not be authorized for administration.')
      }
      window.location.replace('/admin')
    } catch {
      setMessage('Could not verify access. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="wrap page"><div className="form-card" style={{ maxWidth:520, marginInline:'auto' }}><span className="eyebrow">Authorized staff only</span><h1>Admin sign in</h1><p>Use credentials provisioned by a Super Admin. Public admin registration is disabled.</p><form className="checkout-form" onSubmit={submit}><label className="field">Admin email<input required type="email" autoComplete="username" suppressHydrationWarning value={email} onChange={event=>setEmail(event.target.value)}/></label><label className="field">{<LocalizedText>{"Password"}</LocalizedText>}<input required type="password" autoComplete="current-password" suppressHydrationWarning value={password} onChange={event=>setPassword(event.target.value)}/></label>{message && <p className="notice" role="alert">{message}</p>}<button className="btn primary" disabled={busy}><BusyLabel busy={busy}>Sign in</BusyLabel></button></form><a className="block mt-4 text-primary font-semibold" href="/reset-password?admin=1&request=1">{<LocalizedText>{"Forgot password?"}</LocalizedText>}</a></div></section>
}
