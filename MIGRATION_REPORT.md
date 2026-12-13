# TazaMachh production migration report

This project is an independent production workspace copied from `D:\PROJECTS\Fish Order Project` on 2026-12-14. The original project was not modified.

## Current state

The source preserves the TazaMachh storefront, visual branding, catalog presentation, responsive layouts, delivery-area UX, and domain validation helpers. The original application still contains browser-only demo behavior: localStorage orders and settings, seeded sample orders, hard-coded catalog data, an unauthenticated admin route, and simulated UPI.

The production database foundation is present in `supabase/migrations`, but it has not been applied to a Supabase project. No credentials or external services were available, so OTP, payment gateway, webhook, WhatsApp, storage, and production notifications are not claimed as complete.

## Required completion work

1. Install and pin dependencies, then restore a clean Next.js build.
2. Add Supabase SSR clients and authenticated phone OTP flow.
3. Replace localStorage mutations with server route handlers backed by transactional SQL/RPC functions.
4. Add admin and delivery-staff authorization on server and database policies.
5. Add inventory reservation, payment verification/webhooks, refunds, coupons, reviews, support, notifications, and audit UI.
6. Configure a separate Supabase project, SMS provider, payment provider, and deployment environment.

## Verification

The original repository's unit suite passed 11/11 tests. Typecheck and lint currently fail in the original baseline because the installed dependency tree is incomplete (`next` and `eslint` are missing). No live database or payment integration was exercised.

