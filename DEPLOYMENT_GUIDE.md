# Deployment guide

1. Create isolated Supabase projects and configure phone OTP, storage, and RLS.
2. Set server-only secrets in Vercel: Supabase service key, SMS credentials, payment secrets, webhook secret, and notification credentials.
3. Set only publishable Supabase values under `NEXT_PUBLIC_`.
4. Apply migrations, create the initial admin through a controlled procedure, and verify empty-state dashboards.
5. Run lint, typecheck, tests, and build in CI with `npm ci`.
6. Configure HTTPS, domain, monitoring, backups, rollback, webhook retries, and a launch smoke test.

No public deployment or live infrastructure change has been performed.
