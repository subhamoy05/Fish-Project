import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { sanitizeRedirectPath } from '../../../lib/auth-utils'
import { createSupabaseAdmin, getSupabaseEnv } from '../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const next = sanitizeRedirectPath(requestUrl.searchParams.get('next'), '/account')
  const errorDesc = requestUrl.searchParams.get('error_description')

  if (errorDesc) {
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(errorDesc)}&next=${encodeURIComponent(next)}`, requestUrl.origin)
    )
  }

  const { url, publishableKey } = getSupabaseEnv()
  if (!url || !publishableKey) {
    return NextResponse.redirect(new URL('/login?error=Auth+is+not+configured', requestUrl.origin))
  }

  if (code) {
    const cookieStore = await cookies()
    const pendingCookies: Array<{ name: string; value: string; options?: Record<string, unknown> }> = []

    const supabase = createServerClient(url, publishableKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(c => pendingCookies.push(c))
        },
      },
    })

    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) {
      return NextResponse.redirect(
        new URL(`/login?error=${encodeURIComponent(error.message)}&next=${encodeURIComponent(next)}`, requestUrl.origin)
      )
    }

    let redirectTarget = next

    if (data.user && next !== '/auth/reset-password') {
      const admin = createSupabaseAdmin()
      if (admin) {
        let { data: profile } = await admin
          .from('profiles')
          .select('id,full_name,mobile_e164,terms_accepted_at,status')
          .eq('id', data.user.id)
          .maybeSingle()

        // Ensure profile and default customer role exist if trigger didn't run
        if (!profile) {
          const metaName =
            (data.user.user_metadata?.full_name as string | undefined) ||
            (data.user.user_metadata?.name as string | undefined) ||
            null
          const metaAvatar =
            (data.user.user_metadata?.avatar_url as string | undefined) ||
            (data.user.user_metadata?.picture as string | undefined) ||
            null
          await admin.from('profiles').upsert(
            {
              id: data.user.id,
              full_name: metaName,
              email: data.user.email?.toLowerCase() ?? null,
              avatar_url: metaAvatar,
            },
            { onConflict: 'id' }
          )
          await admin.from('user_roles').upsert(
            { user_id: data.user.id, role: 'customer' },
            { onConflict: 'user_id,role' }
          )
          const refetch = await admin
            .from('profiles')
            .select('id,full_name,mobile_e164,terms_accepted_at,status')
            .eq('id', data.user.id)
            .maybeSingle()
          profile = refetch.data
        }

        if (profile?.status === 'suspended') {
          await supabase.auth.signOut()
          return NextResponse.redirect(
            new URL('/login?error=Your+account+has+been+suspended.+Please+contact+support.', requestUrl.origin)
          )
        }

        if (!profile?.full_name || !profile?.mobile_e164 || !profile?.terms_accepted_at) {
          redirectTarget = `/register?complete=1&next=${encodeURIComponent(next)}`
        }
      }
    }

    const response = NextResponse.redirect(new URL(redirectTarget, requestUrl.origin))
    pendingCookies.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options as Parameters<typeof response.cookies.set>[2])
    })
    return response
  }

  return NextResponse.redirect(new URL(next, requestUrl.origin))
}
