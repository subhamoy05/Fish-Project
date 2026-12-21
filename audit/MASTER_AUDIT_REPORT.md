# Post-implementation update

RF01–04 and RF07 have local fixes pending environment verification. RF05 has five linked drafts pending approval. RF06 is verified for public journeys. RF08 has an incremental extraction. Additional cancellation, recovery, search test, proof retry and image changes are tracked as RF09–13.

[Tracker](IMPLEMENTATION_TRACKER.md) · [Release review](FINAL_PRODUCTION_READINESS_REPORT.md)

---

## Original audit baseline

# RojFresh release audit · NOT READY

Working tree including untracked changes, 21 Dec 2026. Next 16.5.1 App Router, React 19, TypeScript, Tailwind and custom CSS, Supabase SSR/Postgres/storage, Leaflet, npm lockfile. Local build and tests support further staging. Hold launch even for COD until order integrity is verified. No production incident inferred.

## Confirmed register

Each entry gives severity, effort (S under a day, M 1–3 days, L multiple days), evidence and reproduction by source trace, cause, impact, intended fix and acceptance test. Paths relative to repository. Count each ID once across all reports. P0 2 · P1 1 · P2 4 · P3 1.

### RF01 · P0 M · Online payment authorization
Follow optional reference in src/features/checkout/components/CheckoutView.tsx:396 to src/app/api/orders/route.ts:441–458,502–507. Online selects authorized and confirmed before independent reconciliation. src/lib/platform-defaults.ts:133–135 enables it by default and promises verification. Actual deployed toggle unknown. Unpaid fulfillment risk. Disable online until manual evidence review or verified provider confirmation gates release. In staging require missing, failed and repeated confirmations to leave funds unrecognized until one verified transition.

### RF02 · P0 L · Partial orders
Trace src/app/api/orders/route.ts:446–519. Header commits before lines. Item failure returns 500 without rollback, parallel payment, reservation, history and inventory results go unchecked. Retry lookup at 154–158 can return the incomplete header. Customers and dispatch can see different outcomes. Commit all essential rows atomically, return a complete receipt on replay. Inject failure at every write in isolated Postgres and require zero partial rows.

### RF03 · P1 L · Concurrent stock and coupon updates
Compare src/app/api/orders/route.ts:272–275 with 509–533. Absolute stock uses an earlier snapshot. Coupon count uses separate read and write. Two readers of 1000 g each reserving 600 g can both calculate 400 g remaining. No measured oversell. Aggregate lines, lock in consistent order, decrement conditionally and enforce redemption limits inside RF02. Race last portion and last coupon in staging. Require exactly one winner and matching ledger.

### RF04 · P2 S · Checkout retry identity
Remount src/features/checkout/components/CheckoutView.tsx:141,385. Mount generates a new key, so a lost receipt followed by reload loses replay protection. Persist an attempt scoped to customer and cart revision through reconciliation. Simulate dropped response and refresh, expect one reference, then allow a new intentional purchase.

### RF05 · P2 M · Consent without accessible policy text
Read src/components/auth/CustomerAuthFlow.tsx:572,774 and route inventory. Terms and privacy are named without dedicated public routes. Shoppers cannot review those documents through the consent copy. Link approved versioned documents and delivery, cancellation and refund terms. Open each before login and preserve the form on return.

### RF06 · P2 S · E2E runner unavailable
Run npm run test:e2e from package.json scripts. Playwright command missing and no declared runner. Standalone browser scripts do not run through that command. CI cannot enforce journeys. Wire existing checks into a reproducible script or pin a configured runner. Verify discovery and failure propagation on clean install.

### RF07 · P2 S · Order error handling
Follow failed line insert in src/app/api/orders/route.ts:485–487. Raw database message becomes shopper feedback, risking disclosure of internal details and confusing retries. Map failures to stable public messages and redacted correlation logs. Force isolated insert rejection and assert no SQL details in response.

### RF08 · P3 M · Storefront maintenance
Inspect src/features/storefront/StorefrontApp.tsx:195,606,808,2095. Product rendering, query handling and navigation share a large module. Broad change surface raises regression cost. Extract tested feature boundaries incrementally. Compare search, back navigation and cart state before and after.

## Open investigations
Search browser assertion, provider redirects, profile loops, deployed schema drift, capacity races and missing delivery codes remain unconfirmed. See [tests](FUNCTIONAL_TEST_REPORT.md), [database](DATABASE_AUDIT.md), [security](SECURITY_AUDIT.md), [experience](UI_UX_AUDIT.md), [performance](PERFORMANCE_AUDIT.md), [release](PRODUCTION_READINESS.md) and [plan](FIX_IMPLEMENTATION_PLAN.md).
