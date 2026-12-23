'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { ArrowLeft, ArrowRight, Bell, Heart, Headphones, Mail, MapPin, ShoppingBag, UserPlus, UserRound } from 'lucide-react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { AuthLoader } from '@/components/loading'
import './guest-account.css'
import { AppearanceSelector } from '@/components/layout/StorefrontTheme'

const shortcuts = [
  { label: 'Track Orders', path: '/account/orders', Icon: ShoppingBag },
  { label: 'Saved Addresses', path: '/account/addresses', Icon: MapPin },
  { label: 'Wishlist', path: '/account/wishlist', Icon: Heart },
  { label: 'Order Updates', path: '/account/notifications', Icon: Bell },
]

export function GuestAccount({ onGoogle, googleBusy, error, onSignIn, destination }: {
  onGoogle: () => void
  googleBusy: boolean
  error: string
  onSignIn: (mode: 'signin' | 'signup', destination: string) => void
  destination: string
}) {
  const router = useRouter()
  return (
    <section className="guest-account">
      <div className="guest-account-inner">
        <header className="guest-account-header">
          <button type="button" aria-label="Go back" onClick={() => window.history.length > 1 ? router.back() : router.push('/')}>
            <ArrowLeft size={17} />
          </button>
          <h1>{<LocalizedText>{"My Account"}</LocalizedText>}</h1>
          <Link href="/#faq" aria-label="Help and support"><Headphones size={17} /></Link>
        </header>
        <div className="guest-account-hero">
          <div className="guest-account-intro">
            <h2>Sign in to <span className="guest-wordmark">Roj<i>Fresh</i></span></h2>
            <p>Manage your orders, saved addresses, wishlist, and get real-time updates.</p>
          </div>
        </div>
        <div className="guest-account-card">
          <div className="guest-account-avatar" aria-hidden="true"><UserRound size={29} strokeWidth={1.9} /></div>
          <h2>Welcome Back!</h2>
          <p>Sign in to your account or create a new one<br className="guest-account-break" /> to start shopping fresh.</p>
          {error && <div className="guest-account-error" role="alert">{error}</div>}
          <div className="guest-account-actions">
            <button type="button" className="guest-google" onClick={onGoogle} disabled={googleBusy}>
              <span className="guest-google-mark" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="19" height="19">
                  <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.07.72-2.44 1.16-4.07 1.16-3.13 0-5.79-2.11-6.73-4.96H1.29v3.09C3.26 21.07 7.31 24 12 24z"/>
                  <path fill="#FBBC05" d="M5.27 14.29a7.18 7.18 0 0 1 0-4.58V6.62H1.29a11.98 11.98 0 0 0 0 10.76l3.98-3.09z"/>
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.2 0 12 0 7.31 0 3.26 2.93 1.29 6.62l3.98 3.09C6.21 6.86 8.87 4.75 12 4.75z"/>
                </svg>
              </span>
              {googleBusy ? <AuthLoader /> : 'Continue with Google'}
              <ArrowRight className="guest-google-arrow" size={17} />
            </button>
            <button type="button" className="guest-email" onClick={() => onSignIn('signin', destination)}>
              <Mail size={16} /> Continue with Email
            </button>
            <div className="guest-account-divider"><span>or</span></div>
            <button type="button" className="guest-create" onClick={() => onSignIn('signup', destination)}>
              <UserPlus size={17} /> {<LocalizedText>{"Create New Account"}</LocalizedText>}
            </button>
          </div>
        </div>
        <nav className="guest-account-shortcuts" aria-label="Account shortcuts">
          {shortcuts.map(({ label, path, Icon }) => (
            <button type="button" key={path} onClick={() => onSignIn('signin', path)}>
              <span><Icon size={21} strokeWidth={1.8} /></span>
              <small>{label}</small>
            </button>
          ))}
        </nav>
        <AppearanceSelector />
      </div>
    </section>
  )
}
