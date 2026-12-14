# Website Feature Audit

Audit Date: 2026-12-14  
Application: TazaMachh Production (`src/app.tsx`, `src/experience.tsx`, `src/checkout.tsx`, `src/delivery-location.tsx`, `src/catalog-live.ts`)

## Customer Routes Discovered

| Route | Customer Behavior | Data Source | Status |
| --- | --- | --- | --- |
| `/` | Immersive WebGL pond hero, trust strip, live categories, daily cutoff countdown, featured "Today's Catch", freshness journey, promotional banners, About section, verified reviews, FAQs, footer contact | `/api/storefront/bootstrap` + Supabase Realtime | CONNECTED |
| `/shop` | Live category pills, search (English/Bengali), price/availability/weight/cut/wishlist filters, sorting, add to cart, quick view | `/api/storefront/bootstrap` + Supabase Realtime | CONNECTED |
| `/product/[id]` | Lookup by slug/UUID, gallery + zoom, live price/discount, active variants, preparation options, stock badge, delivery slot note, related products | `/api/storefront/bootstrap` | CONNECTED |
| `/cart` & Cart Drawer | Cart items synced with live prices, quantity counter, free delivery threshold bar, minimum order check | Browser cart state re-priced against live Supabase products | CONNECTED |
| `/checkout` | 3-step verified checkout (Customer auth + profile, delivery address & date, coupon validation, COD/UPI payment selection, idempotent order creation) | `POST /api/orders`, `POST /api/coupons/validate` | CONNECTED |
| `/orders` | Authenticated customer order history | `GET /api/orders` | CONNECTED |
| `/order/[ref]` | Order confirmation and live Realtime status tracking timeline | `GET /api/orders/[ref]` + Supabase Realtime | CONNECTED |
| `/admin` | Role-gated Admin & Super Admin Operations Dashboard | `/api/admin/*` & `/api/super-admin/*` | CONNECTED |

## Root Causes Resolved on the Website

1. **Missing Products**: `products`, `categories`, `daily_prices`, and `service_areas` in the live Supabase project had 0 rows, while `src/admin-dashboard.tsx` had an uncompilable partial edit and lacked product creation, pricing, stock, image upload, and category management.
2. **Broken Image Rendering (`FishImage`)**: Previously hardcoded `'/fish/' + id + '.webp'`, ignoring `products.image_path`. Fixed to resolve Supabase Storage URLs, `/fish/*.webp` assets, and HTTP URLs via `resolveProductImageSrc()`.
3. **Hardcoded Category Filters (`src/catalog.ts`)**: `inGroup()` previously checked hardcoded slug arrays (`['rohu', 'katla', ...]`). Replaced with dynamic database `categories` matching by `categoryId`, `categorySlug`, and `categoryName`.
4. **LocalStorage Business Data (`useDemo`)**: Storefront previously overlaid `localStorage` `prices`, `availability`, `orders`, `settings`, and `delivery-config` over live data. Removed all `useDemo` business-record dependencies from the storefront.
5. **Hardcoded Website Copy & Reviews**: Hero, announcement, trust badges, journey, about, banners, FAQs, and footer contact are now driven by `business_settings` (`website_content`, `homepage_banners`, `operating_settings`, `payment_settings`, `feature_flags`).
