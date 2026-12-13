# Security report

The copied demo was not production-safe: it trusted browser state for orders, prices, delivery configuration, and admin changes. The production baseline removes no original files, but it marks those paths as incomplete until server handlers and RLS-backed mutations replace them.

The SQL foundation enables RLS and links records to authenticated users. The hardening migration restricts the `SECURITY DEFINER` role helper, adds explicit role values, and adds protected refunds, coupons, reviews, and notifications. Review every policy with Supabase advisors before applying it.

Remaining security work includes CSRF strategy for mutations, rate limiting, OTP abuse controls, upload MIME/size validation, payment signature and webhook verification, security headers/CSP, dependency scanning, audit-log coverage, and incident response procedures.
