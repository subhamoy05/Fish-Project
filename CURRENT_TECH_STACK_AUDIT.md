# TazaMachh Current Technology Stack Audit

Audit date: 2026-12-11  
Scope: read-only inspection of the current repository, source, package manifests, lockfile, configuration, tests, environment-variable names, and Supabase migrations. Secret values were not read or included. No application code was modified.

## Executive summary

TazaMachh is currently a Vite 8 + React 19 single-page browser demo written in TypeScript, with React Router, Tailwind CSS v4 through the Vite plugin, Framer Motion, Radix Dialog, and Lucide icons. The running application is client-only: catalog, cart, orders, settings, delivery rules, and admin screens use in-memory state and `localStorage`; there is no implemented backend API, Supabase client, authentication flow, payment gateway call, webhook, or server-side authorization.

The repository does contain two additive Supabase SQL migrations that define a promising production data model, RLS, role enum, auth trigger, catalog, orders, payments, delivery, support, and audit tables. The project documentation states that these migrations have not been applied and that the production service layer is still pending.

Read-only verification: `npm test` passed 11/11 tests; `npx tsc --noEmit` passed. No build was run because Vite build output could create generated workspace changes during this read-only audit.

## 1. Current frontend framework and version

- React `19.3.1` with `react-dom` `19.3.1`.
- Vite `8.4.1` as the dev server and bundler.
- React Router DOM `7.18.7`; routes are declared in `src/app.tsx`.
- TypeScript `7.0.2`, strict mode enabled, JSX transform `react-jsx`.
- Application entry points: `index.html` -> `src/main.tsx` -> `src/app.tsx`.
- This is a client-side SPA, not Next.js. There is no SSR, server component, API route, middleware, or route-level server boundary.

## 2. Backend framework and API architecture

There is no implemented backend framework or API. `API_DOCUMENTATION.md` explicitly describes the API as not yet existing. Client functions in `src/delivery-demo.ts`, `src/delivery.ts`, and `src/store.ts` simulate order operations and persistence.

The intended backend direction is Supabase/Postgres plus server-side functions or endpoints for OTP, catalog, address validation, checkout reservation, payment/webhooks/refunds, order tracking, support, admin, riders, and notifications. None of those production endpoints are present in `src`, and no Supabase client is instantiated.

## 3. Programming languages

- TypeScript/TSX: all application source and Vite configuration.
- JavaScript/ES modules: Node test files (`tests/*.test.mjs`) and package scripts.
- SQL/PostgreSQL: `supabase/migrations/*.sql`.
- CSS: `src/styles.css`.
- JSON/Markdown/SVG/WebP assets: configuration, documentation, and static media.

## 4. Styling and UI libraries

- Tailwind CSS `4.3.5`, integrated with `@tailwindcss/vite` `4.3.5`.
- The main visual system is still largely custom CSS in `src/styles.css`; no Tailwind config file was found.
- Radix UI Dialog `@radix-ui/react-dialog` `1.3.1` is used for overlays/modal behavior in `src/ui.tsx`.
- Lucide React `1.87.0` supplies icons.
- No shadcn/ui, MUI, Chakra, Ant Design, Bootstrap, or other full component system was found.

## 5. Animation libraries

- Framer Motion `14.14.0` is used for page transitions, product cards, metrics, hero content, cart totals, and toast animation.
- The code includes reduced-motion handling via `useReducedMotion` and CSS `prefers-reduced-motion` rules.
- `src/pond.tsx` and `src/pond-shader.ts` implement a custom interactive water/pond visual; no separate WebGL framework was found.

## 6. Database and Supabase integration

Declared packages: `@supabase/supabase-js` `2.120.0` and `@supabase/ssr` `0.12.7`. They are installed/locked but are not imported by application source, so there is currently no runtime Supabase integration.

The two migrations define:

