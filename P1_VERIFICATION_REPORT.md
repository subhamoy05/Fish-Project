# RojFresh P1 verification

## 1. Executive summary

The changes cover cart writes, login synchronization, business dates, CSV reporting and checkout capacity. All database verification used disposable local databases and synthetic fixtures. No production data or credentials were used for testing. No deployment was performed.

| Issue | Status | Evidence |
| --- | --- | --- |
| P1-07 Atomic merge | FIXED & VERIFIED | Independent writers, quantity and stock checks |
| P1-08 Login synchronization | FIXED & VERIFIED | Four real browser login flows, server reads, receipt and quantity checks |
| P1-09 Replacement | FIXED & VERIFIED | Concurrent replacement, delete, insert and constraint rollback |
| P1-10 Business date | FIXED & VERIFIED | Five calendar cases, delivery cutoff and SQL date checks |
| P1-11 CSV reports | FIXED & VERIFIED | Parser, report counts, route validation and import rollback |
| P1-12 Capacity | FIXED & VERIFIED | Last-place contention, expiry, cancellations and grouped RPC |

## 2. Issue-by-issue results

Paths below are relative to the repository. The new migration is `supabase/migrations/20270101000200_cart_capacity.sql`. It follows the pre-existing, uncommitted `supabase/migrations/20270101000100_integrity.sql`, whose initial stock projection now runs with a transaction-local Kolkata timezone. The new migration replaces existing functions for upgrades. It does not rewrite historical dates.

### P1-07

The customer route read quantities into a JavaScript map before writing absolute values. Two readers could calculate from the same old quantity. `src/app/api/customer/cart/route.ts` now derives the owner from the authenticated user and calls the service-only mutate_cart function for all mutations. The function locks the active profile even for an empty cart. It increments on the existing customer/product/grams/preparation key and checks stock across preparations. Absolute upsert_one remains an assignment. Direct client writes are revoked. Owner reads retain their policy.

In `tests/postgres/integrity.test.mjs`, two overlapping initial inserts produced one row of quantity two. Replaying a request kept two, reusing its ID with different content failed, excess stock was rejected and a waiting removal left zero rows. The authenticated role lacked RPC execute permission.

### P1-08

`src/features/storefront/StorefrontApp.tsx` marked the user merged before checking the response and swallowed failures. It now runs cart sync independently of wishlist and account loading. `src/lib/cart-sync.ts` preserves a per-user pending snapshot and UUID in browser storage, uses Web Locks where supported, waits 0.5, 1 and 2 seconds between attempts and requires a matching acknowledgment. A failure leaves the local cart and exposes Retry sync. The new cart_receipts table checks request content in the same transaction and is cleared on account erasure.

### P1-08 browser evidence

`e2e/cart-sync.spec.mjs` creates a new local Auth user per scenario, adds a 500 g Whole Fish Pabda through the shopping UI, checks the guest cart and empty database cart, and submits the application's email and password dialog. It requires a successful Auth password exchange, matching confirmed state, visible success text, the same request ID on all attempts and a fresh database read after reloading. The browser injects delivery faults only. Neither sign-in nor a successful cart write is simulated.

| Scenario | POSTs | Evidence |
| --- | ---: | --- |
| Successful login | 1 | Real authenticated merge. One matching server item, one local unit and one receipt. |
| Temporary outage | 2 | Browser returned 503 for attempt one. Automatic retry reached the app and committed once. |
| Exhaustion and manual retry | 5 | Four connection resets exposed Retry sync. The local quantity stayed one, confirmation stayed false and the server remained empty. Clicking Retry sync committed the fifth request. |
| Refresh after commit | 2 | Held the first real HTTP response after PostgreSQL committed, confirmed one server item and an unconfirmed local snapshot, then reloaded. Replay reused the UUID and returned one unit and one receipt. |

A separate seven-test browser run passed all four cases and the three existing cart tests. The Node test also measured increasing delays following real loopback socket resets. These checks cover a new account with an empty cart and an unchanged guest snapshot during the request. They do not establish continuous two-way cart synchronization.

### P1-09

