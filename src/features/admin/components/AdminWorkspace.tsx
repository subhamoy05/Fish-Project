'use client'

import {useEffect} from 'react'
import { supabaseBrowser } from '@/lib/supabase/client'
import { AdminDashboard } from './AdminDashboard'
import { clearAdminRequests } from '@/components/admin/admin-types'

export function AdminWorkspace({ role, section }: { role: 'admin' | 'super_admin', section: string }) {
  const supabase = supabaseBrowser()
  useEffect(()=>{
    let id:string|undefined
    const sub=supabase?.auth.onAuthStateChange((event:string,session:{user:{id:string}}|null)=>{
      if(event==='SIGNED_OUT'||id&&id!==session?.user.id) {
        clearAdminRequests()
        window.location.replace('/?auth=login')
      }
      id=session?.user.id
    })
    return ()=>sub?.data.subscription.unsubscribe()
  },[supabase])
  if (!supabase) throw new Error('Administration unavailable')

  async function logout() {
    clearAdminRequests()
    const result = await supabase!.auth.signOut({ scope: 'local' })
    if (result.error) return window.alert('Sign out failed. Please retry.')
    window.location.replace('/?auth=login')
  }

  return <AdminDashboard key={section} supabase={supabase} role={role} section={section} onLogout={logout} />
}