- Auth-linked `profiles` and `user_roles`.
- Roles: `owner`, `admin`, `delivery_staff`, `customer`.
- Catalog: categories, products, variants, preparations, daily prices, daily inventory.
- Commerce: carts are not present in the migration; orders, order items, statuses, capacity reservations, payments, webhook events, refunds/invoices are only partially represented (payments and webhook events exist; refunds/invoices do not).
- Operations: delivery assignments, rider locations, proofs, wallet ledger, support tickets, audit logs, business settings.
- RLS on the listed exposed tables and policies for customer ownership, riders, staff, admins, active catalog, prices, and inventory.
- An auth signup trigger that creates a profile and customer role.

Important state: repository documentation says the migration is not yet applied to Supabase. There is no `supabase/config.toml`, seed file, Edge Function, generated database types file, storage bucket policy, or deployment pipeline in the repository.

Supabase security observations:

- Positive: most user/data tables explicitly enable RLS; ownership predicates use `auth.uid()`; client-facing catalog reads are restricted to active rows; service-role and secret environment names are not referenced by client code.
- High priority before deployment: `public.has_role(...)` is `SECURITY DEFINER` in the exposed `public` schema and the migration does not revoke default `EXECUTE` from `PUBLIC`. It should be reviewed, locked down, and kept out of a public API surface where possible.
- High priority: there are no policies for several privileged tables and no server mutation path, so the current model cannot yet perform safe customer checkout, order creation, or admin workflows.
- Review required: `daily_inventory` is readable to the public for current/future rows; confirm that quantities and stock policy are intentionally public.
- Review required: admin/staff policies are incomplete for a full operational workflow (for example, admin access to orders and delivery changes is not consistently expressed in the migration).
- The auth trigger reads `raw_user_meta_data` only for profile display data; authorization should continue to use `user_roles`, not user-editable metadata.

## 7. Authentication and authorization

Current application: no authentication UI, session handling, OTP flow, protected route, or authorization enforcement. The `/admin` route is a demo screen, not an authenticated admin area.

Planned database foundation: Supabase Auth users, mobile verification metadata, profile records, role rows, and RLS. The required OTP provider and WhatsApp credentials are listed as blockers/documentation only; no provider integration exists.

Production gap: every mutation needs a trusted server boundary, authenticated identity, role check, server time, idempotency, and authoritative totals/status transitions. The current client can be inspected and manipulated by the browser.

## 8. State management and data fetching

- Local React state (`useState`, `useEffect`, `useRef`, lazy/Suspense) and custom `useStored` in `src/store.ts`.
- Browser persistence via `localStorage` under `freshcatch:*`; one session-dismissal flag uses `sessionStorage`.
- No Redux, Zustand, Jotai, TanStack Query, SWR, Apollo, or data-fetching abstraction.
- No API fetch for commerce data. Optional reverse geocoding calls `VITE_REVERSE_GEOCODE_URL` from the browser and sends latitude/longitude query parameters.
- Web Locks are used by the demo order flow to serialize placement within one origin/browser profile; this is not cross-user transactional capacity control.

## 9. Payment gateway integration

No payment gateway is integrated. Razorpay-related environment names exist in `.env.example` (`VITE_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`), but source has no Razorpay SDK/import, checkout creation, signature verification, webhook handler, capture/refund flow, or server secret usage. COD and UPI are simulated choices in the demo.

## 10. Dependencies and versions

Versions below are the package-lock resolved root/runtime versions; `package.json` uses caret ranges for dependencies.

| Package | Declared/resolved version | Role |
|---|---:|---|
| react / react-dom | 19.3.1 | UI runtime |
| vite | 8.4.1 | Bundler/dev server |
| typescript | 7.0.2 | Type checking |
| react-router-dom | 7.18.7 | SPA routing |
| tailwindcss / @tailwindcss/vite | 4.3.5 | Styling/build integration |
| framer-motion | 14.14.0 | Animation |
| lucide-react | 1.87.0 | Icons |
| @radix-ui/react-dialog | 1.3.1 | Dialog primitive |
| @supabase/supabase-js | 2.120.0 | Installed, unused currently |
| @supabase/ssr | 0.12.7 | Installed, unused currently |

The lockfile is present. Caret ranges permit future drift unless CI uses the lockfile. `npm test` and strict TypeScript checking pass. There is no lint, formatting, E2E, dependency audit, or CI script in `package.json`.

## 11. Hosting and deployment configuration

