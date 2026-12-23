'use client'

import { PageLoader } from '@/components/loading'
import { Suspense, StrictMode } from 'react'
import { MotionConfig } from 'framer-motion'
import { App } from '@/features/storefront/StorefrontApp'
import { LanguageProvider, type Language } from '@/lib/i18n'

export function StorefrontShell({ initialLanguage }: { initialLanguage?: Language }) {
  return <StrictMode><MotionConfig reducedMotion="user"><LanguageProvider initialLanguage={initialLanguage}><Suspense fallback={<PageLoader />}><App /></Suspense></LanguageProvider></MotionConfig></StrictMode>
}
