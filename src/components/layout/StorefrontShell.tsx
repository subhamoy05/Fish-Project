'use client'

import { PageLoader } from '@/components/loading'
import { Suspense, StrictMode } from 'react'
import { MotionConfig } from 'framer-motion'
import { App } from '@/features/storefront/StorefrontApp'

export function StorefrontShell() {
  return <StrictMode><MotionConfig reducedMotion="user"><Suspense fallback={<PageLoader />}><App /></Suspense></MotionConfig></StrictMode>
}
