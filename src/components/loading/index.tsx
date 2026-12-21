import Image from 'next/image'
import { MapPin, Package, ShieldCheck, ShoppingBasket } from 'lucide-react'
import type { ReactNode } from 'react'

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
      <svg viewBox="0 0 160 160" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="1.5">
          {[0, 1, 2].map((i) => (
            <circle
              className="rf-ring"
              key={i}
              cx="80"
              cy="80"
              r="69"
              style={{ animationDelay: -i * 0.94 + 's' }}
            />
          ))}
          {[116, 127, 111, 121].map((x, i) => (
            <circle
              className="rf-bubble"
              key={i}
              cx={x}
              cy="74"
              r={2 + (i % 3)}
              style={{ animationDelay: -i * 0.54 + 's' }}
            />
          ))}
        </g>
        <g className="rf-fish" fill="currentColor">
          <path
            fill="#52b7e9"
            d="M66 68Q70 54 87 54L93 66M79 94L72 107Q88 105 92 93"
          />
          <path
            className="rf-tail"
            d="M57 80Q46 67 30 65Q41 80 30 96Q48 92 57 80"
          />
          <path d="M49 80Q83 40 121 79Q88 119 49 80" />
          <path fill="#92dbfb" d="M55 84Q87 98 117 83Q88 112 55 84" />
          <path fill="#003b73" d="M86 81Q79 82 71 76Q73 87 86 81" />
          <path
            d="M97 70Q89 80 97 89"
            stroke="white"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="106" cy="76" r="4" fill="white" />
          <circle cx="107" cy="76" r="2" fill="#003b73" />
        </g>
      </svg>
      <Image unoptimized src="/rojfresh.svg" width={180} height={48} alt="RojFresh" />
      <span>Bringing freshness to your doorstep.</span>
      <Tide />
    </div>
  )
}

export function PageLoader() {
  return (
    <span role="status" aria-label="Loading RojFresh page" className="rf-page">
      <Tide />
    </span>
  )
}
export function ButtonLoader({ label = 'Working' }: { label?: string }) {
  return (
    <span className="rf-dots" role="status" aria-label={label}>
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
      Checking your cart
    </div>
  )
}
export function CheckoutLoader() {
  return (
    <div role="status" className="rf-state">
      <Package className="rf-box" />
      Preparing checkout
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
      Connecting to Google
      <Tide />
    </span>
  )
}
export function PaymentLoader() {
  return (
    <span className="rf-payment" role="status">
      <ShieldCheck size={18} />
      Submitting payment details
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
      {placing ? 'Placing order' : 'Checking delivery status'}
    </span>
  )
}
function bars(count: number) {
  return Array.from({ length: count }, (_, i) => <i key={i} />)
}
export function ProductSkeleton({ count = 4 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="rf-card"
          role={i === 0 ? 'status' : undefined}
          aria-label={i === 0 ? 'Loading products' : undefined}
        >
          {bars(4)}
        </div>
      ))}
    </>
  )
}
export function CategorySkeleton() {
  return (
    <div
      className="rf-categories"
      role="status"
      aria-label="Loading categories"
    >
      {bars(8)}
    </div>
  )
}
export function DashboardSkeleton({ orders = false }: { orders?: boolean }) {
  return (
    <div
      className="rf-dashboard"
      role="status"
      aria-label={orders ? 'Loading orders' : 'Loading dashboard'}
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