The same customer route deleted the old cart in a separately committed request and silently skipped unmatched variants. The new function validates line shapes and duplicates, locks the owner, and performs deletion, variant lookup, writes and stock checks in one transaction. Invalid variants and constraint failures abort the transaction. The native test observed the original two units after an invalid variant, a NOT NULL violation and a deliberately raised AFTER DELETE error. Two overlapping replacements committed in lock order with the final quantity three.

### P1-10

UTC date slices and session-dependent SQL dates disagreed with India before 05:30. `src/business.ts` supplies businessDate and businessClock using Asia/Kolkata. The latter represents local calendar fields only. Event timestamps remain unchanged. The SQL business_date function is used by price and inventory policies, the stock trigger, bulk pricing, import, capacity and checkout. No pricing or inventory cron job requiring changes was found. Map provider quota days remain separate.

Changed consumers include `src/store.ts`, `src/lib/{admin-dashboard,delivery-dates,storefront-data}.ts`, `src/features/delivery/components/DeliveryLocationModal.tsx`, `src/features/home/components/StorefrontExperience.tsx` and routes under `src/app/api` for admin inventory, products, products/[id], orders and super-admin analytics. The quote route now uses database dates through the capacity RPC.

`tests/business-date.test.mjs` verified Jan 1 2027 at 00:00, 05:00 and 23:59 IST, Jan 2 at 00:01 and the second before Jan 1 midnight. Delivery and ordering tests checked cutoff and year rollover. `tests/admin-dashboard.test.mjs` now loads the actual TypeScript module. Native tests compared the SQL day with Kolkata and checked price and stock writes.

### P1-11

Existing validation returned strings and lost row identity on database failure. `src/lib/catalog-import.ts`, `src/app/api/admin/products/bulk/route.ts` and `src/components/admin/ProductManagementPanel.tsx` now report structured errors, counts and status while retaining the existing numeric fields. The catalog RPC already commits the entire file atomically. Valid rows in a rejected file are skipped. On SQL rollback every row receives the batch failure reason. File-level errors have a null row. Malformed input stops parsing at the first unrecoverable record. The admin summary displays counts and up to five validation messages.

`tests/catalog-import.test.mjs` covers quoted data, missing headers, empty input, malformed records, blank lines, duplicates, invalid prices, mixed rows and size limits. The database suite exercised route rejection before writes. `tests/checkout-atomic.test.mjs` exercised rollback and a 10,000-row import. No partial commit mode was introduced.

### P1-12

`src/app/api/orders/route.ts`, `src/app/api/storefront/quote/route.ts` and `src/lib/storefront-data.ts` previously transferred individual orders, risking truncation. The new upcoming_capacity RPC returns grouped counts for tomorrow through day 31, covering 30 candidate dates after cutoff. The capacity_orders view excludes cancelled orders, released reservations and expired pending-payment holds. Confirmed COD orders still count when payment is pending. A partial date/area index supports the query. The checkout function retains its transaction-scoped date lock and rechecks the same view before insertion.

The application configures one morning window per area and daily area/global limits. Different times on one date share those limits. Native tests proved one winner at limit one, rejection of the second writer, exclusion after expiration, admission of a replacement booking, grouped count one and an empty result after release. Separate-date stock contention and cancellation also passed.

## 3. Database verification

PostgreSQL 17.12 on Windows x64, temporary loopback cluster, READ COMMITTED, fsync on. Three independent backend PIDs were asserted. Two service-role writers competed while an observer checked pg_blocking_pids and committed state. No deadlock occurred in these cases. `tests/checkout-fixture.mjs` installs selected prerequisite schema sections and both January migrations. This does not replay every historical Supabase migration or exercise PostgREST schema caching. The existing route-validation harness isolates authentication. It is not a live sign-in.

## 4. Regression results

| Command | Observed result |
| --- | --- |
| npm test | 106 passed, zero failed or skipped. Includes authentication, authorization, customer erasure, delivery, cart, checkout, pricing, inventory, catalog, cancellation and migration tests. |
| node --test tests/postgres/integrity.test.mjs | 15 passed including the parent. Three independent connections. Final run 15.8 seconds. |
| npm run typecheck | Passed |
| npm run lint | Passed |
| npm run build | Passed, 61 static pages. Local build against loopback Supabase. |
| git diff --check | Passed |
| Complete Playwright suite, 2 workers, isolated production build | 59 passed in 243.2 seconds, zero failures, skips or flaky cases. Previous complete run also passed 59 in 233.6 seconds. |
| Original baseline, 3 workers, 20-second timeout | 55 cases on loopback. 32 passed, 19 failed, 4 skipped. |

