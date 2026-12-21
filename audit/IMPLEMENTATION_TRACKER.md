# Implementation tracker

Local working tree only. Verified means the indicated local test scope. Staging and deployment are separate gates.

|ID|Severity and cause|Files|Status|Migration|Evidence and remaining gate|
|---|---|---|---|---|---|
|RF01|P0 manual UPI accepted|api/orders, api/admin/orders/[id], CheckoutView, platform-defaults, storefront-data, OffersCustomersContentPanels, OrdersDeliveryPanels|Fixed|checkout|Pending COD only. SQL rejects paid and authorized. No verified provider integration. Keep online disabled.|
|RF02|P0 split writes|api/orders, checkout migration|Fixed|Yes|Injected last-write failure rolled back lines, header and stock. Validate full deployed schema.|
|RF03|P1 stale quantities|checkout migration, api/orders/[ref]/cancel, admin orders|Fixed|Yes|Two separate PG connections, 4 kg each against 5 kg, one accepted. PGlite covers cancellation, capacity and coupon limits.|
|RF04|P2 per-mount key|CheckoutView, api/orders|Fixed|Yes|Order replay returned original ID. Browser session and tab testing outstanding.|
|RF05|P2 missing public policies|CustomerAuthFlow, Footer, policies/[policy]|Requires Owner Approval|No|Five public drafts passed mobile and desktop Playwright. Review required|
|RF06|P2 missing runner|package.json, package-lock.json, playwright.config.mjs, e2e/|Verified|No|Runner passed public journeys on Edge. Authenticated suite Blocked|
|RF07|P2 internal error text|api/orders|Fixed|Yes|Generic error response and server error code. Staging failure injection pending.|
|RF08|P3 large module|StorefrontApp, product-options, StorefrontControls|Fixed|No|Type check, build and shop traversal passed. More extraction optional|
|RF09|P1 invalid cancellation columns and refund before cancellation|api/admin/cancellations, api/orders/[ref]/cancel, checkout SQL|Fixed|Yes|Read snapshots, release released_at, queue paid refunds in transaction. Provider reconciliation still required.|
|RF10|P1 recovery query and profile lookup failures|instrumentation-client, callback, recovery, api/customer/account|Fixed|No|Local recovery checks. Provider sessions Blocked.|

## Additional checks

|ID|Cause|Files|Status|Migration|Evidence and limits|
|---|---|---|---|---|---|
|RF11 P2|Stale browser selector|tests/storefront-widths.mjs, fish-search.test.mjs, e2e/store.spec.mjs|Verified|No|Bengali and English Catla matched in Edge. Nine aliases tested locally.|
|RF12 P1|Retake invalidates verifier but leaves send count, polling stops on network error|api/delivery/partner/orders, delivery/Operations, auto-delivery-code.test.mjs|Fixed|No|Retake cooldown, retry budget, photo readback, rider exclusion. Real storage and camera Blocked.|
|RF13 P3|21 image lint warnings|shared/StoreImage, Reviews, CustomerAccountDashboard, CatalogInventoryPanels, ProductManagementPanel, CustomerAuthFlow, Operations, StorefrontBrand, Footer, PremiumCollectionCarousel, PromotionalBanner, MyOrdersView, CheckoutView, StorefrontExperience, StorefrontApp|Verified|No|Zero ESLint findings. Private and signed resources bypass optimizer. No measured LCP gain claimed.|

All API paths relative to src/app. New migration 20261221000200_checkout.sql and matching supabase/rollback file require approval before production. Application fallback writes are removed. Apply migration before routing traffic.
