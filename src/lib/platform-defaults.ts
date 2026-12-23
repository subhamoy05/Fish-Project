import type {
  FeatureFlagsConfig,
  HomepageBanner,
  OperatingSettingsConfig,
  PaymentSettingsConfig,
  WebsiteContentConfig,
} from './platform-types'
import { BRAND } from './brand'
import { matchingFishImage } from './fish-images'

export const defaultWebsiteContent: WebsiteContentConfig = {
  announcementPrefix: 'Order Today',
  announcementHighlight: 'Fresh Delivery Tomorrow Morning',
  hero: {
    kicker: 'MARKET FRESH · KOLKATA',
    headlinePrefix: 'Order Today.',
    headlineEmphasis: 'Fresh Tomorrow.',
    subtitle:
      'Discover premium fresh fish, carefully cleaned, expertly prepared and delivered to your doorstep the next morning.',
    primaryCtaLabel: 'Shop Fresh Fish',
    primaryCtaHref: '/shop',
    secondaryCtaLabel: 'Explore Fish',
    secondaryCtaHref: '/#categories',
  },
  trustBadges: [
    { id: 'sourced', icon: 'fish', label: 'Freshly Sourced' },
    { id: 'cleaned', icon: 'badge', label: 'Hygienically Cleaned' },
    { id: 'cuts', icon: 'scissors', label: 'Custom Cutting' },
    { id: 'delivery', icon: 'truck', label: 'Morning Delivery' },
    { id: 'checkout', icon: 'shield', label: 'Verified Ordering' },
  ],
  categoriesEyebrow: 'The fish counter',
  categoriesTitle: 'Find your favorite',
  catchEyebrow: 'The market edit',
  catchTitle: "Today's Catch",
  catchSubtitle: 'Fresh favorites for your next meal.',
  journeyEyebrow: 'The Freshness Journey',
  journeyTitle: 'Ordered Today. Freshly Sourced Tomorrow.',
  journeyImagePath: '/fish/market.webp',
  journeySteps: [
    { title: 'Place your order', copy: 'Choose your fish, weight and preferred cut today.' },
    { title: 'At the market', copy: 'The next morning, we buy fish directly from the market to fill confirmed orders.' },
    { title: 'Your preferred cut', copy: 'We clean your fish and cut it the way you asked.' },
    { title: 'Packed for dispatch', copy: 'We hygienically pack your prepared fish for delivery.' },
    { title: 'At your door', copy: 'Your fresh fish arrives that same morning.' },
  ],
  aboutEyebrow: 'Why RojFresh',
  aboutTitle: 'Good fish starts at the market.',
  aboutBody:
    'RojFresh brings the rhythm of the Bengali fish market to your kitchen. Order the amount you need, pick your preparation, and see exactly when your fish is due to arrive.',
  aboutPoints: ['Daily market sourcing', 'Prepared to order', 'Clear delivery windows'],
  faqEyebrow: 'Customer Help',
  faqTitle: 'Frequently Asked Questions',
  faqs: [
    {
      question: 'When will my order arrive?',
      answer:
        'Order before the daily cutoff for the next morning. At or after close of ordering, delivery moves two calendar days out. Your exact date is shown at checkout.',
    },
    {
      question: 'Can I choose how my fish is cut?',
      answer:
        'Yes. Choose Whole Fish, Curry Cut, Cleaned Fish, Fry Cut or Large Pieces depending on the fish variety in the product details.',
    },
    {
      question: 'How much does delivery cost?',
      answer:
        'Delivery fees, minimum order amounts and free delivery thresholds depend on your selected service area. Your cart shows the exact charge before checkout.',
    },
    {
      question: 'How do I pay?',
      answer:
        'Choose from the enabled payment methods at checkout, including Cash on Delivery or supported UPI/online payment options.',
    },
  ],
  contact: {
    email: 'hello@rojfresh.in',
    phone: '+91 83910 08143',
    location: 'Kolkata, West Bengal',
    instagramUrl: 'https://www.instagram.com/',
    whatsappUrl: '',
    footerTagline: 'Market-fresh fish, prepared with care and delivered by morning.',
  },
}

export const defaultHomepageBanners: HomepageBanner[] = [
  {
    id: 'premium-selection',
    slug: 'premium-selection',
    placement: 'premium_section',
    eyebrow: 'Premium Selection',
    title: 'The fish worth planning a meal around.',
    subtitle: 'Discover rich Hilsa, delicate Bhetki and silver Pomfret. Choose the cut that suits your recipe.',
    ctaLabel: 'Explore fish',
    ctaHref: '/shop',
    imagePath: '/fish/hilsa.webp',
    active: true,
    sortOrder: 1,
  },
  {
    id: 'delivery-offer',
    slug: 'delivery-offer',
    placement: 'offer_banner',
    eyebrow: 'Fresh Catch Offer',
    title: 'Free morning delivery on qualifying orders',
    subtitle: 'Delivery charges and free-delivery thresholds are visible before you place your order.',
    ctaLabel: 'Shop the catch',
    ctaHref: '/shop',
    imagePath: '/fish/rohu.webp',
    active: true,
    sortOrder: 2,
  },
]

export const defaultOperatingSettings: OperatingSettingsConfig = {
  storeOpen: true,
  cutoff: '22:00',
  deliveryStart: '07:00',
  deliveryEnd: '11:00',
  dailyCapacity: 30,
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  holidays: [],
  suspended: false,
  businessName: BRAND.name,
  legalName: 'TazaMachh Fresh Foods',
  gstNumber: '',
  fssaiLicense: '',
}

export const defaultPaymentSettings: PaymentSettingsConfig = {
  codEnabled: true,
  codLabel: 'Cash on Delivery',
  codDescription: 'Pay in cash or UPI upon morning doorstep delivery.',
  onlineEnabled: false,
  onlineLabel: 'UPI / Online Payment',
  onlineDescription: 'Pay via UPI reference at checkout (verified upon order confirmation).',
  upiId: '',
  currency: 'INR',
}

export const defaultFeatureFlags: FeatureFlagsConfig = {
  reviewsEnabled: true,
  couponsEnabled: true,
  customerAccountsEnabled: true,
  wishlistEnabled: true,
  maintenanceMode: false,
  maintenanceMessage: 'We are updating our morning catch. Please check back shortly.',
}

export function computeEffectivePricePaise(
  sellingPricePaise: number,
  discountPercent = 0,
  discountPaise = 0
) {
  if (!Number.isFinite(sellingPricePaise) || sellingPricePaise <= 0) return 0
  let result = sellingPricePaise
  if (discountPercent > 0) {
    result = Math.round(result * (100 - Math.min(95, Math.max(0, discountPercent))) / 100)
  }
  if (discountPaise > 0) {
    result = Math.max(0, result - discountPaise)
  }
  return result
}

export function resolveProductImageSrc(imagePath?: string | null, slug?: string) {
  const trimmed = imagePath?.trim()
  // The launch catalog used a shared pending-photo upload until photos were ready.
  if (!trimmed || /(?:launch-photo-pending|photo-pending)(?:\.|[/?#]|$)/i.test(trimmed)) {
    const localPhoto = matchingFishImage(slug)
    if (localPhoto) return localPhoto
  }
  if (trimmed) {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/')) {
      return trimmed
    }
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '')
    if (base) {
      return `${base}/storage/v1/object/public/product-images/${trimmed.replace(/^\/+/, '')}`
    }
  }
  if (slug) return `/fish/${slug}.webp`
  return '/fish/rohu.webp'
}
