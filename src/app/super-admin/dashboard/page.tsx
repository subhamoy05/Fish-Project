import {redirect} from 'next/navigation'
import {getRequestUser} from '@/lib/supabase-server'
export default async function Owner(){
 if(!(await getRequestUser()).roles.includes('super_admin')) redirect('/login')
 redirect('/admin/overview')
}