import {redirect} from 'next/navigation'
import {landing,getRequestUser} from '@/lib/supabase-server'
import { StorefrontShell } from '../../components/layout/StorefrontShell'

export default async function StorefrontPage() {
  const {user,roles,error}=await getRequestUser()
  if(user && error)return <form action="/"><button>Account unavailable. Retry</button></form>
  if(user && landing(roles)!=='/')redirect(landing(roles))
  return <StorefrontShell />
}
