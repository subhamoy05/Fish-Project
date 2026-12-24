export type AppRole = 'super_admin' | 'owner' | 'admin' | 'operations_manager' | 'delivery_staff' | 'customer'
export type DeliveryStatus = 'none' | 'pending' | 'accepted' | 'suspended' | 'inactive'

export function deliveryStatusFor(
  partner: { is_active: boolean } | null,
  verified: boolean,
  hasRole: boolean,
): DeliveryStatus {
  if (!partner) return 'none'
  if (!partner.is_active) return 'suspended'
  if (!verified) return 'pending'
  return hasRole ? 'accepted' : 'inactive'
}

export function workspacesFor(roles: AppRole[]) {
  const spaces: { id: string; label: string; description: string; href: string }[] = []
  if (roles.includes('customer')) spaces.push({
    id: 'customer', label: 'Customer Account', description: 'Orders, addresses and your profile', href: '/account',
  })
  if (roles.includes('delivery_staff')) spaces.push({
    id: 'delivery', label: 'Delivery Partner', description: 'Assigned deliveries and operations', href: '/delivery/dashboard',
  })
  if (roles.includes('admin')) spaces.push({
    id: 'admin', label: 'Admin Panel', description: 'Manage store operations', href: '/admin/overview',
  })
  if (roles.includes('super_admin')) spaces.push({
    id: 'super-admin', label: 'Super Admin', description: 'Manage platform administration', href: '/super-admin/dashboard',
  })
  return spaces
}
