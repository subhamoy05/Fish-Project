# TazaMachh production audit report

Audit date: 2026-12-14  
Repository: `D:\PROJECTS\TazaMachh-Production`  
Original demo: `D:\PROJECTS\Fish Order Project`

## Architecture

The application uses Next.js App Router, React, TypeScript, Tailwind-compatible CSS, Supabase Auth, Supabase PostgreSQL migrations, and a shared storefront shell. The admin route uses Supabase email/password authentication, checks `public.user_roles`, and renders a separate role-aware operations layout.

Detailed mapping is documented in `WEBSITE_FEATURE_AUDIT.md`, `ADMIN_FEATURE_MAPPING.md`, and `SUPER_ADMIN_FEATURE_MAPPING.md`.

## Verification matrix

| Area | Status | Evidence / limitation |
| --- | --- | --- |
| Original project preserved | PASS | Production copy has an independent Git repository. |
| Admin email/password login | PASS | `src/admin-access.tsx` uses `signInWithPassword`. |
| Admin and Super Admin role check | PASS | Multiple role rows are accepted; RLS self-role policy is in migration `202612140004`. |
| Customer blocked from admin UI | PASS | Only approved roles enter `AdminDashboard`; unauthorized sessions are signed out. |
| Database RLS | PASS | Role, catalog, order, profile, payment, inventory, and area policies are versioned. Apply migrations to verify against the target project. |
| Admin dashboard overview | PASS | Live orders, products, profiles, revenue, pending orders, and tomorrow delivery queries. |
| Realtime admin refresh | PASS | Orders and products subscribe to Supabase Realtime and reload on changes. |
| Admin logout | PASS | Supabase sign-out clears the dashboard authorization state. |
| Production typecheck | PASS | `npm run typecheck`. |
| Production lint | PASS | `npm run lint -- --quiet`. |
| Production build | PASS | Next.js production build completed. |
| Existing unit tests | PASS | 11/11 tests passed in the original test suite. |
| Customer database checkout | BLOCKED | Current storefront checkout still uses `delivery-demo.ts` and localStorage; it needs server route handlers and transactional SQL. |
| Admin CRUD mutations | BLOCKED | Dashboard read views are live; product/order/inventory/staff mutations need server actions or route handlers. |
| Server middleware protection | BLOCKED | Current App shell performs the role gate client-side. RLS protects database reads, but middleware/server authorization is still required before launch. |
| Payment/refund integration | BLOCKED | No gateway credentials or verified webhook implementation are configured. |
| OTP/notification integrations | BLOCKED | External provider credentials are unavailable. |

## Security changes

- No service-role key is sent to the browser.
- Public admin registration remains disabled.
- `user_roles` RLS exposes only the current user's roles.
- Admin policies require assigned roles.
- Role helper execution is restricted to authenticated users.
- Logout clears the active dashboard state.
- No demo credentials were added.

## Manual configuration

1. Apply migrations in order to an isolated Supabase project.
2. Enable Realtime for `orders` and `products` if it is not already enabled.
3. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the same project used by the migrations.
4. Create users in Supabase Auth and assign `admin` or `super_admin` in `public.user_roles`.
5. Implement and test server-side checkout, payment webhooks, and admin mutations before launch.

## Readiness decision

NOT PRODUCTION-READY. The authenticated live admin read dashboard is functional and verified, but the customer ordering path and privileged write APIs still depend on demo/local browser logic or are not implemented. No public deployment or live database mutation was performed by this audit.