No Vercel, Netlify, Cloudflare, Docker, GitHub Actions, or hosting-specific configuration was found. The project is deployable as a Vite static SPA in principle, but history-fallback rewrites for client routes (`/shop`, `/orders`, `/admin`, etc.), environment injection, HTTPS, CSP, cache policy, monitoring, and secret management are not configured in-repo.

## 12. Complete project folder structure

```text
.
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── .env.example
├── README.md
├── API_DOCUMENTATION.md
├── DATABASE_SCHEMA.md
├── IMPLEMENTATION_CHECKLIST.md
├── BLOCKERS.md
├── PROJECT_STATUS.md
├── PRODUCTION_READINESS.md
├── TEST_REPORT.md
├── public/
│   ├── freshcatch.svg
│   ├── tazamachh.png
│   └── fish/*.webp
├── src/
│   ├── main.tsx, app.tsx, admin.tsx, checkout.tsx
│   ├── store.ts, catalog.ts, business.ts
│   ├── delivery.ts, delivery-demo.ts, delivery-location.tsx, delivery-admin.tsx
│   ├── experience.tsx, ui.tsx, pond.tsx, pond-shader.ts
│   └── styles.css
├── tests/
│   ├── business.test.mjs, delivery.test.mjs, ordering.test.mjs
└── supabase/
    ├── README.md
    └── migrations/
        ├── 202612110001_initial_schema.sql
        └── 202612110002_catalog_auth_foundation.sql
```

`node_modules/` exists locally but is excluded from the application structure above. No server, API, functions, generated types, seed, or deployment directories exist.

## 13. Existing functional features

- Storefront/home experience with fish imagery, editorial sections, categories, reviews, FAQs, and responsive navigation.
- Catalog browsing with search, category, price range, sort, weight, cut/preparation, product detail, and responsive filters.
- Cart drawer/page with quantity changes, subtotal, delivery fee, free-delivery threshold, and local persistence.
- Delivery location selection, PIN/service-area rules, optional browser geolocation/reverse lookup, cutoff, holiday, capacity, and delivery-window demo logic.
- Checkout form and order confirmation/history stored in the browser.
- Demo order cancellation/status handling and sample records.
- Admin overview, orders, settings, delivery configuration, search/filtering, status editing, and CSV/export-style demo operations.
- Unit tests for business rules, delivery rules, pricing, scheduling, and demo order reservation behavior.

## 14. Demo data, mock APIs, and placeholders

- Product catalog, prices, settings, reviews, and sample orders are hard-coded in source.
- `localStorage` is the persistence layer; there is no shared database state.
- COD and UPI are explicitly simulated.
- Admin data and status transitions are browser-local and unauthenticated.
- Reverse geocoding is an optional browser call to a configurable URL, not a protected backend integration.
- Documentation contains placeholders/blockers for OTP, WhatsApp, Google Maps, procurement, notifications, payment webhooks, rider tooling, refunds, and support operations.
- Supabase SQL is a foundation/migration proposal, not an active API implementation.

## 15. Security and production-readiness findings

### Critical/high risk

- No authentication or authorization on the storefront’s order state or admin screen.
- Client-controlled prices, totals, delivery rules, order statuses, and capacity; a browser user can alter them.
- No server-side checkout reservation or concurrency control across customers.
- No payment verification, webhook idempotency, refund reconciliation, or secret-bearing server endpoint.
- No production API, validation boundary, rate limiting, abuse controls, audit trail in the running app, or notification delivery.
- Supabase migration needs review of `SECURITY DEFINER` role helper exposure and completeness of privileged policies before applying.

### Medium/operational risk

- Sensitive customer/order data is stored in browser localStorage; shared devices and browser extensions can expose it.
- Reverse-geocoding requests expose user location to the configured provider from the browser; provider terms, attribution, abuse limits, and privacy handling are not enforced by this app.
- No CSP, security headers, dependency audit, SAST, CI, observability, error reporting, backup/restore, or incident procedures are configured.
- Caret dependency ranges can drift; lockfile should be enforced in CI and dependency vulnerabilities scanned.
- Static-host route rewrites and environment configuration are unspecified.
- No automated browser accessibility, responsive-device, or payment/auth integration coverage.

