# Post-implementation update

Checkout and admin updates no longer authorize manual payments. COD stays pending until verified handover. The authenticated database role cannot execute checkout_cod in the fixture and anon cannot execute cancel_checkout. Edge denied guest access to five private APIs. Account lookups fail closed on database errors and changed phone numbers lose stale verification. Recovery hashes require verification and session binding. A delivery role cannot request a customer code. No provider, deployed grants or RLS signoff.

[Tracker](IMPLEMENTATION_TRACKER.md) · [Release review](FINAL_PRODUCTION_READINESS_REPORT.md)

---

## Original audit baseline

# Defensive controls review

RF01 and RF07 in the master register require action. No live probing, exploit testing or credential testing. npm audit reported zero known advisories. Git history filename check across local refs found only .env.example among .env patterns. This does not clear historical blobs, build artifacts or browser bundles. Run redacted secret scanning in trusted CI, verify privileged clients remain server-only, and check deployed HTTPS, CSP, framing, cookie settings, request origin checks and rate limits against [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/).

## Identity investigation
- src/components/auth/CustomerAuthFlow.tsx:174–177,218–223 builds OAuth and signup callbacks from browser origin. src/lib/auth-utils.ts:10 uses localhost as a relative URL parser. Neither proves production redirects to localhost. Compare actual initial origin, provider return, Supabase Site URL, allowed redirects and final callback in staging. Verify existing and first-time identities separately.
- Reset points to /reset-password at line 285. Also /auth/reset-password and /auth/accept-invite exist. Trace code and fragment handling through src/app/auth/callback/route.ts and invitation/recovery tests. Check email templates, expired links, same and different browsers, password persistence and single use with an isolated mailbox.
- src/app/api/customer/account/route.ts:205–251 distinguishes verified phone and profile data. Compare normalized number, authenticated user ID, persisted profile and completion state after refresh. Same owner should be idempotent. Preserve other owners and investigate collisions before any merge.
- Customer /account, partner /delivery/dashboard, admin /admin/overview. src/app/super-admin/dashboard/page.tsx:4–5 requires super_admin and redirects to shared admin overview. Confirm privileged controls and API checks independently for each role, revoked sessions and suspended staff. No live RLS or session certification.

## Handover
src/app/api/delivery/partner/orders/route.ts:327–380 separates verification and customer lookup by customer ID and reference. Check secret presence by health status only, out_for_delivery, open arrived attempt, cleared pending flag and valid Looks OK proof. Upload success alone does not issue a code. Observe customer request and refresh after proof validation. SQL 20261220225612_handover.sql:168–174 sets six sends, one minute spacing, ten minute validity and five guesses per issue. Verify customer-only visibility, assigned partner scope, proof replacement, expiry and atomic completion in staging. No confirmed production cause.
