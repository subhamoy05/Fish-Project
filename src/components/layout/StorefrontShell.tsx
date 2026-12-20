'use client'

import { Suspense, StrictMode } from 'react'
import { MotionConfig } from 'framer-motion'
import { App } from '@/features/storefront/StorefrontApp'

export function StorefrontShell() {
  return <StrictMode><MotionConfig reducedMotion="user"><Suspense fallback={<div className="wrap page" role="status"><div className="skeleton"/>Loading…</div>}><App /></Suspense></MotionConfig></StrictMode>
}
