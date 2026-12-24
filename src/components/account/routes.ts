export const accountTitles = {
  overview: 'My Account',
  orders: 'My Orders',
  wishlist: 'Wishlist',
  addresses: 'Saved Addresses',
  coupons: 'Coupons',
  profile: 'Personal Information',
  notifications: 'Notifications',
  reviews: 'My Reviews',
  support: 'Help & Support',
  privacy: 'Privacy & Security',
}

export type AccountTab = keyof typeof accountTitles

export function accountSection(pathname: string, legacy: string | null): AccountTab {
  const key = pathname.split('/')[2] || legacy
  return key && Object.hasOwn(accountTitles, key) ? key as AccountTab : 'overview'
}
