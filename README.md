# RojFresh

Fresh fish ordering and morning delivery storefront with customer, admin, and delivery operations. Built with Next.js (App Router), React, TypeScript, Tailwind CSS, and Supabase.

## Tech Stack

- **Framework**: Next.js 16 (App Router, Turbopack)
- **Language**: TypeScript (strict mode)
- **UI & Styling**: React 19, Tailwind CSS v4, Radix UI, Lucide Icons, Framer Motion
- **Backend & Auth**: Supabase (`@supabase/supabase-js`, `@supabase/ssr`)
- **Maps**: Leaflet & React Leaflet

## Folder Structure

```text
├── public/                 # Static assets (brand icons, fish & banner images)
├── src/
│   ├── app/                # Next.js App Router pages, layouts, and API routes
│   ├── components/         # Shared UI, layout, map, account, orders, and admin panels
│   │   └── ui/             # Reusable UI primitives (e.g. Overlay)
│   ├── features/           # Feature-based domain modules
│   │   ├── admin/          # Admin access & dashboard
│   │   ├── checkout/       # Checkout & order confirmation
│   │   ├── delivery/       # Delivery location modal, admin panel, demo service
│   │   ├── home/           # Storefront experience & sections
│   │   ├── products/       # Storefront catalog & live data hooks
│   │   └── storefront/     # Main storefront application shell
│   ├── lib/                # Shared utilities, business rules, and Supabase clients
│   │   └── supabase/       # Canonical Supabase browser & server clients
│   ├── styles/             # Global CSS (globals.css)
│   ├── business.ts         # Core business & pricing rules (imported by Node tests)
│   ├── delivery.ts         # Delivery zone & schedule logic (imported by Node tests)
│   └── store.ts            # Core catalog & formatting helpers (imported by Node tests)
├── supabase/
│   └── migrations/         # Historical database migrations
├── tests/                  # Node unit tests (`*.test.mjs`) and Playwright E2E scripts
└── docs/                   # Database, deployment, and security documentation
```

## Local Development

1. Install a supported Node.js release and run `npm ci`.
2. Configure `.env.local` with:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only, never expose to client)
3. Run `npm run dev` and open the URL printed by Next.js.

## Available Scripts

- `npm run dev` — Start Next.js development server
- `npm run build` — Create production build
- `npm run start` — Start production server
- `npm run lint` — Run ESLint
- `npm run typecheck` — Run TypeScript compiler check (`tsc --noEmit`)
- `npm test` — Run unit tests (`node --test tests/*.test.mjs`)
- `npm run test:e2e` — Run Playwright end-to-end tests

## Development Conventions

- Use `@/*` path aliases (mapped to `./src/*`) for application imports.
- Keep privileged Supabase access (`SUPABASE_SERVICE_ROLE_KEY`) strictly server-side in `src/lib/supabase/server.ts` and API routes.
- Place new feature-specific components, hooks, and services inside `src/features/<feature-name>/`.
- Keep shared UI primitives in `src/components/ui/`.
- Note: `src/business.ts`, `src/delivery.ts`, and `src/store.ts` use relative imports so they can be executed directly by `node --test` without a bundler.

## Operations

- [Shared login, dispatch and photo setup](docs/delivery-handover.md)
- [Database setup and schema](docs/database.md)
- [Deployment](docs/deployment.md)
- [Security and outstanding blockers](docs/security.md)

Database migrations live in `supabase/migrations`. Review them against the target environment before applying them.
