import { createClient } from '@supabase/supabase-js'

export function deletionOAuthClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) throw new Error('Authentication is unavailable.')
  return createClient(url, key, { auth: {
    storage: window.sessionStorage, storageKey: 'rojfresh-delete-oauth',
    flowType: 'pkce', persistSession: true, autoRefreshToken: false, detectSessionInUrl: false,
  } })
}
