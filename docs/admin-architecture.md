# RojFresh administration

Local sign-in is http://localhost:3000/admin/login with npm run dev. Production uses the same path on the storefront origin. Signing in uses the existing Supabase browser session. Switching accounts here also changes the storefront session in this browser.

## Routing and changed files

- src/app/admin/layout.tsx moved to src/app/(admin)/admin/layout.tsx. The group adds admin.css, loading.tsx and error.tsx.
- src/app/admin/page.tsx moved to src/app/(admin)/admin/login/page.tsx. The protected page is src/app/(admin)/admin/[[...section]]/page.tsx.
- src/app/(storefront)/layout.tsx and src/features/storefront/StorefrontApp.tsx isolate the storefront.
- src/features/admin/components/AdminAccess.tsx handles password entry. AdminWorkspace.tsx owns the browser client and logout. AdminDashboard.tsx renders the sidebar, header and existing panels.
- src/lib/supabase-server.ts verifies users and reads assigned roles. The changed handlers are src/app/api/admin/{session,cancellations,customers,operations}/route.ts.
- supabase/migrations/20261220221114_admin_boundary.sql and tests/admin-auth.test.mjs cover database hardening and request guard tests respectively.
- docs/admin-architecture.md records the rollout and boundaries.

## Extending the application

Admin and super_admin can visit /admin and its orders, products, categories, inventory, customers, delivery, offers, reports, settings, cancellations and combos sections. The content alias redirects to settings. Only super_admin can open staff, features, analytics, audit or health.

Add a new section to the server allowlist and dashboard navigation. Check the role again inside every handler and any future server action before reading or changing data. Keep interactive panels in src/components/admin and generic controls in src/components/shared. For a separate deployment, move the admin route group, admin components, admin features and admin APIs together. Extract shared lib types and domain utilities, move relevant global CSS, configure the new origin and establish a session there. The browser currently uses same-origin API requests.

Use category records, products and variants for grocery expansion. Validate units, stock increments and preparation options per category before publishing. The current storefront search, imagery, copy and portion rules still include fish-specific assumptions.

## Release checks

1. Confirm at least one trusted account has an explicit super_admin row in public.user_roles. Legacy owner and operations_manager assignments alone no longer grant access. No accounts are automatically promoted.
2. Test the migration against a staging copy with the earlier migrations applied. Check anonymous catalog reads, customer own-order visibility, blocked cross-account reads, role and audit write denial, admin API writes, and super_admin-only access. Check any external integrations that write directly to the affected tables.
3. Run npm test, npm run typecheck, npm run lint and npm run build. Exercise Google OAuth, admin sign-in and logout, a staging checkout, payment, delivery tracking and cancellation before production release.
4. Deploy the migration and application together. Check server logs for audit failures. Audit writes are best effort and do not roll back completed operations.