Targeted runs also passed for business-date (1), ordering and delivery (8), checkout-atomic (5) and catalog-import (6). These are included in the Node suite total. Earlier SQL quoting and Node alias failures were corrected before rerunning. The sandboxed PostgreSQL launcher stalled and Turbopack could not create a junction. Both ran successfully outside the sandbox with database verification restricted to loopback.

The first complete local run passed 57 of 59 cases. The two failures involved new invitation and Storage fixtures. Both passed after fixture repairs. An app update interrupted the next run, and another build replaced shared Next.js output during a restart. Neither interrupted run counts as a pass. The successful 59-case run used a separate copy of the application, without local configuration files. The saved Playwright JSON summary recorded 59 expected, 0 unexpected, 0 skipped and 0 flaky.

The first successful isolated run was followed by a source comparison. Five authentication and storefront files had changed in the shared workspace. A fresh copy matched all 295 source, test and configuration files checked. Its production build, TypeScript, ESLint and 105 Node tests passed. The second complete Playwright run passed all 59 cases on this refreshed snapshot. During that run a separate Google OAuth fallback edit appeared in src/instrumentation-client.ts. The last Node run included that edit and passed all 106 cases. The browser evidence covers email and password authentication, not the later Google callback change.

Before teardown, the disposable database held 20 distinct synchronization receipts for 20 synthetic customers, with exactly one unit per cart row across the repeated scenarios. The local services were stopped and their disposable database and keys removed.

The reusable SQL seed also ran on an independent schema copy. It produced four active products, eight active variants, eight preparation links and four prices. Native PostgreSQL concurrency tests used their own cluster.

## Browser investigation and rerun

The original run used a local production build without Supabase and a 20-second command-line timeout. The verification runs used the project's normal Playwright timeouts. No assertions were removed, no original tests were disabled and no timeout values were increased in the test files. The original error summaries below omit repeated call logs. The location and language tests also depend on the catalog and the splash lifecycle.

| # | Original test | Observed error | Diagnosis and repair |
| --- | --- | --- | --- |
| 1 | appearance / 320px | Appearance radio toBeChecked, element not found | Application. System was absent. Added the radio and system color-scheme listener. |
| 2 | appearance / 390px | Appearance radio toBeChecked, element not found | Same missing System option. Verified keyboard navigation and persistence at this width. |
| 3 | appearance / 768px | Appearance radio toBeChecked, element not found | Same two-option selector. Updated the track and indicator for three options. |
| 4 | appearance / 1440px | Appearance radio toBeChecked, element not found | Same missing System option. Initial document theme now honors system preference too. |
| 5 | cart / 375px | Cannot read properties of undefined (reading 'find') | Missing products in bootstrap. Seeded active Pabda, weights, preparation, price, stock and delivery zone. |
| 6 | cart / 1280px | Cannot read properties of undefined (reading 'find') | Same fixture failure. Exercised the real quote retry and persistence at desktop width. |
| 7 | cart / catalog boundaries | Cannot read properties of undefined (reading 'length') | Missing catalog. An early seed also returned zero visible products because products and variants default inactive. Explicitly activated both. |
| 8 | market journey / homepage shopping | .product-card first item toBeVisible failed | Bootstrap lacked visible products. Four active products in two categories supply the shopping controls. |
| 9 | orders welcome / guest layout | Sign In click timed out | Application. Toggling reduced motion during the greeting stopped the timers but left an overlay intercepting clicks. End the splash immediately. |
| 10 | orders welcome / unavailable location | Expected unavailable delivery notice was absent | Environment. Delivery configuration was missing. The same test passed with the local backend and its stored unsupported selection. |
| 11 | store / denied GPS and search | Use my current location click timed out | Stale accessible name. Target Go to current location. A second failure showed the map error notice intercepted clicks. Moved it clear of GPS. |
| 12 | store / neighboring polygons | Cannot set properties of undefined (setting 'zones') | The existing test overrides a valid bootstrap response. Without the backend there was no delivery object. Restored real bootstrap. |
| 13 | store / low-accuracy GPS | Use my current location click timed out | Same stale name and tile notice overlap. The modal also omitted measured accuracy. Display it alongside the low-accuracy warning. |
| 14 | store / shop search | First .product-card was absent | Missing active catalog and Catla fixture. Restored bilingual names and verified the search aliases. |
| 15 | store / guest access | customer/account expected 401 or 403 | Configuration failure produced 500 before authorization. Local Auth and API keys allow the real guest rejection path. |
| 16 | store / narrow overlays | Account dialog toBeVisible failed | Session mismatch. Guests get the sign-in dialog. Authenticate for the account-sheet portion, retaining the guest route checks. |
| 17 | store / iPhone 13 | Account dialog toBeVisible failed | Same missing customer session. Supply genuine SSR cookies before navigation. |
| 18 | store / Pixel 5 | Account dialog toBeVisible failed | Same fixture repair in a separate emulated context. |
| 19 | storefront language / narrow screens | Hindi button click ended with target page/context/browser closed | Timing failure under the shortened run. Recheck with working bootstrap and the normal test budget. The original log does not establish a unique cause. The case passed under the standard budget. |

