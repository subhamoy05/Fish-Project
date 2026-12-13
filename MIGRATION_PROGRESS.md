# TazaMachh Migration Progress

Last updated: 2026-12-11

## Phase 0 — Baseline

Status: Complete with blockers noted

Completed:

- Inspected repository structure, source, configuration, lockfile, migrations, tests, and environment-variable names without exposing values.
- Reviewed current architecture in `CURRENT_TECH_STACK_AUDIT.md`.
- Recorded current Git status; existing modified and untracked files were preserved.
- Attempted dedicated migration branch creation. Both slash and flat branch names were blocked by `.git` permission errors; no branch or file changes resulted from the attempt.
- Ran `npm test`: 11/11 passing.
- Ran `npx tsc --noEmit`: passing.
- Ran `npm run build`: passing.
- Observed local desktop storefront and initial delivery-location modal at `http://localhost:5173/`.
- Confirmed the running demo remains Vite/localStorage based and has no runtime Supabase connection.

Build notes:

- Main minified JS chunk is approximately 518 kB.
- Vite emitted dependency module-level `use client` directive warnings for React Router, Radix, Framer Motion, and Lucide packages.

Pending:

- Tablet/mobile screenshots: browser viewport capability unavailable.
- Dedicated Git branch: requires repository permission repair or user-created branch.
- All implementation phases: waiting for approval and required credentials/infrastructure.

## Phase 1 onward

### Phase 1 — Migration foundation

Status: Complete

Completed:

- Verified official Next.js guidance: App Router, React 19 compatibility, and Node 20.9+ minimum. Current Node is 24.20.0.
- Installed Next.js `16.5.1`; npm audit reported zero vulnerabilities.
- Kept the existing UI components and business logic active while the route foundation was migrated.
- Added `ARCHITECTURE.md` with server/client boundaries and the initial route map.

At the time of this checkpoint, the following were not started:

- Next.js app directory routes and root layout.
- Supabase client/session integration.
- Database migration application or remote connection.
- Payment, OTP, maps, notifications, deployment, or production infrastructure.

Historical checkpoint: the Next.js root shell and native route foundation were subsequently completed in Phase 2.

Post-install verification:

- `npm test`: 11/11 passing.
- `npx tsc --noEmit`: passing.
- The original Vite production build passed before removal; the current Next production build is verified in Phase 2.

Next shell verification:

- `npm run next:build`: passing; `/` and `/_not-found` prerender successfully.
- Browser smoke check was attempted against the local Next dev server, but the browser sandbox could not connect to the process-bound localhost port. This is an environment limitation, not a reported application error.
- Next generated `next-env.d.ts` and updated `tsconfig.json` with the required Next TypeScript plugin/options.

Historical bridge checkpoint: a temporary catch-all and React Router bridge existed during the first migration step; it was removed in Phase 2 after native routes passed build and tests.

### Phase 2 — Native Next.js routing and legacy cleanup

Status: Complete for the frontend routing/build foundation

Completed:

- Replaced React Router imports and route primitives with `next/link`/Next navigation and explicit App Router route files.
- Added native routes for `/`, `/shop`, `/product/[id]`, `/cart`, `/checkout`, `/orders`, `/order/[ref]`, and `/admin`.
- Removed the catch-all migration route and legacy app wrapper.
- Removed Vite config, HTML entrypoint, and `src/main.tsx`.
- Removed Vite, `@tailwindcss/vite`, and `react-router-dom` from dependencies.
- Switched standard scripts to Next `dev`, `build`, `start`, `lint`, `typecheck`, `test`, and `test:e2e`.
- Replaced `VITE_REVERSE_GEOCODE_URL` usage with `NEXT_PUBLIC_REVERSE_GEOCODE_URL`.
- Added ESLint 9 with `eslint-config-next` 16.5.1 and aligned TypeScript to 5.9.3 for peer compatibility.
- Added SSR-safe `useSyncExternalStore` server snapshots and Suspense handling for App Router prerendering.

Verification:

- `npm run lint`: passed with four warnings for existing `<img>` usage and config style.
- `npm run build`: passed; all eight native routes generated successfully.
- `npm run typecheck`: passed.
- `npm test`: 11/11 passing.

Remaining production migration:

- The shared storefront client still contains demo localStorage persistence and internal pathname-based page selection; this is the next refactor target for true route-level component separation.
- Supabase Auth, database repositories, RLS hardening, real catalog/inventory/orders, payments, delivery operations, notifications, and deployment are not yet connected.
