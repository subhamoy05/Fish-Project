'use client'

import { supabaseBrowser } from '@/lib/supabase/client'
import { AdminDashboard } from './AdminDashboard'

export function AdminWorkspace({ role, section }: { role: 'admin' | 'super_admin', section: string }) {
  const supabase = supabaseBrowser()
  if (!supabase) throw new Error('Administration unavailable')

  async function logout() {
    const result = await supabase!.auth.signOut({ scope: 'local' })
    if (result.error) return window.alert('Sign out failed. Please retry.')
    window.location.replace('/admin/login')
  }

  return <AdminDashboard key={section} supabase={supabase} role={role} section={section} onLogout={logout} />
}
