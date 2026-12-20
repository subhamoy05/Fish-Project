import LaunchDashboard from '@/components/auth/LaunchDashboard'
import {landing,getRequestUser} from '@/lib/supabase-server'
import { StorefrontShell } from '../../components/layout/StorefrontShell'

export default async function StorefrontPage() {
  const {user,roles,error}=await getRequestUser()
  if(user && error)return <form action="/"><button>Account unavailable. Retry</button></form>
  if(user && landing(roles)!=='/')return <LaunchDashboard destination={landing(roles)}/>
  return <StorefrontShell />
}
