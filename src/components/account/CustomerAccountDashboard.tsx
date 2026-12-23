'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { GuestAccount } from './GuestAccount'
import { AppearanceSelector } from '@/components/layout/StorefrontTheme'
import { StoreImage } from '@/components/shared/StoreImage'
import { MyReviews, OrderReviews } from '@/components/Reviews'
import { timedFetch } from '@/lib/timed-fetch'
import { UploadProgress, BusyLabel, AuthLoader } from '@/components/loading'
import dynamic from 'next/dynamic'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import NextLink from 'next/link'
import { accountTitles, type AccountTab } from './routes'
export type { AccountTab } from './routes'
import { getCustomerCancellationEligibility } from '@/lib/cancellation'
import { OrderSupport } from '@/components/orders/OrderSupport'
import { RefundSummary } from '@/components/orders/RefundSummary'
import { useCancellationClock } from '@/components/orders/useCancellationClock'
import { CancelOrderModal, type CancelOrderModalOrder } from '../orders/CancelOrderModal'
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Briefcase,
  Camera,
  Check,
  Copy,
  FileText,
  Fish,
  Headphones,
  Heart,
  HelpCircle,
  Home,
  ChevronRight, Star,
  Link2,
  LocateFixed,
  LogOut,
  Mail,
  MapPin,
  Package,
  PackageCheck,
  Pencil,
  Plus,
  RotateCcw,
  Shield,
  Tag,
  Trash2,
  UserPlus,
  UserRound,
} from 'lucide-react'
import { supabaseBrowser } from '../../lib/supabase-browser'
import { formatIndianPhone10 } from '../../lib/auth-utils'
import type { LiveDeliveryContext } from '@/features/delivery/components/DeliveryLocationModal'
import type { StorefrontProduct } from '@/features/products/hooks/useStorefrontData'
import { dateLabel, money, weight } from '../../store'
import { Link } from '../shared/Link'
import { OrderTrackingTimeline, type OrderHistoryRow } from './OrderTrackingTimeline'

const AddressMap = dynamic(() => import('../map/CustomerLocationMap'), {ssr:false})

export type CustomerAddressRow = {
  id: string
  label: string
  address_line: string
  locality: string
  pin: string
  latitude?: number | null
  longitude?: number | null
  service_area_id?: string | null
  locality_id?: string | null
  confirmed_locality_key?: string | null
  house_no?: string
  building?: string
  street?: string
  landmark?: string
  instructions?: string
  is_default: boolean
}

export type CustomerAccountOrder = {
  id: string
  reference: string
  status: string
  paymentStatus: string
  deliveryDate: string
  totalPaise: number
  refundAmountPaise?: number | null
  subtotalPaise?: number
  discountPaise?: number
  deliveryFeePaise?: number
  createdAt?: string
  address?: { address_line?: string; locality?: string; pin?: string } | null
  history?: OrderHistoryRow[]
  items: Array<{
    id: string
    productId?: string
    grossGrams?: number
    unitPricePaise?: number
    quantity?: number
    preparation?: { label?: string; code?: string } | null
    product?: { id?: string; slug?: string; name?: { en?: string } | null; image_path?: string | null } | null
  }>
}

export type CustomerCouponRow = {
  id: string
  code: string
  discount_percent: number | null
  discount_paise: number | null
  minimum_order_paise: number
  ends_at: string | null
}

export type CustomerTicketRow = {
  id: string
  subject: string
  description?: string
  category: string
  status: string
  priority: string
  resolution_note?: string | null
  created_at: string
}

export type CustomerNotificationRow = {
  id: string
  template: string
  payload?: { title?: string; message?: string; order_id?: string }
  read_at?: string | null
  created_at: string
}

export type CustomerAccountData = {
  user: {
    id: string
    email: string
    phone?: string
    providers?: string[]
  }
  profile: {
    id: string
    full_name?: string | null
    email?: string | null
    mobile_e164?: string | null
    preferred_language?: 'en' | 'bn' | 'hi'
    avatar_url?: string | null
    status?: string
    terms_accepted_at?: string | null
    deletion_requested_at?: string | null
    marketing_opt_in?: boolean
    sms_opt_in?: boolean
    whatsapp_opt_in?: boolean
    email_opt_in?: boolean
  }
  addresses: CustomerAddressRow[]
  tickets: CustomerTicketRow[]
  notifications: CustomerNotificationRow[]
  coupons: CustomerCouponRow[]
  wishlistProductIds: string[]
}

const ACTIVE_ORDER_STATUSES = new Set([
  'pending_payment',
  'confirmed',
  'procurement_pending',
  'procured',
  'preparing',
  'packed',
  'assigned',
  'out_for_delivery',
])

