import {redirect} from 'next/navigation'
import {getRequestUser} from '@/lib/supabase-server'
import DeliveryWorkspace from '@/components/delivery/DeliveryWorkspace'
export default async function Delivery(){
 const auth=await getRequestUser()
 if(!auth.user) redirect('/login?next=/delivery/dashboard')
 if(!auth.roles.includes('delivery_staff')) redirect('/delivery/status')
 return <DeliveryWorkspace/>
}
