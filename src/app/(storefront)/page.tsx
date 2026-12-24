import LaunchDashboard from '@/components/auth/LaunchDashboard'
import {landing,getRequestUser} from '@/lib/supabase-server'
import { StorefrontShell } from '../../components/layout/StorefrontShell'
import { homeTitle, homeDescription, siteUrl } from '@/lib/seo'
import type { Metadata } from 'next'
import type { Language } from '@/lib/i18n'

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> }
const copy = {
  en: { title: homeTitle, description: homeDescription },
  hi: { title: 'RojFresh – ताज़ी मछली ऑनलाइन | सुबह डिलीवरी', description: 'RojFresh से ताज़ी मछली ऑर्डर करें और सुबह घर पर पाएँ।' },
  bn: { title: 'RojFresh – অনলাইনে টাটকা মাছ | সকালে ডেলিভারি', description: 'RojFresh থেকে টাটকা মাছ অর্ডার করুন এবং সকালে বাড়িতে পান।' },
}
function languageOf(value: unknown): Language { return value === 'hi' || value === 'bn' ? value : 'en' }

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const language = languageOf((await searchParams).lang)
  const origin = siteUrl()
  const url = (lang: Language) => origin ? origin + '/' + (lang === 'en' ? '' : '?lang=' + lang) : undefined
  return {
    title: { absolute: copy[language].title }, description: copy[language].description,
    alternates: { canonical: url(language), languages: origin ? { en: url('en')!, hi: url('hi')!, bn: url('bn')!, 'x-default': url('en')! } : undefined },
  }
}

export default async function StorefrontPage({ searchParams }: PageProps) {
  const params = await searchParams
  const language = languageOf(params.lang)
  const {user,roles,error}=await getRequestUser()
  if(user && error)return <form action="/"><button>Account unavailable. Retry</button></form>
  if(user && params.view !== 'storefront' && landing(roles)!=='/')return <LaunchDashboard destination={landing(roles)}/>
  return <StorefrontShell initialLanguage={language} />
}
