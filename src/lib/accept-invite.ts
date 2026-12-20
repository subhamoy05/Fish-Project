import type { SupabaseClient } from '@supabase/supabase-js'

type Auth = SupabaseClient['auth']
type Account = { id: string; email: string; role: string; destination: string }
const consumed =
  'This invitation has expired or was already accepted. Sign in or request a password reset.'
const invalid =
  'Invalid invitation. Open the newest email or ask your administrator to resend it.'
const switched =
  'Another account is signed in. Open the invitation in a private browser, or sign out and request a reset for the invited email.'
const missing =
  'Invitation session unavailable. Request a password reset to continue.'

async function account(token: string): Promise<Account> {
  const response = await fetch('/api/auth/invite', {
    cache: 'no-store',
    headers: { Authorization: 'Bearer ' + token },
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error || missing)
  return data
}

export async function openInvitation(
  auth: Auth,
  browser: Auth,
  url: URL,
  lookup = account,
) {
  const hash = new URLSearchParams(url.hash.slice(1))
  const get = (key: string) => hash.get(key) || url.searchParams.get(key)
  if (get('error_code') === 'otp_expired') throw Error(consumed)
  if (get('error') || get('error_code') || get('type') !== 'invite')
    throw Error(invalid)
  const token_hash = get('token_hash')
  const access_token = hash.get('access_token'),
    refresh_token = hash.get('refresh_token')
  if (!token_hash && (!access_token || !refresh_token)) throw Error(missing)
  const result = token_hash
    ? await auth.verifyOtp({ type: 'invite', token_hash })
    : await auth.setSession({
        access_token: access_token!,
        refresh_token: refresh_token!,
      })
  if (
    result.error?.status === 0 ||
    result.error?.name === 'AuthRetryableFetchError'
  )
    throw Error('Network unavailable. Check your connection and retry.')
  if (result.error?.code === 'otp_expired') throw Error(consumed)
  if (result.error || !result.data.session) throw Error(invalid)
  const session = result.data.session
  const id = session.user.id
  async function check() {
    const current = await browser.getSession()
    if (current.error) throw Error(missing)
    if (current.data.session && current.data.session.user.id !== id)
      throw Error(switched)
    const verified = await auth.getUser(session.access_token)
    if (verified.error || verified.data.user?.id !== id) throw Error(missing)
    const info = await lookup(session.access_token)
    if (
      info.id !== id ||
      info.email.toLowerCase() !== verified.data.user.email?.toLowerCase()
    )
      throw Error(switched)
    return info
  }
  const info = await check()
  let updated = false
  return {
    info,
    async activate(password: string, confirm: string) {
      if (password !== confirm) throw Error('Passwords do not match.')
      if (password.length < 8) throw Error('Use at least 8 characters.')
      await check()
      if (!updated) {
        const change = await auth.updateUser({ password })
        if (change.error?.code === 'same_password')
          throw Error(
            'This password is already set. Sign in or choose a different password.',
          )
        if (change.error?.code === 'weak_password')
          throw Error('Use a stronger password.')
        if (change.error || change.data.user?.id !== id)
          throw Error(
            'Password update could not be confirmed. Retry or request a password reset.',
          )
        updated = true
      }
      await check()
      const saved = await browser.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      })
      if (saved.error || saved.data.session?.user.id !== id)
        throw Error('Password saved. Sign in to continue.')
      const persisted = await browser.getSession()
      if (persisted.data.session?.user.id !== id)
        throw Error('Password saved. Sign in to continue.')
      const latest = await lookup(persisted.data.session.access_token)
      if (latest.id !== id) throw Error(switched)
      return latest.destination
    },
  }
}
