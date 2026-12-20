import { notFound, redirect } from 'next/navigation'
import { getRequestUser } from '@/lib/supabase-server'
import { AdminWorkspace } from '@/features/admin/components/AdminWorkspace'

const standard = ['overview', 'orders', 'cancellations', 'products', 'combos', 'categories', 'inventory',
  'customers', 'delivery', 'offers', 'reports', 'settings']
const restricted = ['analytics', 'staff', 'features', 'audit', 'health']

export default async function AdminPage({ params }: PageProps<'/admin/[[...section]]'>) {
  const { section = [] } = await params
  const id = section[0]==='dashboard'?'overview':section[0]??'overview'
  if (section.length > 1) notFound()
  if (id === 'content') redirect('/admin/settings')
  if (!standard.includes(id) && !restricted.includes(id)) notFound()

  const { user, roles } = await getRequestUser()
  const role = roles.includes('super_admin') ? 'super_admin' : roles.includes('admin') ? 'admin' : null
  if (!user || !role) redirect('/login?next=/admin/'+id)
  if (restricted.includes(id) && role !== 'super_admin') notFound()
  return <AdminWorkspace role={role} section={id} />
}
