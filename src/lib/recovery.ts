import type { SupabaseClient } from '@supabase/supabase-js'

export function recoveryUrl(admin = false) {
  return window.location.origin + '/reset-password' + (admin ? '?admin=1' : '')
}

export async function establishRecovery(auth: SupabaseClient['auth'], url: URL) {
  const hash = new URLSearchParams(url.hash.slice(1))
  const params = url.searchParams
  if ([hash, params].some(p => p.has('error') || p.has('error_code'))) return null
  const code = params.get('code') || hash.get('code')
  let token: string | undefined
  const token_hash=hash.get('token_hash') || params.get('token_hash')
  if(token_hash && (hash.get('type') || params.get('type'))==='recovery'){
    const result=await auth.verifyOtp({type:'recovery',token_hash})
    token=result.data.session?.access_token
    if(result.error || !token) return null
  } else if (code) {
    // Only a verifier created by resetPasswordForEmail emits recovery.
    let recoveryToken: string | undefined
    const { data } = auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') recoveryToken = session?.access_token
    })
    try {
      const flowId = params.get('sb_flow_id') || hash.get('sb_flow_id')
      const result = await auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined)
      token = result.data.session?.access_token
      if (result.error || !token || token !== recoveryToken) return null
    } finally {
      data.subscription.unsubscribe()
    }
  } else {
    // Dashboard sends implicit links even when the SSR client uses PKCE.
    const access_token = hash.get('access_token')
    const refresh_token = hash.get('refresh_token')
    if (hash.get('type') !== 'recovery' || !access_token || !refresh_token) return null
    if (!(await auth.getUser(access_token)).data.user) return null
    const result = await auth.setSession({ access_token, refresh_token })
    if (result.error || result.data.session?.access_token !== access_token) return null
    token = access_token
  }
  // Keep the binding in memory only. Never accept a previous login or another tab's session.
  const matches = async () => {
    if ((await auth.getSession()).data.session?.access_token !== token) return false
    return Boolean((await auth.getUser(token)).data.user)
  }
  return await matches() ? matches : null
}