## 16. Reusable components and business logic

Reusable UI/components include `Overlay`, product cards, fish image handling, category links, journey/reviews, order history, delivery location modal/header selector, counters, filters, admin order table, and pond background.

Reusable domain logic includes currency/weight/line totals, delivery fee, date/window formatting, next-slot scheduling, PIN/service-area resolution, cutoff/holiday/capacity rules, Indian mobile normalization, preparation validation, price validation, and demo reservation logic. These functions are good candidates for shared domain packages or server-side validation, but their authoritative copies must move behind a trusted API during migration.

## 17. Migration compatibility and risk table

| Current technology | Recommended technology | Migration required? | Reusable code | Breaking-change risks | Complexity |
|---|---|---|---|---|---|
| Vite SPA | Next.js App Router | Yes | React components, domain functions, CSS/assets | Router APIs, server/client boundaries, SSR hydration, asset/env handling | High |
| TypeScript strict TSX | TypeScript strict TSX | No major rewrite | Nearly all source types and logic | Next.js conventions and server-only imports | Low |
| Custom CSS + Tailwind v4 plugin | Tailwind CSS v4 in Next.js | Low/partial | Design tokens, most classes, assets | Build pipeline, CSS ordering, global style import | Low-Medium |
| React Router DOM | Next.js file/app routing | Yes | Route content and navigation intent | `Link`, params, search params, lazy routes, history semantics | Medium-High |
| Framer Motion | Framer Motion in Next.js | Partial | Animation definitions and reduced-motion behavior | Client component boundaries; bundle/SSR behavior | Medium |
| Radix Dialog | Radix UI or shadcn/Radix | Optional | Dialog markup and accessibility intent | Controlled state and client boundary | Low |
| Lucide React | Lucide React | No | Icon usage | None material beyond package compatibility | Low |
| React/localStorage custom store | Supabase + server actions/API + TanStack Query optional | Yes | Pure pricing/delivery validators and UI shapes | Async state, stale cache, trust boundary, persistence semantics | High |
| Hard-coded catalog/demo data | Supabase catalog/inventory/pricing | Yes | Product presentation and mapping logic | UUID/schema mapping, loading/error states, pricing authority | High |
| Browser demo orders | Supabase orders + transactional checkout function | Yes | Checkout UI and validation concepts | Server totals, idempotency, RLS, status enum mapping | High |
| No auth | Supabase Auth + mobile OTP + protected routes | Yes | Customer profile forms and role concepts | Session/cookie handling, verified-mobile lifecycle, admin gating | High |
| Simulated COD/UPI | Razorpay server integration + webhook verification | Yes | Payment choice UI and payment status display | Async payment states, signature verification, retries/refunds | High |
| Local delivery capacity | Postgres reservation transaction/RPC | Yes | Rule calculations and location UX | Time zones, concurrency, rollback, server clock | High |
| No deployment config | Vercel/managed Next.js deployment or equivalent | Yes | Static assets and env-name inventory | Rewrites, public/private env separation, build/runtime env | Medium |
| SQL migration foundation | Supabase managed Postgres + generated types | Partial | Migration schema and role concepts | Migration ordering, RLS policy corrections, generated type changes | High |

## Recommended migration sequencing after approval

1. Freeze and baseline the current demo behavior with a separate commit/tag and CI checks.
2. Review and harden Supabase migrations/RLS; apply only after staging validation and generated types.
3. Implement authenticated server-side catalog, address, checkout, capacity, order, and admin workflows.
4. Integrate Razorpay/OTP/notifications behind server endpoints and verify webhooks/idempotency.
5. Migrate route-by-route to Next.js while preserving the existing UI and pure domain tests.
6. Add E2E, accessibility, security, payment sandbox, concurrency, observability, and deployment checks before enabling commercial ordering.

## Audit conclusion

The existing website is a coherent, test-covered product demo with reusable UI and domain logic, but it is not production-ready for real orders. The largest compatibility challenge is not React or styling; it is moving trust-sensitive behavior from browser-local state into authenticated, transactional, server-authoritative Supabase workflows. The current website and working tree were preserved. No migration or implementation changes were made.
