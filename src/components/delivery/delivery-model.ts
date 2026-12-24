export type DeliveryRow = {
  id: string; reference: string; date: string; slot?: string; area?: string
  status: string; stage: string; attempt: string; revision: string; proof: boolean
  verified: boolean; issue?: string; due: number; total: number; assignedAt?: string
  paymentMethod?: string; cash?: { state: string; amount: number; received?: string }
  items: { name: string; qty: number; grams: number; cut: string }[]
  customerName?: string; address?: string; phone?: string; instructions?: string
  latitude?: number | null; longitude?: number | null
}
export type DeliveryData = {
  rows: DeliveryRow[]; user: string
  people: { id: string; name: string; phone?: string; is_active: boolean; available: boolean; capacity?: number }[]
  profile?: { email?: string; createdAt?: string; zones: { id: string; name: string }[]; canCustomer?: boolean }
  events?: { id: string; kind: string; reference: string; at: string; message?: string; readAt?: string | null }[]
  activityAvailable?: boolean
}
export const activeOrder = (r: DeliveryRow) => ['assigned', 'out_for_delivery'].includes(r.status) && r.stage !== 'failed'
export const money = (paise: number) => '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
export const dayKey = (d: Date) => {
  if (Number.isNaN(d.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d)
  const get = (key: string) => parts.find(p => p.type === key)?.value ?? ''
  return [get('year'), get('month'), get('day')].join('-')
}
export const statusGroup = (r: DeliveryRow) => activeOrder(r)
  ? (['assigned', 'accepted'].includes(r.stage) ? 'Assigned' : 'In progress')
  : r.status === 'delivered' ? 'Delivered' : r.status === 'cancelled' ? 'Cancelled' : 'Failed'
export const eventLabel = (kind: string) => ({
  assigned: 'Order assigned', delivered: 'Order delivered', on_duty: 'Went on duty',
  off_duty: 'Went off duty', out_for_delivery: 'Out for delivery', cancelled: 'Order cancelled',
  delivery_failed: 'Delivery failed', 'delivery.submit': 'Cash submitted',
  'delivery.confirm': 'Cash confirmed', 'delivery.dispute': 'Cash disputed', 'delivery.returned': 'Cash returned',
  partner_message: 'Partner message',
} as Record<string, string>)[kind] ?? kind.replaceAll('_', ' ')

const bn: Record<string, string> = {
  Home:'হোম', Orders:'অর্ডার', Cash:'নগদ', Profile:'প্রোফাইল', 'Delivery Partner':'ডেলিভারি পার্টনার',
  'Good morning':'শুভ সকাল', 'Good afternoon':'শুভ অপরাহ্ন', 'Good evening':'শুভ সন্ধ্যা',
  'On duty':'ডিউটিতে', 'Off duty':'ডিউটির বাইরে', Assigned:'নির্ধারিত', 'In progress':'চলমান',
  Delivered:'ডেলিভারি সম্পন্ন', 'COD outstanding':'বকেয়া COD', 'Next stop':'পরবর্তী গন্তব্য',
  'Waiting for orders':'অর্ডারের অপেক্ষায়', 'You’re all caught up!':'সব কাজ শেষ!',
  'Your next delivery will appear here once assigned.':'নতুন ডেলিভারি নির্ধারিত হলে এখানে দেখাবে।',
  'View orders':'অর্ডার দেখুন', 'Recent activity':'সাম্প্রতিক কার্যকলাপ', Today:'আজ',
  'View all activity':'সব কার্যকলাপ দেখুন', 'No recent activity':'সাম্প্রতিক কার্যকলাপ নেই',
  'Notifications':'বিজ্ঞপ্তি', 'Mark all read':'সব পঠিত করুন', 'No notifications':'কোনো বিজ্ঞপ্তি নেই',
  'All':'সব', Failed:'ব্যর্থ', Cancelled:'বাতিল', Search:'খুঁজুন', 'Search orders':'অর্ডার খুঁজুন',
  'No matching orders':'কোনো মিল পাওয়া যায়নি', Refresh:'রিফ্রেশ', 'Order details':'অর্ডারের বিবরণ',
  'Open details':'বিবরণ দেখুন', Close:'বন্ধ করুন', Cancel:'বাতিল করুন', Confirm:'নিশ্চিত করুন',
  'Change duty status':'ডিউটির অবস্থা বদলান', 'Confirm duty change?':'ডিউটি পরিবর্তন নিশ্চিত করবেন?',
  'Accept order':'অর্ডার গ্রহণ করুন', 'Confirm pickup':'পিকআপ নিশ্চিত করুন', 'Start delivery':'ডেলিভারি শুরু করুন',
  'Confirm arrival':'পৌঁছানো নিশ্চিত করুন', 'Verify delivery code':'ডেলিভারি কোড যাচাই করুন',
  'Record cash received':'প্রাপ্ত নগদ লিখুন', 'Confirm handed over':'হস্তান্তর নিশ্চিত করুন',
  'Report issue':'সমস্যা জানান', 'Open navigation':'দিকনির্দেশ খুলুন', Call:'কল করুন',
  'Submit receipt':'রসিদ জমা দিন', 'Cash overview':'নগদের সারসংক্ষেপ', 'Cash collected':'সংগৃহীত নগদ',
  'Awaiting confirmation':'নিশ্চিতকরণের অপেক্ষায়', 'Cash confirmed':'নগদ নিশ্চিত',
  'Cash activity':'নগদ কার্যকলাপ', 'No cash records':'নগদের কোনো রেকর্ড নেই',
  'Account details':'অ্যাকাউন্টের বিবরণ', Name:'নাম', Email:'ইমেইল', Phone:'ফোন',
  'Service areas':'পরিষেবা এলাকা', 'Member since':'যোগদানের তারিখ', Language:'ভাষা',
  'Switch workspace':'ওয়ার্কস্পেস বদলান', 'Log out':'লগ আউট', 'Not available':'উপলব্ধ নয়',
  'Connection lost. Actions are paused.':'সংযোগ নেই। কাজ সাময়িক বন্ধ।',
  'Unable to load dashboard':'ড্যাশবোর্ড লোড করা যায়নি', Retry:'আবার চেষ্টা করুন',
  'Loading dashboard':'ড্যাশবোর্ড লোড হচ্ছে', 'Order items':'অর্ডারের পণ্য', 'Payment':'পেমেন্ট',
  'Paid online':'অনলাইনে পরিশোধিত', 'Delivery address':'ডেলিভারির ঠিকানা', 'Delivery code':'ডেলিভারি কোড',
  'Actual cash received (₹)':'প্রাপ্ত নগদ (₹)', 'Describe the issue':'সমস্যার বিবরণ লিখুন',
  'No activity available':'কার্যকলাপ উপলব্ধ নয়', 'On duty now':'এখন ডিউটিতে', 'Off duty now':'এখন ডিউটির বাইরে',
  'No assigned deliveries':'কোনো ডেলিভারি নির্ধারিত নেই', 'Order assigned':'অর্ডার নির্ধারিত',
  'Order delivered':'অর্ডার সম্পন্ন', 'Went on duty':'ডিউটি শুরু', 'Went off duty':'ডিউটি শেষ',
  'You’re off duty':'আপনি অফ ডিউটিতে', 'Go on duty':'ডিউটি শুরু করুন',
  'Go on duty to receive new delivery assignments.':'নতুন ডেলিভারি পেতে ডিউটি শুরু করুন।',
  'New assignment':'নতুন বরাদ্দ', 'Ready for pickup':'পিকআপের জন্য প্রস্তুত', 'Out for delivery':'ডেলিভারির পথে',
  Packs:'প্যাকেট', 'Cash collected today':'আজ সংগৃহীত নগদ', 'Cash submitted':'জমা দেওয়া নগদ',
  'Pending settlement':'নিষ্পত্তির অপেক্ষায়', Yesterday:'গতকাল', 'Last 7 days':'গত ৭ দিন', 'Custom date':'নির্দিষ্ট তারিখ',
  collected:'সংগৃহীত', submitted:'জমা দেওয়া', confirmed:'নিশ্চিত', disputed:'বিতর্কিত', returned:'ফেরত',
  assigned:'বরাদ্দ', accepted:'গৃহীত', picked:'পিকআপ সম্পন্ন', moving:'পথে', arrived:'পৌঁছেছেন',
  delivered:'সম্পন্ন', failed:'ব্যর্থ', cancelled:'বাতিল',
  'Order cancelled':'অর্ডার বাতিল', 'Delivery failed':'ডেলিভারি ব্যর্থ',
  'Cash disputed':'নগদ নিয়ে আপত্তি', 'Cash returned':'নগদ ফেরত', 'Clear filters':'ফিল্টার মুছুন',
  Active:'সক্রিয়', 'Delivery capacity':'ডেলিভারি ধারণক্ষমতা',
  'Edit personal information':'ব্যক্তিগত তথ্য সম্পাদনা', 'Customer workspace':'কাস্টমার ওয়ার্কস্পেস', 'Help and support':'সহায়তা',
  'Account suspended':'অ্যাকাউন্ট স্থগিত',
  'Partner message':'পার্টনারের বার্তা',
  'Show every pack. Keep seals closed. Appearance only.':'সব প্যাকেট দেখান। সিল বন্ধ রাখুন। শুধু বাহ্যিক অবস্থা দেখান।',
  Capture:'ছবি তুলুন', 'Close camera':'ক্যামেরা বন্ধ করুন', 'Add photo':'ছবি যোগ করুন', 'Retry camera':'ক্যামেরা আবার চালু করুন',
  'Take fish photo':'মাছের ছবি তুলুন', Retake:'আবার তুলুন', 'What is visible?':'কী দেখা যাচ্ছে?',
  'Fish visible':'মাছ দেখা যাচ্ছে', 'Sealed package only':'শুধু সিল করা প্যাকেট', Condition:'অবস্থা',
  'Looks OK':'ঠিক আছে', 'Leaking / damaged':'লিক / ক্ষতিগ্রস্ত', 'Wrong or missing pack':'ভুল বা অনুপস্থিত প্যাকেট',
  'Other concern':'অন্য সমস্যা', 'Condition notes':'অবস্থার বিবরণ', 'Use photo':'ছবি ব্যবহার করুন',
  'Photograph the packs before handover':'হস্তান্তরের আগে প্যাকেটের ছবি তুলুন',
  'Keep customer faces, addresses and phone numbers out of the photo.':'ছবিতে গ্রাহকের মুখ, ঠিকানা বা ফোন নম্বর রাখবেন না।',
  'Opening camera…':'ক্যামেরা চালু হচ্ছে…', 'Photo saved':'ছবি সংরক্ষিত হয়েছে',
  'Retake required':'আবার ছবি তুলতে হবে', 'Upload failed. Retry or retake if expired.':'আপলোড ব্যর্থ। আবার চেষ্টা করুন অথবা নতুন ছবি তুলুন।',
  'Allow camera access over HTTPS. Retry or contact dispatch using Report issue.':'HTTPS-এ ক্যামেরার অনুমতি দিন। আবার চেষ্টা করুন অথবা সমস্যা জানান।',
}
export const translateDelivery = (language: string, key: string) => language === 'bn' ? bn[key] ?? key : key
