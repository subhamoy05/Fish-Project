# Post-implementation update

Implementation approved for local changes. Work across phases 1–6 is recorded in the tracker. Staging, migration approval, legal signoff and real provider verification remain separate gates. Continue with the deployment sequence in the final report.

[Tracker](IMPLEMENTATION_TRACKER.md) · [Release review](FINAL_PRODUCTION_READINESS_REPORT.md)

---

## Original audit baseline

# Approval required before implementation

Estimates in engineer days, excluding provider and owner turnaround. See master IDs for acceptance tests.

|Phase|Files and work|Dependencies and approval|Risk and exit test|Days|
|---|---|---|---|---|
|1 Integrity|src/app/api/orders/route.ts, src/lib/platform-defaults.ts, supabase/migrations RF01–03,07|Owner payment decision, DBA restore drill|Checkout downtime. Require atomic failure and race tests|4–8|
|2 Lifecycle|CheckoutView.tsx RF04, CustomerAuthFlow.tsx, auth/callback, customer/account, cancellation routes|Phase 1, provider sandbox and identity admin|Session loss and duplicate refunds. Run replay, recovery, invite and refund cases|4–7|
|3 Operations|src/components/admin, src/app/api/super-admin, delivery/partner/orders and src/components/delivery|Phase 2, staff approval and isolated storage|Role regression. Exercise assignment, audit, photo and code lifecycle|3–6|
|4 Customer|src/app/(storefront), account, map and auth components RF05|Approved policies and UX signoff|Form loss. Device matrix, deep links and search retest|3–5|
|5 Quality|src/app/layout.tsx, src/styles, storefront and product components|Stable UI, agreed budgets|Image or indexing regression. Lighthouse, keyboard and metadata review|2–5|
|6 Release|package.json, tests, src/features/storefront RF06,08|CI and release owner approval|Flaky tests and dependency drift. Clean install, full suite, staging rehearsal and rollback|3–6|

Keep App Router pages and handlers thin. Group catalog, checkout, orders, identity and fulfillment under src/features with separate server services, domain functions and components. Keep shared controls in src/components, infrastructure in src/lib and versioned SQL in supabase/migrations. Before cleanup trace dynamic imports, CSS URLs and storage paths. Unused assets, dependencies, circular imports and duplicate implementations have not been conclusively classified. No deletions recommended.
