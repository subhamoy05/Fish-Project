# Security and launch blockers

Keep service role credentials in server-only code. Enforce authorization in API routes and RLS policies. Customers must only access their own private records. Validate stock, pricing, delivery rules and payment status on the server. Protect mutations against CSRF and abuse, validate upload types and sizes, and audit privileged changes.

Before commercial launch, verify migrations and RLS on the target database, test concurrent checkout and order idempotency, and verify payment signatures and webhooks for any enabled gateway. Confirm authentication provider configuration, rate limits, backups and incident contacts.

Business owners must confirm service areas, fees, cutoff times, capacity, legal identity, food licensing, tax details, support contacts and cancellation policies. Provider credentials and deployment configuration must be verified in the target environment. Historical reports do not establish current production readiness.
