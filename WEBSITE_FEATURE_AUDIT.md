# Website feature audit

Audit date: 2026-12-14

## Customer routes

| Route | Customer behavior | Current source | Production status |
| --- | --- | --- | --- |
| `/` | Brand landing page, freshness journey, categories, FAQs and delivery messaging | `src/app.tsx`, `src/experience.tsx` | UI preserved; content is partly hardcoded |
| `/shop` | Search, category filters, weight/cut selection, availability and cart add | `src/app.tsx`, `src/store.ts`, `src/catalog.ts` | UI works; catalog and prices are local constants |
| `/product/[id]` | Product detail and preparation selection | `src/app.tsx` | UI works; product source is local catalog |
| `/cart` | Quantity changes, delivery charge and minimum-order summary | `src/app.tsx`, `src/delivery.ts` | Browser cart; no server cart |
| `/checkout` | Customer details, address, delivery date and payment choice | `src/checkout.tsx` | Demo flow; `submitDemoOrder` uses localStorage |
| `/orders` | Browser order history | `src/experience.tsx` | Demo/localStorage only |
| `/order/[ref]` | Confirmation and tracking presentation | `src/checkout.tsx` | Demo/localStorage only |
| `/admin` | Authorized staff dashboard | `src/admin-access.tsx`, `src/admin-dashboard.tsx` | Supabase auth and live read dashboard |

## Business model found in the implementation

Customers choose fish, weight and preparation, validate a delivery area, place an order before a cutoff, and receive a next-morning delivery. Service areas, minimum order value, delivery fees, free-delivery thresholds, holidays and capacity are represented in `src/delivery.ts` and the Supabase foundation tables.

## Main integration findings

- The storefront has strong reusable business-rule functions for mobile validation, preparation, pricing, cutoff scheduling and delivery-area checks.
- The storefront does not yet use Supabase for catalog, customer authentication, carts, checkout, orders or payment verification.
- `localStorage` and seeded sample records remain in the customer path and must be removed before production launch.
- The admin dashboard reads live orders, products and profiles and refreshes through Supabase Realtime.
- Admin write operations, server route protection, payment webhooks, and transactional inventory reservation are still missing.

