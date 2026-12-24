# Admin redesign and performance

## Measurement method

The baseline was built from the original Git HEAD in a temporary checkout of the tracked files. Both builds used Next.js 16.5.1 with webpack on Windows. The working build used the local environment file. The baseline checkout had no local environment file.

Run `rtk proxy node scripts/measure-admin-bundle.mjs <project-directory>` after a webpack production build. The script sums the unique JavaScript files in the root main files and the admin workspace client reference manifest, and separately sums their individual gzip sizes. It excludes deferred chunks, CSS, and network overhead. This is a manifest-based estimate of initial JavaScript, not a browser transfer measurement.

| Metric | Baseline | Redesign |
| --- | --- | --- |
| Admin manifest JavaScript, uncompressed | 1,037,335 bytes | 832,677 bytes |
| Admin manifest JavaScript, gzip | 295,667 bytes | 240,120 bytes |
| Dashboard data requests from browser | 1 bootstrap | 1 summary |
| Dashboard database operations, source inspection | 24 data reads excluding authentication | 1 aggregate RPC excluding authentication, when migration is applied |
| Initial dashboard load time | Not measured against a live project | Not measured against a live project |
| Navigation response time | Not measured against a live project | Not measured against a live project |
| Database execution time | No live execution plan available | No live execution plan available |

The database counts describe the normal first-page code paths. Authentication, retries, pagination and realtime connections can add requests. Before the migration is applied the summary endpoint uses a paginated compatibility fallback, which performs more reads. The counts do not measure query cost.

## Changes

- Shared responsive shell with grouped navigation, saved sidebar preference, command search, notifications and profile controls.
- Operational overview with date ranges, paid and authorized amounts, status counts, inventory alerts and quick actions.
- Module-scoped bootstrap data, deferred panel bundles, scoped realtime subscriptions and background refreshes.
- Server-paginated order, product, customer and audit lists with debounced search, sorting and cancellation of obsolete requests. Order and product CSV export retrieves all matching pages on demand.
- Order details use a right-side drawer. Existing mutation endpoints and role checks remain in place.
- Concurrent identical authenticated GET requests are deduplicated. Pending reads are cleared on sign-out.
- The read-only `20261224120000_admin_dashboard_summary.sql` migration adds dashboard and audit-search functions restricted to the service role. Apply it through the normal migration process. It does not change RLS or existing data.

## Files

- Shell and overview — `src/features/admin/components/AdminDashboard.tsx`, `AdminWorkspace.tsx`, `DashboardOverview.tsx`, and `src/app/(admin)/admin/admin.css`.
- Data access — `src/app/api/admin/bootstrap/route.ts`, `dashboard/route.ts`, `catalog-page/route.ts`, `notifications/route.ts`, `orders/route.ts`, `customers/route.ts`, `src/app/api/super-admin/audit/route.ts`, `src/lib/admin-dashboard*.ts`, and `src/lib/storefront-data.ts`.
- Lists and forms — `src/components/admin/OrdersDeliveryPanels.tsx`, `ProductManagementPanel.tsx`, `OffersCustomersContentPanels.tsx`, `SuperAdminPanels.tsx`, `admin-types.ts`, and `order-bin.css`.
- Verification — `tests/admin-dashboard.test.mjs`, `tests/admin-workspace-browser.mjs`, `scripts/measure-admin-bundle.mjs`, and `playwright.config.mjs`.

The isolated browser smoke test uses a local Supabase fixture. It covers the overview at 320, 375, 390, 430, 768, 1024, 1366, 1440 and 1920 pixels, command and mobile navigation, a mocked product submission and restricted navigation. It does not verify live database writes.

Type checking, lint, 68 Node tests, the isolated admin browser test and the webpack production build passed. The existing storefront Playwright suite was attempted with Chrome. Three About tests passed, then three appearance tests failed to find the Appearance radio group. The server also reported DNS failures reaching the configured Supabase host. The run stopped at its three-failure limit, leaving the remaining tests unrun. The default Edge launch failed in this environment, so the config now accepts `ROJFRESH_BROWSER_EXECUTABLE` for an explicit browser path.

## Remaining verification

Live Supabase credentials with an admin session and access to query statistics are needed to measure production LCP, INP, CLS, navigation latency, actual network traffic and EXPLAIN plans. No live database migration or index changes were applied. Delivery, reporting and some Super Admin tables still use their existing bounded or client-side data flows and need further pagination work. Check query plans and index usage on representative data before adding indexes.

The default Turbopack build encountered Windows junction access denial in this environment. The webpack production build is the verified alternative.
