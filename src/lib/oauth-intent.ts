import { sanitizeRedirectPath } from './auth-utils.ts'

const key = 'rojfresh:google-oauth-intent'
const lifetime = 10 * 60 * 1000

export function rememberGoogleLogin(next: string) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ next: sanitizeRedirectPath(next), created: Date.now() }))
  } catch {}
}

export function clearGoogleLogin() {
  try { sessionStorage.removeItem(key) } catch {}
}

// Supabase can fall back to its Site URL when redirectTo is not allowlisted.
// Forward only a code associated with a recently initiated Google login.
// The callback still verifies the PKCE code and the authenticated identity.
export function googleCallbackForFallback(url: URL): string | null {
  // The early homepage instrumentation can move a Site URL code into
  // the fragment before the recovery component loads.
  const fragment = new URLSearchParams(url.hash.slice(1))
  const params = url.hash ? fragment : url.searchParams
  const code = params.get('code')
  if (!code || [url.searchParams, fragment].some(p =>
    p.has('type') || p.has('error') || p.has('error_code') || p.has('token_hash') || p.has('access_token')
  )) return null
  if (url.hash && [...fragment.keys()].some(key => key !== 'code' && key !== 'sb_flow_id')) return null
  try {
    const stored = sessionStorage.getItem(key)
    if (!stored) return null
    const intent = JSON.parse(stored) as { next?: string; created?: number }
    clearGoogleLogin()
    if (!Number.isFinite(intent.created) || Date.now() - intent.created! > lifetime ||
        Date.now() < intent.created!) return null
    const target = new URL('/auth/callback', url.origin)
    target.searchParams.set('code', code)
    target.searchParams.set('next', sanitizeRedirectPath(intent.next))
    const flow = params.get('sb_flow_id')
    if (flow) target.searchParams.set('sb_flow_id', flow)
    return target.toString()
  } catch {
    clearGoogleLogin()
    return null
  }
}
