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
    const detail = error && typeof error === 'object' && 'message' in error
      ? { message: String(error.message), code: 'code' in error ? String(error.code) : undefined }
      : { message: 'Unexpected error' }
    console.error('Storefront bootstrap failed', detail)
    return NextResponse.json(
      { error: 'Unable to load storefront data.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
