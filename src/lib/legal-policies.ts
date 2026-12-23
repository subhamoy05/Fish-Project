export const policyLinks = [
  { slug: 'terms', title: 'Terms and Conditions' },
  { slug: 'privacy', title: 'Privacy Policy' },
  { slug: 'refund', title: 'Refund Policy' },
  { slug: 'cancellation', title: 'Cancellation Policy' },
  { slug: 'delivery', title: 'Delivery Policy' },
] as const

export type PolicySlug = (typeof policyLinks)[number]['slug']
export const policyUpdated = '2026-12-23'
type Section = [heading: string, text: string]

export const policySections: Record<PolicySlug, Section[]> = {
  terms: [
    ['About RojFresh', 'RojFresh offers fresh fish for delivery in supported areas of Kolkata, West Bengal. Contact hello@rojfresh.in for business enquiries.'],
    ['Your account', 'Provide accurate contact and delivery details, keep your sign-in credentials secure and notify us of unauthorized account activity.'],
    ['Availability', 'Products and delivery slots depend on stock and capacity. Availability is confirmed during checkout.'],
    ['Weight and preparation', 'Review the selected gross weight and cutting or cleaning preference before ordering. Preparation may affect the usable weight.'],
    ['Prices and charges', 'The checkout total includes applicable discounts and delivery charges. Review the amount before placing your order.'],
    ['Orders', 'An order is subject to stock and delivery availability. Check your order confirmation for the scheduled delivery date and window.'],
    ['Payment', 'Available payment methods are shown at checkout. Cash on delivery is payable at handover.'],
    ['Delivery', 'Delivery is limited to supported addresses and available slots. Keep the handover code private until you receive the order.'],
    ['Cancellation and refunds', 'Self-service cancellation closes at midnight IST at the start of the scheduled delivery date. Order status also affects eligibility. See the Cancellation and Refund Policies.'],
    ['Quality complaints', 'Contact Customer Care with your order reference and details of any missing, incorrect or quality-affected products.'],
    ['Support and grievances', 'Email hello@rojfresh.in or use Help & Support to raise a concern. Include your order reference where applicable.'],
    ['Consumer rights', 'Your applicable statutory consumer rights remain available. Contact Customer Care for assistance with a complaint.'],
  ],
  privacy: [
    ['Information collected', 'We use your name, phone number, email, delivery address, location information, order details and transaction records to operate your account and fulfil orders.'],
    ['Sign-in and location', 'If you choose Google sign-in, authentication is handled through the configured identity service. Location permissions and map pins help confirm your delivery address when used.'],
    ['How information is used', 'We use information to verify accounts, process orders, arrange delivery, provide support and prevent misuse.'],
    ['Service providers', 'Necessary information may be shared with providers that support authentication, hosting, maps, delivery and enabled payment services.'],
    ['Security and retention', 'Access is restricted according to operational needs. Records may be retained for fulfilment, support, security and applicable legal obligations.'],
    ['Cookies and storage', 'Cookies and local storage may support sessions, cart contents and site preferences. Browser settings can control stored data.'],
    ['Your requests', 'Contact hello@rojfresh.in to request access, correction or deletion of personal information. You can also request account deletion through Privacy & Data. Some records may need to be retained as required by law.'],
  ],
  cancellation: [
    ['Online cancellation', 'Open My Orders to cancel an eligible order before midnight IST at the start of its scheduled delivery date. For delivery on 24 December, the window closes at 12:00 AM IST on 24 December.'],
    ['After the cutoff', 'The online cancellation window has closed. Please contact our customer support team to request cancellation. A late request requires review and approval.'],
    ['Order status', 'Only eligible orders can be cancelled online. Orders already in preparation may require staff assistance. Delivered orders cannot be cancelled.'],
    ['Stock and coupons', 'Eligible unprepared stock is restored on cancellation. Coupon eligibility depends on the applicable offer rules.'],
    ['Refunds', 'Unpaid cash-on-delivery orders require no refund. Eligible collected payments are reviewed under the Refund Policy.'],
  ],
  refund: [
    ['Eligibility', 'Eligible refunds may cover approved cancellations, orders cancelled by RojFresh, missing or incorrect products, approved quality complaints and failed orders with a successfully collected payment.'],
    ['Request a review', 'Contact Customer Care with your order reference and details. Eligibility is reviewed under applicable business rules and consumer rights.'],
    ['Payment verification', 'Unpaid cash-on-delivery orders and payments never collected do not require a refund. Refunds cannot exceed the amount collected.'],
    ['Refund method', 'Eligible prepaid amounts are refunded through the original payment method where supported or required. Where permitted and necessary, a verified UPI ID or bank account may be used. Never share a PIN, OTP, CVV or banking password.'],
    ['Track your refund', 'Check My Orders for the refund status and available transaction reference. Contact Customer Care if you need assistance.'],
  ],
  delivery: [
    ['Morning delivery', 'Order today to receive fresh fish the next morning, subject to availability. The checkout schedule determines the actual delivery date and estimated window based on the order placement cutoff, stock and capacity.'],
    ['Service areas and charges', 'Confirm your PIN code and locality to see active delivery areas. Checkout displays the applicable delivery fee, minimum order and any free-delivery threshold.'],
    ['Address and handover', 'Provide a complete address and accurate location. Keep your delivery code private until handover and verify the order when receiving it.'],
    ['Handling', 'Fish is prepared to the selected preferences and hygienically packed for delivery.'],
    ['Delays and failed attempts', 'If delivery is delayed or an attempt fails, contact Customer Care with the order reference for assistance.'],
  ],
}
