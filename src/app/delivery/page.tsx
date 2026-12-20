import {redirect} from 'next/navigation'
import {getRequestUser} from '@/lib/supabase-server'
import Operations from '@/components/delivery/Operations'
export default async function Delivery(){
 const auth=await getRequestUser()
 if(!auth.roles.includes('delivery_staff')) redirect('/login')
 return <Operations/>
}