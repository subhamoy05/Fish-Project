import LaunchDashboard from '@/components/auth/LaunchDashboard'
import {landing,getRequestUser} from '@/lib/supabase-server'
import { StorefrontShell } from '../../components/layout/StorefrontShell'
import { homeTitle, homeDescription, siteUrl } from '@/lib/seo'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: { absolute: homeTitle }, description: homeDescription,
  alternates: { canonical: siteUrl() },
}

export default async function StorefrontPage() {
  const {user,roles,error}=await getRequestUser()
  if(user && error)return <form action="/"><button>Account unavailable. Retry</button></form>
  if(user && landing(roles)!=='/')return <LaunchDashboard destination={landing(roles)}/>
  return <StorefrontShell />
}
