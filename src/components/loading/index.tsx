'use client'

import Image from 'next/image'
import { MapPin, Package, ShieldCheck, ShoppingBasket } from 'lucide-react'
import type { ReactNode } from 'react'
import { Text, useLanguage } from '@/lib/i18n'

function Tide({ value }: { value?: number }) {
  return (
    <span aria-hidden="true" className="rf-tide">
      <span
        style={
          value === undefined
            ? undefined
            : { width: value + '%', animation: 'none' }
        }
      />
    </span>
  )
}

export function BrandLoader() {
  return (
    <div className="rf-brand" role="status">
      <div className="rf-brand-mark">
        <Image unoptimized src="/rojfresh.svg" width={180} height={48} alt="RojFresh" />
        <span className="rf-ripple" aria-hidden="true" />
      </div>
      <span><Text>Freshness is on its way.</Text></span>
      <Tide />
    </div>
  )
}

export function PageLoader() {
  const { t } = useLanguage()
  return (
    <span role="status" aria-label={t('Loading RojFresh page')} className="rf-page">
      <Tide />
    </span>
  )
}
export function ButtonLoader({ label = 'Working' }: { label?: string }) {
  const { t } = useLanguage()
  return (
    <span className="rf-dots" role="status" aria-label={t(label)}>
      <i />
      <i />
      <i />
    </span>
  )
}
export function BusyLabel({
  busy,
  children,
}: {
  busy: boolean
  children: ReactNode
}) {
  return (
    <span className="rf-label">
      <span style={{ visibility: busy ? 'hidden' : undefined }}>
        {children}
      </span>
      {busy && <ButtonLoader />}
    </span>
  )
}
export function UploadProgress({ percent }: { percent?: number }) {
  const value =
    percent !== undefined && Number.isFinite(percent)
      ? Math.max(0, Math.min(100, percent))
      : undefined
  return (
    <span
      role="progressbar"
      aria-label="Photo upload"
      aria-valuenow={value}
      className="rf-upload"
    >
      Uploading{value === undefined ? '…' : ' ' + Math.floor(value) + '%'}
      <Tide value={value} />
    </span>
  )
}
export function CartLoader() {
  return (
    <div role="status" className="rf-state">
      <ShoppingBasket className="rf-basket" />
      <Text>Checking your cart</Text>
    </div>
  )
}
export function CheckoutLoader() {
  return (
    <div role="status" className="rf-state">
      <Package className="rf-box" />
      <Text>Preparing checkout</Text>
    </div>
  )
}
export function LocationLoader() {
  return (
    <span role="status" aria-label="Locating you" className="rf-pin">
      <MapPin size={18} />
    </span>
  )
}
export function AuthLoader() {
  return (
    <span className="rf-auth" role="status">
      <Text>Connecting to Google</Text>
      <Tide />
    </span>
  )
}
export function PaymentLoader() {
  return (
    <span className="rf-payment" role="status">
      <ShieldCheck size={18} />
      <Text>Submitting payment details</Text>
      <Tide />
    </span>
  )
}
export function DeliveryLoader({ placing = false }: { placing?: boolean }) {
  return (
    <span className="rf-ride" role="status">
      <svg
        viewBox="0 0 52 32"
        width="42"
        aria-hidden="true"
        stroke="currentColor"
        strokeWidth="2.6"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="13" cy="25" r="5" />
        <circle cx="40" cy="25" r="5" />
        <path d="M4 21Q6 15 13 15H22L27 22H31L36 13M30 5H35L40 24M36 8H40M13 25H29M18 14H25" />
        <rect x="5" y="4" width="12" height="10" rx="2" />
        <path d="M11 4V8" />
      </svg>
      <Text>{placing ? 'Placing order' : 'Checking delivery status'}</Text>
    </span>
  )
}
function bars(count: number) {
  return Array.from({ length: count }, (_, i) => <i key={i} />)
}
export function ProductSkeleton({ count = 4 }: { count?: number }) {
  const { t } = useLanguage()
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="rf-product-placeholder"
          role={i === 0 ? 'status' : undefined}
          aria-label={i === 0 ? t('Loading products') : undefined}
        >
          <div className="rf-product-image" />
          <div className="rf-product-copy">
            <i /><i /><div><i /><i /></div><i />
          </div>
        </div>
      ))}
    </>
  )
}
export function CategorySkeleton() {
  const { t } = useLanguage()
  return (
    <div
      className="rf-categories"
      role="status"
      aria-label={t('Loading categories')}
    >
      {Array.from({ length: 7 }, (_, i) => <span key={i}><i /><i /></span>)}
    </div>
  )
}
export function CategoryPageSkeleton() {
  const { t } = useLanguage()
  return (
    <div className="wrap category-page-skeleton" role="status" aria-label={t('Loading categories')} aria-busy="true">
      <div aria-hidden="true">
        <CategorySkeleton />
        <div className="category-skeleton-tools"><i /><i /><i /></div>
        <div className="catch-grid"><ProductSkeleton count={10} /></div>
      </div>
    </div>
  )
}
export function DashboardSkeleton({ orders = false }: { orders?: boolean }) {
  const { t } = useLanguage()
  return (
    <div
      className="rf-dashboard"
      role="status"
      aria-label={t(orders ? 'Loading orders' : 'Loading dashboard')}
    >
      {orders ? (
        Array.from({ length: 3 }, (_, i) => (
          <div className="rf-order" key={i}>
            {bars(3)}
          </div>
        ))
      ) : (
        <>
          <div className="rf-stats">{bars(4)}</div>
          <div className="rf-chart">
            {[40, 65, 38, 80, 58, 72, 96, 68, 89, 74, 95, 85].map((h, i) => (
              <i key={i} style={{ height: h + '%' }} />
            ))}
          </div>
          <div className="rf-table">{bars(6)}</div>
        </>
      )}
    </div>
  )
}