export function CustomerAccountDashboard({
  tab, ordersError,
  accountData,
  orders,
  products,
  deliveryCtx,
  savedWishlistIds,
  onToggleWishlist,
  onReorder,
  onReload,
  onLogout,
  openAuth,
}: {
  tab: AccountTab
  ordersError?: string
  accountData: CustomerAccountData | null
  orders: CustomerAccountOrder[]
  products: StorefrontProduct[]
  deliveryCtx: LiveDeliveryContext
  savedWishlistIds: string[]
  onToggleWishlist: (productId: string) => void
  onReorder: (order: CustomerAccountOrder) => void
  onReload: () => Promise<void>
  onLogout: () => Promise<void>
  openAuth?: (mode?: 'signin' | 'signup', next?: string) => void
}) {
  const router = useRouter()
  const now = useCancellationClock()

  const [cancelTarget, setCancelTarget] = useState<CancelOrderModalOrder | null>(null)
  const confirmation = useRef<HTMLDialogElement>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const setTab = (next: AccountTab) => router.push('/account/' + next)
  const destination = tab === 'overview' ? '/account' : '/account/' + tab

  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')

  // Profile form draft state (falls back to live accountData without setState-in-effect)
  const [draftName, setDraftName] = useState<string | null>(null)
  const [draftMobile10, setDraftMobile10] = useState<string | null>(null)
  const [draftEmail, setDraftEmail] = useState<string | null>(null)
  const [draftLanguage, setDraftLanguage] = useState<'en' | 'bn' | 'hi' | null>(null)
  const [linking, setLinking] = useState(false)
  const [avatarUploading, setAvatarUploading] = useState(false)

  const fullName = draftName ?? accountData?.profile.full_name ?? ''
  const setFullName = (v: string) => setDraftName(v)
  const mobile10 = draftMobile10 ?? formatIndianPhone10(accountData?.profile.mobile_e164 ?? '')
  const setMobile10 = (v: string) => setDraftMobile10(v)
  const emailInput = draftEmail ?? (accountData?.profile.email || accountData?.user.email || '')
  const setEmailInput = (v: string) => setDraftEmail(v)
  const language = draftLanguage ?? accountData?.profile.preferred_language ?? 'en'
  const setLanguage = (v: 'en' | 'bn' | 'hi') => setDraftLanguage(v)

  // Orders filter & expanded order
  const [orderFilter, setOrderFilter] = useState<'all' | 'active' | 'past'>('all')
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null)

  // Address form state
  const addressForm = useRef<HTMLFormElement>(null)
  const [addrFormOpen, setAddrFormOpen] = useState(false)
  const [editingAddrId, setEditingAddrId] = useState<string | null>(null)
  const [addrLabel, setAddrLabel] = useState<'Home' | 'Work' | 'Other'>('Home')
  const [addrZoneId, setAddrZoneId] = useState(deliveryCtx.zones.find(z => z.active && !z.archived)?.id ?? '')
  const [addrLocalityId, setAddrLocalityId] = useState('')
  const [addrPin, setAddrPin] = useState(deliveryCtx.zones.find(z => z.active && !z.archived)?.pin ?? '')
  const [addrHouse, setAddrHouse] = useState('')
  const [addrBuilding, setAddrBuilding] = useState('')
  const [addrStreet, setAddrStreet] = useState('')
  const [addrLandmark, setAddrLandmark] = useState('')
  const [addrInstructions, setAddrInstructions] = useState('')
  const [mapOpen, setMapOpen] = useState(false)
  const [addrLat, setAddrLat] = useState<number | null>(null)
  const [addrLng, setAddrLng] = useState<number | null>(null)
  const [addrDefault, setAddrDefault] = useState(false)
  const gpsRequest = useRef(0)
  const [gpsStatus, setGpsStatus] = useState('')

  // Support ticket state
  const [ticketSubject, setTicketSubject] = useState('')
  const [ticketCategory, setTicketCategory] = useState('order')
  const [ticketOrderId, setTicketOrderId] = useState('')
  const [ticketDesc, setTicketDesc] = useState('')

  // Privacy & deletion state
  const [deletionReason, setDeletionReason] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [copiedCode, setCopiedCode] = useState('')

  // Unauthenticated account view state
  const [googleBusy, setGoogleBusy] = useState(false)
  const [guestAuthError, setGuestAuthError] = useState('')

  async function handleGuestGoogleSignIn() {
    setGuestAuthError('')
    const supabase = supabaseBrowser()
    if (!supabase) {
      setGuestAuthError('Authentication is not configured right now. Please try email sign-in.')
      return
    }
    setGoogleBusy(true)
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(destination)}`
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      })
      if (oauthErr) throw oauthErr
    } catch (err) {
      setGuestAuthError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.')
      setGoogleBusy(false)
    }
  }

  function triggerSignIn(mode: 'signin' | 'signup', targetPath: string) {
    if (openAuth) {
      openAuth(mode, targetPath)
      return
    }
    router.push(`/${mode === 'signup' ? 'register' : 'login'}?next=${encodeURIComponent(targetPath)}`)
  }

  if (!accountData) {
    return <GuestAccount onGoogle={handleGuestGoogleSignIn} googleBusy={googleBusy}
      error={guestAuthError} onSignIn={triggerSignIn} destination={destination} />
  }

  const activeOrders = orders.filter(o => ACTIVE_ORDER_STATUSES.has(o.status))
  const pastOrders = orders.filter(o => !ACTIVE_ORDER_STATUSES.has(o.status))
  const filteredOrders = orderFilter === 'active' ? activeOrders : orderFilter === 'past' ? pastOrders : orders
  const unreadNotifs = accountData.notifications.filter(n => !n.read_at).length
  const wishlistProducts = products.filter(p => savedWishlistIds.includes(p.id))
  const activeZones = deliveryCtx.zones.filter(z => z.active && !z.archived)
  const selectedZone = activeZones.find(z => z.id === addrZoneId) ?? activeZones.find(z => z.pin === addrPin)
  const zoneLocalities = selectedZone
    ? deliveryCtx.localities.filter(l => l.zoneId === selectedZone.id && l.active && !l.archived)
    : []

  async function authedFetch(url: string, init?: RequestInit) {
    const supabase = supabaseBrowser()
    const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined
    const res = await timedFetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error || 'Request failed.')
    return json
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setFeedback('')
    setBusy(true)
    try {
      await authedFetch('/api/customer/account', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: fullName.trim(),
          mobile: mobile10 ? `+91${formatIndianPhone10(mobile10)}` : undefined,
          email: emailInput.trim() || undefined,
          preferredLanguage: language,
          acceptTerms: true,
        }),
      })
      await onReload()
      setFeedback('Profile updated successfully.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.')
    } finally {
      setBusy(false)
    }
  }

  async function handleAvatarChange(file: File) {
    const supabase = supabaseBrowser()
    if (!supabase) return
    setAvatarUploading(true)
    setError('')
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'webp'
      const path = `${accountData!.user.id}/avatar-${Date.now()}.${ext}`
      const { error: upErr } = await supabase.storage
        .from('customer-avatars')
        .upload(path, file, { upsert: true })
      if (upErr) throw upErr
      const { data: pub } = supabase.storage.from('customer-avatars').getPublicUrl(path)
      await authedFetch('/api/customer/account', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: pub.publicUrl }),
      })
      await onReload()
      setFeedback('Profile photo updated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload photo.')
    } finally {
      setAvatarUploading(false)
    }
  }

  async function linkGoogleIdentity() {
    const supabase = supabaseBrowser()
    if (!supabase) return
    setError('')
    try {
      setLinking(true)
      const { error: linkErr } = await supabase.auth.linkIdentity({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=/account?tab=profile`,
        },
      })
      if (linkErr) throw linkErr
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to link Google account.')
    } finally {
      setLinking(false)
    }
  }

  function openNewAddress() {
    const firstZone = activeZones[0]
    const firstLoc = firstZone
      ? deliveryCtx.localities.find(l => l.zoneId === firstZone.id && l.active && !l.archived)
      : undefined
    setEditingAddrId(null)
    setAddrLabel('Home')
    setAddrZoneId(firstZone?.id ?? '')
    setAddrPin(firstZone?.pin ?? '')
    setAddrLocalityId(firstLoc?.id ?? '')
    setAddrHouse('')
    setAddrBuilding('')
    setAddrStreet('')
    setAddrLandmark('')
    setAddrInstructions('')
    setAddrLat(null)
    setAddrLng(null)
    setAddrDefault(accountData!.addresses.length === 0)
    setGpsStatus('')
    gpsRequest.current++
    setMapOpen(false)
    setAddrFormOpen(true)
    requestAnimationFrame(() => addressForm.current?.scrollIntoView({ block: 'start' }))
  }

  function openEditAddress(addr: CustomerAddressRow) {
    setEditingAddrId(addr.id)
    setAddrLabel((['Home', 'Work', 'Other'].includes(addr.label) ? addr.label : 'Other') as 'Home' | 'Work' | 'Other')
    setAddrZoneId(addr.service_area_id ?? activeZones.find(z => z.pin === addr.pin)?.id ?? '')
    setAddrPin(addr.pin)
    setAddrLocalityId(addr.confirmed_locality_key ?? addr.locality_id ?? '')
    setAddrHouse(addr.house_no ?? '')
    setAddrBuilding(addr.building ?? '')
    setAddrStreet(addr.street ?? addr.address_line ?? '')
    setAddrLandmark(addr.landmark ?? '')
    setAddrInstructions(addr.instructions ?? '')
    setAddrLat(addr.latitude ?? null)
    setAddrLng(addr.longitude ?? null)
    setAddrDefault(addr.is_default)
    setGpsStatus('')
    gpsRequest.current++
    setMapOpen(false)
    setAddrFormOpen(true)
    requestAnimationFrame(() => addressForm.current?.scrollIntoView({ block: 'start' }))
  }

  function detectGps() {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation is not supported in this browser.')
      return
    }
    setGpsStatus('Detecting GPS coordinates…')
    const request = ++gpsRequest.current
    navigator.geolocation.getCurrentPosition(
      pos => {
        if (request !== gpsRequest.current) return
        setAddrLat(Number(pos.coords.latitude.toFixed(6)))
        setAddrLng(Number(pos.coords.longitude.toFixed(6)))
        setGpsStatus(
          `GPS pinned (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}). Confirm your zone & PIN below.`
        )
      },
      err => {
        if (request !== gpsRequest.current) return
        setGpsStatus(err.message || 'Location permission denied.')
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  async function saveAddress(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setFeedback('')
    setBusy(true)
    try {
      const locObj = zoneLocalities.find(l => l.id === addrLocalityId)
      const payload = {
        id: editingAddrId ?? undefined,
        label: addrLabel,
        houseNo: addrHouse.trim(),
        building: addrBuilding.trim(),
        street: addrStreet.trim(),
        landmark: addrLandmark.trim(),
        instructions: addrInstructions.trim(),
        pin: addrPin.trim(),
        serviceAreaId: selectedZone?.id ?? null,
        localityId: locObj?.id ?? null,
        locality: locObj?.name ?? selectedZone?.name ?? '',
        latitude: addrLat,
        longitude: addrLng,
        isDefault: addrDefault,
      }
      await authedFetch('/api/customer/addresses', {
        method: editingAddrId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      })
      setAddrFormOpen(false)
      await onReload()
      setFeedback(editingAddrId ? 'Delivery address updated.' : 'Delivery address added.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save address.')
    } finally {
      setBusy(false)
    }
  }

  async function setDefaultAddress(id: string) {
    setError('')
    try {
      await authedFetch('/api/customer/addresses', {
        method: 'PATCH',
        body: JSON.stringify({ id, isDefault: true }),
      })
      await onReload()
      setFeedback('Default delivery address updated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update default address.')
    }
  }

  async function deleteAddress(id: string) {
    setError('')
    try {
      await authedFetch(`/api/customer/addresses?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      await onReload()
      setFeedback('Address removed.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete address.')
    }
  }

  async function markNotificationsRead() {
    try {
      await authedFetch('/api/customer/account', {
        method: 'PATCH',
        body: JSON.stringify({ action: 'mark_notifications_read' }),
      })
      await onReload()
    } catch {
      // ignore
    }
  }

  async function submitTicket(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setFeedback('')
    setBusy(true)
    try {
      await authedFetch('/api/customer/account', {
        method: 'POST',
        body: JSON.stringify({
          type: 'ticket',
          subject: ticketSubject.trim(),
          description: ticketDesc.trim(),
          category: ticketCategory,
          orderId: ticketOrderId || undefined,
        }),
      })
      setTicketSubject('')
      setTicketDesc('')
      setTicketOrderId('')
      await onReload()
      setFeedback('Support request submitted. Our team will respond shortly.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit support request.')
    } finally {
      setBusy(false)
    }
  }

  async function updatePrivacyPref(key: 'marketingOptIn' | 'smsOptIn' | 'whatsappOptIn' | 'emailOptIn', value: boolean) {
    setError('')
    try {
      await authedFetch('/api/customer/account', {
        method: 'PATCH',
        body: JSON.stringify({ [key]: value }),
      })
      await onReload()
      setFeedback('Privacy preference saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update preference.')
    }
  }

  async function requestAccountDeletion(e: React.FormEvent) {
    e.preventDefault()
    if (!confirmDelete) return
    setBusy(true)
    setError('')
    try {
      await authedFetch('/api/customer/account', {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'request_deletion',
          deletionReason: deletionReason.trim(),
        }),
      })
      await onReload()
      setFeedback('Account deletion request recorded. Our privacy team will process it within 7 business days.')
      setConfirmDelete(false)
      setDeletionReason('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit deletion request.')
    } finally {
      setBusy(false)
    }
  }

  const icons = { orders: PackageCheck, wishlist: Heart, addresses: MapPin, coupons: Tag,
    profile: UserRound, notifications: Bell, reviews: Star, support: HelpCircle, privacy: Shield }
  function menuLink(id: keyof typeof icons) {
    const Icon = icons[id]
    return (
      <NextLink key={id} href={'/account/' + id} scroll={false} aria-current={tab === id ? 'page' : undefined}>
        <Icon size={20} />
        <span>{accountTitles[id]}</span>
        {id === 'notifications' && unreadNotifs > 0 && <b>{unreadNotifs}</b>}
        <ChevronRight size={16} />
      </NextLink>
    )
  }

  return (
    <section className="wrap customer-area" data-menu={tab === 'overview'}>
      <aside className="customer-menu">
        <NextLink className="customer-profile" href="/account/profile" scroll={false}>
          <div className="customer-avatar">
            {accountData.profile.avatar_url ? <StoreImage src={accountData.profile.avatar_url} alt="" />
              : (accountData.profile.full_name || accountData.user.email || 'R')[0].toUpperCase()}
          </div>
          <div>
            <strong>{accountData.profile.full_name || accountData.user.email || 'RojFresh customer'}</strong>
            <small>View profile</small>
            {accountData.profile.status === 'deletion_requested' && <small>Deletion requested</small>}
          </div>
          <ChevronRight size={18} />
        </NextLink>
        <nav aria-label="Account sections">
          <NextLink className="customer-overview" href="/account" scroll={false} aria-current={tab === 'overview' ? 'page' : undefined}>
            <Home size={20} />Overview
          </NextLink>
          <div className="customer-actions">
            {menuLink('orders')}{menuLink('wishlist')}{menuLink('addresses')}{menuLink('coupons')}
          </div>
          <h2>Account Settings</h2>
          {menuLink('profile')}{menuLink('notifications')}{menuLink('reviews')}
          {menuLink('support')}{menuLink('privacy')}
        </nav>
        <button className="customer-logout" onClick={() => {
          setDeleteId(null)
          confirmation.current?.showModal()
        }}><LogOut size={18} />Logout</button>
      </aside>
      <dialog className="customer-confirm" ref={confirmation} aria-labelledby="confirm-title">
        <h2 id="confirm-title">{deleteId ? 'Delete this address?' : 'Log out of RojFresh?'}</h2>
        <form method="dialog">
          <button className="btn secondary">{<LocalizedText>{"Cancel"}</LocalizedText>}</button>
          <button className="btn primary" onClick={async () => {
            if (deleteId) await deleteAddress(deleteId)
            else {
              await onLogout()
              router.replace('/')
            }
          }}>{deleteId ? 'Delete' : 'Logout'}</button>
        </form>
      </dialog>
      <div className="account-content">
        <h1>{accountTitles[tab]}</h1>
      {error && (
        <p className="notice auth-alert" role="alert">
          {error}
        </p>
      )}
      {feedback && (
        <p className="notice auth-success" role="status">
          <Check size={16} /> {feedback}
        </p>
      )}
          {tab === 'overview' && (
            <div className="account-stack">
              <section className="appearance-settings"><h2>Appearance</h2><AppearanceSelector /></section>
              <div className="account-stats">
                <div className="stat-card">
                  <span>Active Orders</span>
                  <strong>{activeOrders.length}</strong>
                </div>
                <div className="stat-card">
                  <span>Total Orders</span>
                  <strong>{orders.length}</strong>
                </div>
                <div className="stat-card">
                  <span>Saved Addresses</span>
                  <strong>{accountData.addresses.length}</strong>
                </div>
                <div className="stat-card">
                  <span>Wishlist</span>
                  <strong>{wishlistProducts.length}</strong>
                </div>
              </div>

              {activeOrders[0] ? (
                <div className="form-card">
                  <div className="panel-head">
                    <h2>Active Order · {activeOrders[0].reference}</h2>
                    <Link className="btn secondary" to={`/order/${activeOrders[0].reference}`}>
                      Track Order <ArrowRight size={15} />
                    </Link>
                  </div>
                  <p>
                    Scheduled for <strong>{dateLabel(activeOrders[0].deliveryDate)}</strong> ·{' '}
                    {money(activeOrders[0].totalPaise / 100)}
                  </p>
                  <OrderTrackingTimeline
                    status={activeOrders[0].status}
                    paymentStatus={activeOrders[0].paymentStatus}
                    createdAt={activeOrders[0].createdAt}
                    history={activeOrders[0].history}
                  />
                </div>
              ) : (
                <div className="form-card">
                  <h2>No active orders right now</h2>
                  <p>Order before tonight&apos;s cutoff for fresh next-morning delivery.</p>
                  <Link className="btn primary" to="/shop">
                    <Fish size={16} /> Explore Today&apos;s Catch
                  </Link>
                </div>
              )}

              <div className="account-two-col">
                <div className="form-card">
                  <div className="panel-head">
                    <h3>Default Delivery Address</h3>
                    <button type="button" className="text-link" onClick={() => setTab('addresses')}>
                      Manage
                    </button>
                  </div>
                  {accountData.addresses[0] ? (
                    <p>
                      <strong>{accountData.addresses[0].label}</strong>
                      <br />
                      {accountData.addresses[0].address_line}, {accountData.addresses[0].locality} —{' '}
                      {accountData.addresses[0].pin}
                    </p>
                  ) : (
                    <p>No saved delivery address yet.</p>
                  )}
                </div>
                <div className="form-card">
                  <div className="panel-head">
                    <h3>Available Offers</h3>
                    <button type="button" className="text-link" onClick={() => setTab('coupons')}>
                      View all ({accountData.coupons.length})
                    </button>
                  </div>
                  {accountData.coupons[0] ? (
                    <p>
                      Use code <strong>{accountData.coupons[0].code}</strong>{' '}
                      {accountData.coupons[0].discount_percent
                        ? `for ${accountData.coupons[0].discount_percent}% off`
                        : accountData.coupons[0].discount_paise
                        ? `for ${money(accountData.coupons[0].discount_paise / 100)} off`
                        : ''}
                    </p>
                  ) : (
                    <p>Check back soon for fresh seasonal offers.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'profile' && (
            <div className="account-stack">
              <form className="form-card checkout-form" onSubmit={saveProfile}>

                <div className="avatar-upload-row">
                  <div className="avatar-preview">
                    {accountData.profile.avatar_url ? (
                      <StoreImage src={accountData.profile.avatar_url} alt="Profile" />
                    ) : (
                      <UserRound size={26} />
                    )}
                  </div>
                  <label className="btn secondary">
                    <Camera size={15} /> {avatarUploading ? <UploadProgress /> : 'Change Photo'}
                    <input
                      type="file" disabled={avatarUploading}
                      accept="image/*"
                      hidden
                      onChange={e => {
                        const f = e.target.files?.[0]
                        if (f) void handleAvatarChange(f)
                      }}
                    />
                  </label>
                </div>

                <label className="field">
                  {<LocalizedText>{"Full Name *"}</LocalizedText>}
                  <input required value={fullName} onChange={e => setFullName(e.target.value)} />
                </label>

                <label className="field">
                  {<LocalizedText>{"Mobile Number (+91) *"}</LocalizedText>}
                  <div className="phone-input-group">
                    <span className="phone-prefix">+91</span>
                    <input
                      required
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={mobile10}
                      onChange={e => setMobile10(formatIndianPhone10(e.target.value))}
                    />
                  </div>
                </label>

                <label className="field">
                  {<LocalizedText>{"Email Address"}</LocalizedText>}
                  <input
                    type="email"
                    value={emailInput}
                    onChange={e => setEmailInput(e.target.value)}
                  />
                </label>

                <label className="field">
                  Preferred Language
                  <select
                    value={language}
                    onChange={e => setLanguage(e.target.value as 'en' | 'bn' | 'hi')}
                  >
                    <option value="en">English</option>
                    <option value="bn">বাংলা (Bengali)</option>
                    <option value="hi">हिन्दी (Hindi)</option>
                  </select>
                </label>

                <button className="btn primary" disabled={busy}>
                  <BusyLabel busy={busy}>Save Profile</BusyLabel>
                </button>
              </form>

              <div className="form-card">
                <h3>Connected Sign-In Methods</h3>
                <p>Link multiple sign-in methods to access this same customer profile.</p>
                <div className="linked-methods">
                  <div className="linked-method-row">
                    <span>
                      <strong>Mobile (+91)</strong>
                      <small>{accountData.profile.mobile_e164 || 'Not linked'}</small>
                    </span>
                    <span className="status-chip">
                      {accountData.profile.mobile_e164 ? 'Linked' : 'Pending'}
                    </span>
                  </div>
                  <div className="linked-method-row">
                    <span>
                      <strong>Google Account</strong>
                      <small>
                        {accountData.user.providers?.includes('google')
                          ? 'Connected for 1-tap sign in'
                          : 'Not connected'}
                      </small>
                    </span>
                    {accountData.user.providers?.includes('google') ? (
                      <span className="status-chip">Connected</span>
                    ) : (
                      <button type="button" className="btn secondary" disabled={linking} onClick={linkGoogleIdentity}>
                        <Link2 size={15} /> {linking ? <AuthLoader /> : 'Link Google'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'reviews' && <MyReviews />}
          {tab === 'orders' && (
            <div className="account-stack">
              <CancelOrderModal order={cancelTarget} open={!!cancelTarget}
                onClose={() => setCancelTarget(null)} onCancelled={() => void onReload()} />
              {ordersError && <p role="alert">{ordersError}</p>}
              <div className="pills">
                {[
                  ['all', `All (${orders.length})`],
                  ['active', `Active (${activeOrders.length})`],
                  ['past', `History (${pastOrders.length})`],
                ].map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={orderFilter === k}
                    className={orderFilter === k ? 'selected' : ''}
                    onClick={() => setOrderFilter(k as 'all' | 'active' | 'past')}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {filteredOrders.length === 0 ? (
                <div className="form-card">
                  <p>No orders found in this view.</p>
                  <Link className="btn primary" to="/shop">
                    {<LocalizedText>{"Shop Fresh Fish"}</LocalizedText>}
                  </Link>
                </div>
              ) : (
                filteredOrders.map(order => {
                  const expanded = expandedOrderId === order.id
                  const active = ACTIVE_ORDER_STATUSES.has(order.status)
                  const eligibility = getCustomerCancellationEligibility({ status: order.status, deliveryDate: order.deliveryDate, now })
                  const image = order.items[0]?.product?.image_path
                  return (
                    <article key={order.id} className="form-card order-history-card">
                      <div className="customer-order">
                        {image ? <StoreImage src={image} alt="" /> : <Fish size={32} />}
                        <div>
                          <strong>#{order.reference}</strong>
                          <p>Delivery · {dateLabel(order.deliveryDate)}</p>
                          <span className="status-chip">{order.status.replaceAll('_', ' ')}</span>
                        </div>
                        <strong>{money(order.totalPaise / 100)}</strong>
                      </div>
                      <div className="order-mini-items">
                        {order.items.map(it => (
                          <span key={it.id} className="mini-item-pill">
                            {it.product?.name?.en ?? 'Fresh Fish'} ({weight(it.grossGrams ?? 500)} ×{' '}
                            {it.quantity ?? 1})
                          </span>
                        ))}
                      </div>
                      <div className="form-actions">
                        <button className="btn secondary" aria-expanded={expanded}
                          onClick={() => setExpandedOrderId(expanded ? null : order.id)}>
                          {expanded ? 'Hide Details' : 'View Details'}
                        </button>
                        {!active && order.items.length > 0 && (
                          <button className="btn secondary" onClick={() => onReorder(order)}>
                            <RotateCcw size={15} />Reorder
                          </button>
                        )}
                        {active && <Link className="btn primary" to={'/order/' + order.reference}>Track Order</Link>}
                        {active && eligibility.eligible && (
                          <button className="btn secondary" onClick={() => setCancelTarget({
                            ...order, deadlineLabel: eligibility.deadline.deadlineLabel,
                            itemsSummary: order.items.map(item => item.product?.name?.en ?? 'Fresh Fish').join(', '),
                          })}>{<LocalizedText>{"Cancel Order"}</LocalizedText>}</button>
                        )}
                        {active && !eligibility.eligible && <OrderSupport reference={order.reference} cutoffClosed={!eligibility.deadline.allowed} />}
                      </div>
                      {(order.status === 'cancelled' || !!order.refundAmountPaise) && <RefundSummary reference={order.reference} />}
                      {order.status === 'delivered' && <OrderReviews order={order.id} />}
                      {expanded && (
                        <div className="order-expanded-details">
                          {order.address && (
                            <p className="muted-line">
                              <MapPin size={14} /> {order.address.address_line}, {order.address.locality} —{' '}
                              {order.address.pin}
                            </p>
                          )}
                          <OrderTrackingTimeline
                            status={order.status}
                            paymentStatus={order.paymentStatus}
                            createdAt={order.createdAt}
                            history={order.history}
                          />
                        </div>
                      )}
                    </article>
                  )
                })
              )}
            </div>
          )}

          {tab === 'addresses' && (
            <div className="account-stack">
              <div className="panel-head">
                <button type="button" className="btn primary" onClick={openNewAddress}>
                  <Plus size={16} /> Add New Address
                </button>
              </div>

              {addrFormOpen && (
                <form ref={addressForm} className="form-card checkout-form address-editor" onSubmit={saveAddress}>
                  <div className="panel-head">
                    <h3>{editingAddrId ? 'Edit Address' : 'New Delivery Address'}</h3>
                    <button type="button" className="btn secondary" disabled={gpsStatus.startsWith('Detecting')} onClick={detectGps}>
                      <LocateFixed size={15} /> Detect GPS
                    </button>
                  </div>
                  {mapOpen ? <AddressMap selectedLat={addrLat} selectedLng={addrLng} onSelectLocation={(lat,lng)=>{gpsRequest.current++;setGpsStatus('');setAddrLat(lat);setAddrLng(lng)}} /> : (
                <button type="button" className="btn secondary full" onClick={() => setMapOpen(true)}>
                  Select Location on Map
                </button>
              )}
                  {gpsStatus && <p className="notice">{gpsStatus}</p>}

                  <div className="pills">
                    {(['Home', 'Work', 'Other'] as const).map(lbl => (
                      <button
                        key={lbl}
                        type="button"
                        className={addrLabel === lbl ? 'selected' : ''}
                        onClick={() => setAddrLabel(lbl)}
                      >
                        {lbl === 'Home' ? <Home size={14} /> : lbl === 'Work' ? <Briefcase size={14} /> : <MapPin size={14} />}
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="address-two-col">
                    <label className="field">
                      Service Zone & PIN *
                      <select
                        required
                        value={addrZoneId}
                        onChange={e => {
                          const z = activeZones.find(item => item.id === e.target.value)
                          setAddrZoneId(e.target.value)
                          setAddrPin(z?.pin ?? '')
                          const firstLoc = deliveryCtx.localities.find(
                            l => l.zoneId === e.target.value && l.active && !l.archived
                          )
                          setAddrLocalityId(firstLoc?.id ?? '')
                        }}
                      >
                        {activeZones.map(z => (
                          <option key={z.id} value={z.id}>
                            {z.name} ({z.pin})
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="field">
                      PIN Code *
                      <input
                        required
                        pattern="\d{6}"
                        maxLength={6}
                        value={addrPin}
                        onChange={e => setAddrPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      />
                    </label>
                  </div>

                  {zoneLocalities.length > 0 && (
                    <label className="field">
                      Locality / Neighbourhood *
                      <select
                        required
                        value={addrLocalityId}
                        onChange={e => setAddrLocalityId(e.target.value)}
                      >
                        {zoneLocalities.map(loc => (
                          <option key={loc.id} value={loc.id}>
                            {loc.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <div className="address-two-col">
                    <label className="field">
                      House / Flat No *
                      <input required value={addrHouse} onChange={e => setAddrHouse(e.target.value)} />
                    </label>
                    <label className="field">
                      Building / Apartment
                      <input value={addrBuilding} onChange={e => setAddrBuilding(e.target.value)} />
                    </label>
                  </div>

                  <label className="field">
                    Street / Road *
                    <input required value={addrStreet} onChange={e => setAddrStreet(e.target.value)} />
                  </label>

                  <div className="address-two-col">
                    <label className="field">
                      Landmark
                      <input value={addrLandmark} onChange={e => setAddrLandmark(e.target.value)} />
                    </label>
                    <label className="field">
                      Delivery Instructions
                      <input value={addrInstructions} onChange={e => setAddrInstructions(e.target.value)} />
                    </label>
                  </div>

                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={addrDefault}
                      onChange={e => setAddrDefault(e.target.checked)}
                    />
                    <span>Set as default delivery address</span>
                  </label>

                  <div className="form-actions">
                    <button type="button" className="btn secondary" onClick={() => setAddrFormOpen(false)}>
                      {<LocalizedText>{"Cancel"}</LocalizedText>}
                    </button>
                    <button className="btn primary" disabled={busy}>
                      <BusyLabel busy={busy}>Save Address</BusyLabel>
                    </button>
                  </div>
                </form>
              )}

              <div className="address-list">
                {accountData.addresses.length === 0 ? (
                  <div className="form-card">
                    <p>No saved delivery addresses yet. Add your Agarpara, Sodepur, Kamarhati, or Belghoria address.</p>
                  </div>
                ) : (
                  accountData.addresses.map(addr => (
                    <article key={addr.id} className="form-card address-card">
                      <div className="panel-head">
                        <div>
                          <strong>{addr.label}</strong>
                          {addr.is_default && <span className="status-chip">{<LocalizedText>{"Default"}</LocalizedText>}</span>}
                        </div>
                        <div className="form-actions">
                          {!addr.is_default && (
                            <button
                              type="button"
                              className="btn secondary"
                              onClick={() => void setDefaultAddress(addr.id)}
                            >
                              {<LocalizedText>{"Set Default"}</LocalizedText>}
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon"
                            aria-label="Edit address"
                            onClick={() => openEditAddress(addr)}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon"
                            aria-label="Delete address"
                            onClick={() => {
                              setDeleteId(addr.id)
                              confirmation.current?.showModal()
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                      <p style={{ marginBottom: 0 }}>
                        {addr.address_line}
                        <br />
                        {addr.locality} — PIN {addr.pin}
                      </p>
                    </article>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'wishlist' && (
            <div className="account-stack">

              {wishlistProducts.length === 0 ? (
                <div className="form-card">
                  <p>You haven&apos;t saved any fish yet.</p>
                  <Link className="btn primary" to="/shop">
                    Browse Catalog
                  </Link>
                </div>
              ) : (
                <div className="wishlist-grid">
                  {wishlistProducts.map(product => (
                    <article key={product.id} className="form-card wishlist-item">
                      <div>
                        <strong>{product.name}</strong>
                        <p>{money(product.price)} / kg</p>
                      </div>
                      <div className="form-actions">
                        <Link className="btn primary" to={`/product/${product.slug}`}>
                          View & Order
                        </Link>
                        <button
                          type="button"
                          className="btn secondary"
                          onClick={() => onToggleWishlist(product.id)}
                        >
                          {<LocalizedText>{"Remove"}</LocalizedText>}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'coupons' && (
            <div className="account-stack">

              {accountData.coupons.length === 0 ? (
                <div className="form-card">
                  <p>No active coupons right now.</p>
                </div>
              ) : (
                accountData.coupons.map(c => (
                  <article key={c.id} className="form-card coupon-card">
                    <div>
                      <strong>{c.code}</strong>
                      <p>
                        {c.discount_percent
                          ? `${c.discount_percent}% OFF`
                          : c.discount_paise
                          ? `${money(c.discount_paise / 100)} OFF`
                          : 'Special offer'}{' '}
                        · Min order {money((c.minimum_order_paise || 0) / 100)}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => {
                        void navigator.clipboard?.writeText(c.code)
                        setCopiedCode(c.code)
                        setTimeout(() => setCopiedCode(''), 2000)
                      }}
                    >
                      <Copy size={15} /> {copiedCode === c.code ? 'Copied!' : 'Copy Code'}
                    </button>
                  </article>
                ))
              )}
            </div>
          )}

          {tab === 'notifications' && (
            <div className="account-stack">
              <div className="panel-head">

                {unreadNotifs > 0 && (
                  <button type="button" className="btn secondary" onClick={() => void markNotificationsRead()}>
                    Mark all read
                  </button>
                )}
              </div>
              {accountData.notifications.length === 0 ? (
                <div className="form-card">
                  <p>No notifications yet. Order updates appear here in real time.</p>
                </div>
              ) : (
                accountData.notifications.map(n => (
                  <article key={n.id} className={`form-card ${!n.read_at ? 'notif-unread' : ''}`}>
                    <strong>{n.payload?.title ?? 'Order Update'}</strong>
                    <p>{n.payload?.message}</p>
                    <small>{new Date(n.created_at).toLocaleString('en-IN')}</small>
                  </article>
                ))
              )}
            </div>
          )}

          {tab === 'support' && (
            <div className="account-stack">
              <form className="form-card checkout-form" onSubmit={submitTicket}>

                <label className="field">
                  Category
                  <select value={ticketCategory} onChange={e => setTicketCategory(e.target.value)}>
                    <option value="order">Order & Delivery</option>
                    <option value="quality">Freshness & Quality</option>
                    <option value="payment">Payment & Refund</option>
                    <option value="account">Account & Address</option>
                  </select>
                </label>
                {orders.length > 0 && (
                  <label className="field">
                    Related Order (Optional)
                    <select value={ticketOrderId} onChange={e => setTicketOrderId(e.target.value)}>
                      <option value="">None</option>
                      {orders.map(o => (
                        <option key={o.id} value={o.id}>
                          {o.reference} ({dateLabel(o.deliveryDate)})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="field">
                  Subject *
                  <input
                    required
                    placeholder="Briefly describe your issue"
                    value={ticketSubject}
                    onChange={e => setTicketSubject(e.target.value)}
                  />
                </label>
                <label className="field">
                  {<LocalizedText>{"Details"}</LocalizedText>}
                  <textarea
                    rows={3}
                    placeholder="Share any helpful details…"
                    value={ticketDesc}
                    onChange={e => setTicketDesc(e.target.value)}
                  />
                </label>
                <button className="btn primary" disabled={busy}>
                  <BusyLabel busy={busy}>Submit Request</BusyLabel>
                </button>
              </form>

              <div className="form-card">
                <h3>Your Support Requests</h3>
                {accountData.tickets.length === 0 ? (
                  <p>No support requests yet.</p>
                ) : (
                  <ul className="purchase">
                    {accountData.tickets.map(t => (
                      <li key={t.id}>
                        <span>
                          <strong>{t.subject}</strong>
                          <small>{t.category} · {new Date(t.created_at).toLocaleDateString('en-IN')}</small>
                          {t.resolution_note && <small>Resolution: {t.resolution_note}</small>}
                        </span>
                        <span className="status-chip">{t.status.replaceAll('_', ' ')}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {tab === 'privacy' && (
            <div className="account-stack">
              <div className="form-card">
                <h2>Privacy & Communication Preferences</h2>
                <div className="privacy-toggles">
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={accountData.profile.sms_opt_in ?? true}
                      onChange={e => void updatePrivacyPref('smsOptIn', e.target.checked)}
                    />
                    <span>Receive SMS order & delivery alerts</span>
                  </label>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={accountData.profile.whatsapp_opt_in ?? true}
                      onChange={e => void updatePrivacyPref('whatsappOptIn', e.target.checked)}
                    />
                    <span>Receive WhatsApp morning market updates</span>
                  </label>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={accountData.profile.email_opt_in ?? true}
                      onChange={e => void updatePrivacyPref('emailOptIn', e.target.checked)}
                    />
                    <span>Receive email order invoices & receipts</span>
                  </label>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={accountData.profile.marketing_opt_in ?? false}
                      onChange={e => void updatePrivacyPref('marketingOptIn', e.target.checked)}
                    />
                    <span>Receive seasonal fish arrival offers</span>
                  </label>
                </div>
              </div>

              <form className="form-card checkout-form danger-card" onSubmit={requestAccountDeletion}>
                <h3>Request Account Deletion</h3>
                {accountData.profile.deletion_requested_at ? (
                  <p>
                    Your deletion request was submitted on{' '}
                    <strong>
                      {new Date(accountData.profile.deletion_requested_at).toLocaleDateString('en-IN')}
                    </strong>
                    . Our team will process it shortly.
                  </p>
                ) : (
                  <>
                    <p>
                      You can request permanent deletion of your RojFresh profile and saved addresses.
                      Past order invoices required for tax compliance are retained anonymously.
                    </p>
                    <label className="field">
                      Reason (Optional)
                      <input
                        value={deletionReason}
                        onChange={e => setDeletionReason(e.target.value)}
                        placeholder="Why are you leaving?"
                      />
                    </label>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={confirmDelete}
                        onChange={e => setConfirmDelete(e.target.checked)}
                      />
                      <span>I understand this will schedule my account for deletion.</span>
                    </label>
                    <button
                      className="btn secondary"
                      disabled={!confirmDelete || busy}
                    >
                      <BusyLabel busy={busy}>Submit Deletion Request</BusyLabel>
                    </button>
                  </>
                )}
              </form>
            </div>
          )}
        </div>
    </section>
  )
}