### Disposable environment

The local build and browser used a loopback gateway to WSL Ubuntu, Supabase Auth v2.201.0, PostgREST v18.0 and PostgreSQL 18.3. Supabase Storage v1.112.57 used a separate local database in the same cluster with its file backend and private delivery-proofs bucket. No hosted Supabase credentials were used. The app database received 31 project migrations. The two cron/HTTP worker migrations were excluded. This is a component-level disposable Supabase environment without hosted mail, Realtime or scheduled workers.

The initial gateway returned duplicate CORS origins. Correcting the loopback proxy allowed the browser to read real Auth responses. The initial invitation landed on /workspaces because the signup trigger added customer alongside delivery_staff. The same default role gave the rider the customer code path and returned 404 instead of the required 403. Provisioning now removes that role only from newly created delivery-only fixtures. The invitation and complete COD proof/verification flows passed together after these corrections. A proof upload initially returned 409 because the isolated Storage role lacked schema access. Granted it access in the disposable Storage database only.

To repeat on a fresh disposable loopback stack, apply the project migrations and run `tests/postgres/browser-catalog.sql` before creating users. Build and start the app with the same local project URL and keys. Set both local-suite and provisioning flags (`ROJFRESH_LOCAL_E2E=1` and `ROJFRESH_PROVISION_E2E=1`) for `npm run test:e2e`. The existing externally supplied fixture path is retained. The provisioning helper creates synthetic accounts and a fresh invitation and holds session state in memory. Use a fresh stack for each independent run.

### Files changed for browser verification

- `src/app/layout.tsx`, `src/components/layout/StorefrontTheme.tsx`, `src/styles/globals.css` for appearance.
- `src/components/loading/RojFreshSplash.tsx`, `src/components/map/LeafletMap.tsx`, `src/components/map/LocationSelectionModal.tsx` for motion and GPS.
- `playwright.config.mjs`, `e2e/local-customer.mjs`, `e2e/provision-local.mjs`, `e2e/isolated.spec.mjs`, `e2e/store.spec.mjs`, `e2e/cart-sync.spec.mjs` and `tests/postgres/browser-catalog.sql` for isolated verification.

## 5. Remaining risks

- The browser cart remains locally managed. Login merge sends positive deltas and does not provide continuous two-way synchronization. Simultaneous first sync without Web Locks and changes made while an older snapshot is pending warrant browser testing.
- Receipts persist until account erasure. Monitor growth. Cart validation does not reserve stock. Checkout revalidates it.
- A malformed file can only report records reached before parsing stopped. Multiline CSV records use the ending source line. Database rollback identifies affected rows but cannot isolate a single offending row from a generic database error.
- No production-scale query benchmark or independent per-window quota was tested. No separate window quota exists in the current configuration.

## 6. Final status

FIXED & VERIFIED

All six requested issues passed their verification checks. Two complete isolated Playwright runs passed all 59 cases, including the original 19 failures and the four previously skipped tests. No deployment was performed.
