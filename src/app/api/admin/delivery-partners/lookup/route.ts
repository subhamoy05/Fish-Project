import { requireStaffRole } from '@/lib/supabase-server'
import { findDeliveryAccount, normalizeDeliveryEmail } from '@/lib/delivery-account'

export async function GET(request: Request) {
  const auth = await requireStaffRole(request)
  if (!auth.ok) return auth.response
  const headers = { 'Cache-Control': 'private, no-store' }
  const email = normalizeDeliveryEmail(new URL(request.url).searchParams.get('email'))
  if (!email) return Response.json({ error: 'Enter a valid email.' }, { status: 400, headers })
  try {
    const { state, partner } = await findDeliveryAccount(auth.admin, email)
    return Response.json({ state, partnerId: partner?.id ?? null }, { headers })
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Lookup unavailable.' }, { status: 503, headers })
  }
}
