import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { sanitizeRedirectPath } from '../../../lib/auth-utils'
import { resolveRoles, landing, createSupabaseAdmin, getSupabaseEnv } from '../../../lib/supabase-server'
import { resolveAppOrigin } from '@/lib/app-origin'

export const dynamic = 'force-dynamic'

function getRequestOrigin(request: Request): string {
  const origin = resolveAppOrigin(request.url)
  if (!origin) throw new Error('Configure a secure public site origin')
  return origin
}

export async function GET(request: Request) {
  try {
    return await handleCallback(request)
  } catch {
    // Provider or account lookups can fail after the OAuth redirect.
    // Never expose the authorization code or grant access on failure.
    try {
      const origin = getRequestOrigin(request)
      return NextResponse.redirect(new URL('/?auth=login&error=Account+unavailable.+Please+try+again.', origin))
    } catch {
      return new Response('Authentication is temporarily unavailable.', { status: 503 })
    }
  }
}

async function handleCallback(request: Request) {
  const requestUrl = new URL(request.url)
  let origin: string
  try { origin = getRequestOrigin(request) }
  catch { return new Response('Authentication origin is not configured.', { status: 503 }) }
  const code = requestUrl.searchParams.get('code')
  const next = sanitizeRedirectPath(requestUrl.searchParams.get('next'), '/')
  if (next === '/auth/accept-invite' || requestUrl.searchParams.get('type')==='invite') {
    const target=new URL('/auth/accept-invite',origin)
    const params=new URLSearchParams()
    for(const key of ['type','token_hash','error_code','error']) {
      const value=requestUrl.searchParams.get(key)
      if(value)params.set(key,value)
    }
    if(params.has('token_hash'))params.set('type','invite')
    if(params.has('token_hash')||params.has('error_code')||params.has('error'))target.hash=params.toString()
    return NextResponse.redirect(target,{headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}})
  }
  if (requestUrl.searchParams.get('type')==='recovery' || next === '/auth/reset-password' || next === '/reset-password') {
    const target = new URL('/reset-password', origin)
    const tokenHash=requestUrl.searchParams.get('token_hash')
    if(tokenHash && requestUrl.searchParams.get('type')==='recovery' && !requestUrl.searchParams.has('error') && !requestUrl.searchParams.has('error_code')){
      target.hash=new URLSearchParams({type:'recovery',token_hash:tokenHash}).toString()
    } else if (code && !requestUrl.searchParams.has('error') && !requestUrl.searchParams.has('error_code')) {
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
      new URL(`/?auth=login&error=${encodeURIComponent(errorDesc)}&next=${encodeURIComponent(next)}`, origin)
    )
  }

  const { url, publishableKey } = getSupabaseEnv()
  if (!url || !publishableKey) {
    return NextResponse.redirect(new URL('/?auth=login&error=Auth+is+not+configured', origin))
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

    const flowId = requestUrl.searchParams.get('sb_flow_id')
    const { data, error } = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined)
    if (error) {
      return NextResponse.redirect(
        new URL(`/?auth=login&error=${encodeURIComponent(error.message)}&next=${encodeURIComponent(next)}`, origin)
      )
    }

    let redirectTarget = '/?auth=login&error=Retry+account+lookup'

    if (data.user) {
      const admin = createSupabaseAdmin()
      if (admin) {
        let { data: profile, error: lookupError } = await admin
          .from('profiles')
          .select('id,full_name,mobile_e164,terms_accepted_at,status,account_status')
          .eq('id', data.user.id)
          .maybeSingle()

        // Ensure profile and default customer role exist if trigger didn't run
        if (lookupError) return NextResponse.redirect(new URL('/?auth=login&error=Retry+account+lookup',origin))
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
            { onConflict: 'id', ignoreDuplicates:true }
          )
          await admin.from('user_roles').upsert(
            { user_id: data.user.id, role: 'customer' },
            { onConflict: 'user_id,role' }
          )
          const refetch = await admin
            .from('profiles')
            .select('id,full_name,mobile_e164,terms_accepted_at,status,account_status')
            .eq('id', data.user.id)
            .maybeSingle()
          profile = refetch.data
        }

        if (profile?.account_status === 'pending_deletion') {
          const response = NextResponse.redirect(new URL('/account/recover', origin))
          pendingCookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options as Parameters<typeof response.cookies.set>[2]))
          return response
        }
        if (profile?.status === 'suspended' || profile?.status === 'deleted') {
          await supabase.auth.signOut()
          const suspendedRes = NextResponse.redirect(
            new URL('/?auth=login&error=Your+account+has+been+suspended.+Please+contact+support.', origin)
          )
          pendingCookies.forEach(({ name, value, options }) => {
            suspendedRes.cookies.set(name, value, options as Parameters<typeof suspendedRes.cookies.set>[2])
          })
          return suspendedRes
        }

        const isProfileComplete = Boolean(profile?.full_name?.trim() && profile?.mobile_e164?.trim())
        const resolved=await resolveRoles(data.user)
        redirectTarget=resolved.error?'/?auth=login&error=Retry+account+lookup':landing(resolved.roles,next,resolved.deliveryStatus)
        if (!isProfileComplete && !resolved.error && !resolved.roles.some(r=>['delivery_staff','admin','super_admin'].includes(r))) {
          redirectTarget = `/?auth=complete&next=${encodeURIComponent(redirectTarget)}`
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
    new URL(`/?auth=login&error=${encodeURIComponent('Authentication code missing. Please try signing in again.')}&next=${encodeURIComponent(next)}`, origin)
  )
}
