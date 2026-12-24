import {redirect} from 'next/navigation'
import {getRequestUser} from '@/lib/supabase-server'
import {AdminWorkspace} from '@/features/admin/components/AdminWorkspace'
export default async function Owner(){
 if(!(await getRequestUser()).roles.includes('super_admin')) redirect('/login')
 return <AdminWorkspace role="super_admin" section="overview" />
}
