# TazaMachh Production Migration Plan

Status: Baseline established; implementation not started  
Date: 2026-12-11  
Source of truth: current repository plus `CURRENT_TECH_STACK_AUDIT.md`

## Guardrails

- Preserve existing uncommitted user changes.
- Preserve the current visual identity, assets, CSS, animations, customer flows, admin layout, and business rules.
- Use additive database migrations only; never reset or delete a live database.
- Keep credentials and secret values out of reports, commits, browser bundles, and logs.
- Do not enable live payments, production notifications, or production deployment without explicit approval and verified credentials.

## Baseline evidence

- Current architecture: Vite 8 + React 19 + TypeScript strict + React Router SPA.
- Current persistence: browser localStorage/sessionStorage and demo client functions.
- Supabase packages are installed but unused at runtime; two SQL migrations are present and documented as not applied.
- Existing unit tests: 11 passing.
- TypeScript: `npx tsc --noEmit` passing.
- Existing production build: passing; Vite reports the main minified chunk at approximately 518 kB and client-module directive warnings.
- Running local demo: `http://localhost:5173/`.
- Desktop baseline UI was observed, including the delivery-location modal and storefront home state.
- Tablet/mobile screenshot capture is pending because the available browser surface does not expose viewport emulation in this session.

## Phases

### 0. Baseline and safety checkpoint

Complete repository inventory, Git status, dependency/version record, tests, typecheck, build, route inventory, UI evidence, and migration documents. No app code changes.

### 1. Migration foundation

Add Next.js scaffolding alongside the existing app only when approved. Establish strict server/client boundaries, global CSS integration, metadata, error/loading/not-found surfaces, and environment-variable conventions. Keep the Vite app runnable until route parity is verified.

### 2. Route-by-route UI migration

Move storefront, shop, product, cart, checkout, orders, admin, and delivery screens one route at a time. Reuse existing components and pure business logic. Replace React Router navigation only after each route has a tested Next.js equivalent.

### 3. Supabase staging foundation

Review both existing migrations, harden SECURITY DEFINER/public execution and RLS gaps, add generated database types, establish staging migration workflow, and add browser/server clients with secure cookie handling. Do not apply to production.

### 4. Real catalog and identity

Implement Supabase-backed catalog, inventory, settings, profiles, mobile OTP verification, saved addresses, database-backed roles, and protected customer/admin/delivery routes.

### 5. Transactional commerce

Implement server-authoritative pricing, delivery rules, idempotent checkout, inventory/capacity reservations, reservation expiry/release, order status transitions, cancellation/refund eligibility, and Asia/Kolkata scheduling.

### 6. Payments and operations

Add Razorpay test-mode server order creation, signature/webhook verification, reconciliation/refunds, delivery assignments/proof/COD records, and admin operational reporting.

### 7. Notifications, quality, and production hardening

Add WhatsApp/email/website notifications, support/reviews, security headers/CSP, rate limiting, audit logging, observability, SEO, accessibility, Playwright, RLS/integration/concurrency/payment tests, CI/CD, backups, rollback, and deployment documentation.

## Approval gates

- Approval before changing package manifests or installing dependencies.
- Approval before creating or applying database migrations against any remote project.
- Approval before entering credentials or connecting external services.
- Approval before production deployment, DNS changes, live payments, notifications, or destructive operations.

## Current blockers

- Repository `.git` permissions prevented creating the requested migration branch; current branch remains unchanged.
- No Supabase project connection, OTP provider, Razorpay merchant credentials, Google Maps credentials, WhatsApp credentials, Resend, Sentry, GA4, Vercel, Cloudflare, or GitHub Actions configuration was supplied.
- No staging database or production environment is available to verify RLS, transactions, webhooks, or backups.
- Browser viewport emulation was unavailable for tablet/mobile baseline capture.
