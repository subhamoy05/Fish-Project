import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function POST() {
  return NextResponse.json(
    { error: 'SMS OTP authentication is disabled. Please sign in with Google or Email & Password.' },
    { status: 410 }
  )
}
