import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { sanitizeRedirectPath } from '../../../lib/auth-utils'
import { createSupabaseAdmin, getSupabaseEnv } from '../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

function getRequestOrigin(request: Request): string {
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https'
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`
  }
  return new URL(request.url).origin
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const origin = getRequestOrigin(request)
  const code = requestUrl.searchParams.get('code')
  const next = sanitizeRedirectPath(requestUrl.searchParams.get('next'), '/account')
  if (next === '/auth/reset-password' || next === '/reset-password') {
    const target = new URL('/reset-password', requestUrl.origin)
    if (code && !requestUrl.searchParams.has('error')) {
      const params = new URLSearchParams({ code })
      const flow = requestUrl.searchParams.get('sb_flow_id')
      if (flow) params.set('sb_flow_id', flow)
      target.hash = params.toString()
    }
    return NextResponse.redirect(target, { headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })
  }
  const errorDesc = requestUrl.searchParams.get('error_description') || requestUrl.searchParams.get('error')

  if (errorDesc) {
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(errorDesc)}&next=${encodeURIComponent(next)}`, origin)
    )
  }

  const { url, publishableKey } = getSupabaseEnv()
  if (!url || !publishableKey) {
    return NextResponse.redirect(new URL('/login?error=Auth+is+not+configured', origin))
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
        new URL(`/login?error=${encodeURIComponent(error.message)}&next=${encodeURIComponent(next)}`, origin)
      )
    }

    let redirectTarget = next

    if (data.user) {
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
          const suspendedRes = NextResponse.redirect(
            new URL('/login?error=Your+account+has+been+suspended.+Please+contact+support.', origin)
          )
          pendingCookies.forEach(({ name, value, options }) => {
            suspendedRes.cookies.set(name, value, options as Parameters<typeof suspendedRes.cookies.set>[2])
          })
          return suspendedRes
        }

        const isProfileComplete = Boolean(profile?.full_name?.trim() && profile?.mobile_e164?.trim())
        if (!isProfileComplete) {
          redirectTarget = `/register?complete=1&next=${encodeURIComponent(next)}`
        }
      }
    }

    const response = NextResponse.redirect(new URL(redirectTarget, origin))
    pendingCookies.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options as Parameters<typeof response.cookies.set>[2])
    })
    return response
  }

  return NextResponse.redirect(
    new URL(`/login?error=${encodeURIComponent('Authentication code missing. Please try signing in again.')}&next=${encodeURIComponent(next)}`, origin)
  )
}
