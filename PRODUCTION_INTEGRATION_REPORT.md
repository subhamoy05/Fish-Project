# Production Integration Report

Date: 2026-12-14  
Project: `D:\PROJECTS\TazaMachh-Production`  
Supabase Project: `https://czeavmbwlysvzwbixhuu.supabase.co`

## 1. Root Cause of Missing Products

1. **Empty Live Database Catalog**: Inspection of the live Supabase project showed `0 rows` in `products`, `categories`, `product_variants`, `daily_prices`, `daily_inventory`, `service_areas`, and `business_settings`, while `src/catalog-live.ts` queried Supabase (returning `[]`).
2. **Broken Admin Dashboard**: `src/admin-dashboard.tsx` contained an uncompilable partial edit referencing 10 undefined components (`OrderPanel`, `CategoryPanel`, etc.) and lacked product creation, image upload, category selection, pricing, discount, variant, and stock management.
3. **Storefront Mapping Bugs**: `FishImage` (`src/experience.tsx`) ignored `products.image_path` and hardcoded `'/fish/' + id + '.webp'`; `inGroup` (`src/catalog.ts`) hardcoded product slug arrays; `src/app.tsx` overlaid `localStorage` (`useDemo`) prices/availability and hardcoded `weights`/`cuts`.

## 2. Root Causes of Missing Dashboard Features

1. No server-side API route layer (`src/app/api/*`) existed for authenticated Admin/Super Admin mutations or customer checkout.
2. RLS gaps in migrations `0001`–`0004`: `super_admin` was omitted from `business_settings`, `daily_prices`, and `audit_logs` policies; `service_areas` and `orders` lacked admin write policies; `preparation_options`, `product_preparation_options`, and `payment_webhook_events` lacked `ENABLE ROW LEVEL SECURITY`.
3. Migration `202612140003_production_hardening.sql` (`coupons`, `coupon_redemptions`, `refunds`, `reviews`, `notifications`) had not been applied to the remote Supabase project.
4. No Supabase Storage bucket existed for product/category/banner images (`product-images` bucket was created during this integration).

## 3. Verification Matrix (Observed Test Results)

| Check / Workflow | Status | Observed Result |
| --- | --- | --- |
| TypeScript check (`npm run typecheck`) | PASS | 0 errors |
| ESLint (`npm run lint -- --quiet`) | PASS | 0 errors, 0 warnings |
| Unit tests (`npm test`) | PASS | 11 / 11 passed |
| Production build (`npm run build`) | PASS | Compiled and built all 28 App Router routes |
| E2E 1: Create & publish product from Admin -> Website | PASS | Created `E2E Rohu` with 10% discount; appeared on `/api/storefront/bootstrap` at `32400` paise/kg |
| E2E 2: Verify product in Super Admin | PASS | Verified visible in Super Admin `/api/admin/bootstrap` |
| E2E 3: Update price & sync | PASS | Updated to ₹400/kg (`40000` paise); reflected on storefront |
| E2E 4: Upload image to Storage & display | PASS | Uploaded WebP to `product-images` bucket; public URL synced to storefront |
| E2E 5: Category creation & assignment | PASS | Created category and verified `categoryId` categorization |
| E2E 6: Inventory update & availability | PASS | Stock `0g` -> `inStock: false`; `5000g` -> `inStock: true` |
| E2E 7 & 8: Unpublish & Republish product | PASS | Hidden from storefront when `active: false`; restored when `active: true` |
| E2E 9: Update homepage banner | PASS | Banner persisted in `business_settings` and returned by storefront |
| E2E 10: Delivery zone & website content | PASS | Created zone `700199` and updated announcement prefix; reflected on storefront |
| E2E 11: Customer order placement | PASS | Authenticated customer placed order `TM-261213-326AE`; visible in Admin |
| E2E 12: Order status update -> Customer | PASS | Updated to `preparing`; customer `/api/orders/[ref]` returned `preparing` |
| E2E 13: Persistence, Audit Logs & Health | PASS | 14 audit logs recorded; `/api/super-admin/health` returned `healthy: true` |
| E2E 14: Unauthorized access rejection | PASS | `401` unauthenticated, `403` customer->admin, `403` admin->super_admin |
| Coupons, Reviews, Refunds, Notifications DB tables | BLOCKED | `202612140003_production_hardening.sql` not yet applied to remote DB (`PGRST205`) |
| Automated Razorpay / WhatsApp / OTP webhooks | NOT APPLICABLE / BLOCKED | External provider credentials not configured in `.env.local` |

## 4. Catalog Seed & SQL Migrations

- **Seeded Live Database (`supabase/seed-catalog.mjs`)**:
  - **35 Fish Products**: 20 Freshwater Fish, 6 Premium Fish, 9 Prawns & Seafood with Bengali/English names, demonstration prices, weight variants (`250g`, `500g`, `750g`, `1000g`, `1500g`, `2000g`), species-compatible preparation options, and search aliases.
  - **13 Categories**: Freshwater Fish, River Fish, Sea Fish, Premium Fish, Small Fish, Prawns & Shrimps, Crab & Seafood, Boneless Fish, Fish Fillets, Fish Combo Packs, Today's Offers, Best Sellers, New Arrivals.
  - **17 Preparation / Cutting Options** + **4 Service Areas** (`Agarpara 700109`, `Sodepur 700110`, `Kamarhati 700058`, `Belghoria 700056`) + **8 Inactive Combo Templates**.
- **Migrations**:
  - [202612140005_complete_platform_sync.sql](file:///d:/PROJECTS/TazaMachh-Production/supabase/migrations/202612140005_complete_platform_sync.sql) (verified applied: all 10 tables returning HTTP 200).
  - [202612140006_catalog_inventory_combos.sql](file:///d:/PROJECTS/TazaMachh-Production/supabase/migrations/202612140006_catalog_inventory_combos.sql) (run in Supabase SQL Editor for native `suppliers`, `stock_movements`, `product_price_history`, `combo_products`, `product_categories` tables).
- **Live Production Server Verification (`GET /api/storefront/bootstrap`)**:
  - `productsCount: 35`, `categoriesCount: 13`, `prepCount: 20`, `zonesCount: 4`, `activeCombosCount: 0`, `rohuPricePaise: 32000`, `leakedPurchase: false`.
