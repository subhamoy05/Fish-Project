import { NextResponse } from 'next/server'
import { createSupabaseAdmin } from '../../../../lib/supabase-server'
import { loadStorefrontDataset } from '../../../../lib/storefront-data'

export const dynamic = 'force-dynamic'

export async function GET() {
  const admin = createSupabaseAdmin()
  if (!admin) {
    return NextResponse.json(
      { error: 'Supabase server configuration is missing.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  try {
    const payload = await loadStorefrontDataset(admin)
    return NextResponse.json(payload, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load storefront data.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
