'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import type { RefObject } from 'react'
import {
  ArrowRight, ClipboardList, Fish, Headset, MapPin, PackageCheck,
  Scissors, ShoppingBag, Sunrise, Target, Telescope,
} from 'lucide-react'
import { StoreImage } from '@/components/shared/StoreImage'
import { Overlay } from '@/components/ui/Overlay'
import { Link } from '@/components/shared/Link'

const reasons = [
  { icon: Fish, title: 'Market-Fresh Fish', text: 'Fresh fish sourced with care for your kitchen.' },
  { icon: Scissors, title: 'Careful Cleaning and Preparation', text: 'Prepared according to your selected cutting preferences.' },
  { icon: PackageCheck, title: 'Hygienic Packaging', text: 'Carefully packed for the journey to your doorstep.' },
  { icon: Sunrise, title: 'Morning Delivery', text: 'Receive your order the next morning in available areas.' },
  { icon: ShoppingBag, title: 'Convenient Online Ordering', text: 'Choose your favourite fish from home.' },
  { icon: Headset, title: 'Customer-Focused Service', text: 'Our team is here to help with your questions.' },
]

type AboutAction = 'process' | 'areas' | 'contact'

export default function AboutPopup({ open, close, returnFocus, onAfterClose, openPopup, areas, areasLoading, areasError }: {
  open: boolean
  close: () => void
  returnFocus: RefObject<HTMLElement | null>
  onAfterClose: () => void
  openPopup: (next: AboutAction) => void
  areas: string[]
  areasLoading: boolean
  areasError: boolean
}) {
  return <Overlay title="About Us" variant="about" open={open} onClose={close}
    returnFocus={returnFocus} onAfterClose={onAfterClose}>
    <div className="about-scroll">
      <section className="about-hero" aria-labelledby="about-heading">
        <div className="about-intro">
          <StoreImage src="/rojfresh.svg" width={138} height={44} alt="RojFresh" />
          <p className="about-eyebrow">About RojFresh</p>
          <h2 id="about-heading">Fresh from Market to Your Kitchen.</h2>
          <p className="about-subtitle">Order today. Enjoy fresh fish tomorrow morning.</p>
        </div>
        <div className="about-photo">
          <StoreImage src="/fish/editorial-hero.webp" width={1400} height={1050}
            sizes="(max-width: 639px) 100vw, 50vw" alt="Fresh fish and prawns on ice" loading="lazy" />
        </div>
      </section>
      <div className="about-body">
        <section className="about-story">
          <p className="about-eyebrow">Our story</p>
          <h3>Fresh fish, made simpler.</h3>
          <p>RojFresh was created with a simple idea — making fresh fish shopping easier for every household.</p>
          <p>Instead of visiting crowded fish markets, customers can order their favourite fish online and receive it the next morning within our available delivery areas.</p>
          <p>We focus on freshness, careful preparation, hygienic packaging and convenient doorstep delivery.</p>
        </section>
        <div className="about-purpose">
          <section>
            <Target size={23} aria-hidden="true" />
            <h3>Our Mission</h3>
            <p>To make buying fresh fish online simple, convenient and reliable for every household we serve.</p>
          </section>
          <section>
            <Telescope size={23} aria-hidden="true" />
            <h3>Our Vision</h3>
            <p>To become a trusted local brand for fresh food and everyday essentials, starting with fresh fish.</p>
          </section>
        </div>
        <section className="about-benefits">
          <p className="about-eyebrow">The RojFresh experience</p>
          <h3>Why Choose RojFresh?</h3>
          <ul>{reasons.map(({ icon: Icon, title, text }) => <li key={title}>
            <Icon size={22} aria-hidden="true" />
            <div><h4>{title}</h4><p>{text}</p></div>
          </li>)}</ul>
        </section>
        <section className="about-promise">
          <p className="about-eyebrow">Our promise</p>
          <h3>Freshness in every order. Care in every delivery.</h3>
        </section>
        <section className="about-local">
          <p className="about-eyebrow">Our community</p>
          <h3>Proudly Serving Our Neighbourhoods.</h3>
          {areas.length ? <ul>{areas.map(area => <li key={area}><MapPin size={16} aria-hidden="true" />{area}</li>)}</ul>
            : <p role="status">{areasLoading ? 'Loading delivery areas…' : areasError
              ? 'Delivery areas could not be loaded.' : 'No delivery areas are available right now.'}</p>}
          <button type="button" className="about-text-button" onClick={() => openPopup('areas')}>
            View Delivery Areas <ArrowRight size={17} aria-hidden="true" />
          </button>
        </section>
        <div className="about-actions">
          <Link to="/shop" onClick={close}><Fish size={18} aria-hidden="true" />Explore Fresh Fish</Link>
          <button type="button" onClick={() => openPopup('process')}><ClipboardList size={18} aria-hidden="true" />{<LocalizedText>{"Our Process"}</LocalizedText>}</button>
          <button type="button" onClick={() => openPopup('contact')}><Headset size={18} aria-hidden="true" />Contact Us</button>
        </div>
      </div>
    </div>
  </Overlay>
}
