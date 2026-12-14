import { NextResponse } from 'next/server'
import { defaultFeatureFlags } from '../../../../lib/platform-defaults'
import {
  SUPER_ADMIN_ROLES,
  readBusinessSetting,
  requireStaffRole,
  writeAuditLog,
  writeBusinessSetting,
} from '../../../../lib/supabase-server'

export async function PATCH(request: Request) {
  const auth = await requireStaffRole(request, SUPER_ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    featureFlags?: Record<string, unknown>
  }

  if (body.featureFlags) {
    const current = await readBusinessSetting(auth.admin, 'feature_flags', defaultFeatureFlags)
    const next = { ...current, ...body.featureFlags }
    const { error } = await writeBusinessSetting(auth.admin, 'feature_flags', next, auth.user.id)
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    await writeAuditLog(auth.admin, auth.user.id, 'feature_flags.updated', 'business_settings', null, next)
    return NextResponse.json({ featureFlags: next })
  }

  return NextResponse.json({ error: 'No settings payload provided.' }, { status: 400 })
}
