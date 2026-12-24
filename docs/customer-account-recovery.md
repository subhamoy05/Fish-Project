# Customer account recovery and deletion

Customers confirm their identity before scheduling deletion. The database immediately marks the profile pending and sets the deadline 72 hours after the server timestamp. Existing data remains available for recovery until the deadline. Signing in opens the recovery page. The customer must explicitly restore the account. Expired accounts enter processing and cannot be restored.

## Deployment

1. Review the migrations and take a database backup. Test against a staging Supabase project with representative orders, refunds, storage objects and shared identities. Apply migrations with `supabase db push` from the project root using the intended linked project.
2. Configure the application server with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_ORIGIN` and `ACCOUNT_ERASURE_CRON_SECRET`. Use the exact HTTPS origin for APP_ORIGIN and a long randomly generated secret for the cron endpoint. Keep service-role and cron secrets server-side.
3. Enable Supabase Cron, pg_net and Vault. In Vault create `rojfresh_app_origin` with the same HTTPS origin and `rojfresh_erasure_cron_secret` with the exact value of ACCOUNT_ERASURE_CRON_SECRET. The migration schedules `rojfresh-customer-erasure` every five minutes. Without both Vault entries the job makes no HTTP request.
4. In Supabase Auth configure the site URL and allow the application callback URLs, including `/auth/callback` and `/auth/delete-verify`. Enable the Google provider and configure its OAuth credentials. Phone verification requires the existing SMS provider configuration.
5. For email delivery configure `RESEND_API_KEY` and `ACCOUNT_EMAIL_FROM` with a verified sender. Without these values notifications remain queued. The worker sends requested, reminder, restored and deleted notifications through Resend. Recovery links require a fresh authenticated session.

## Verification

Run `npm test`, `npm run typecheck` and `npm run lint`. The SQL tests use an embedded PostgreSQL engine with a minimal Supabase fixture. They do not exercise hosted Auth, real OAuth, storage, Vault, pg_net, mail or concurrent database connections.

On staging, confirm a test customer can request deletion, that existing sessions lose access, and that signing in with each enabled method opens /account/recover. Restore before the deadline and verify orders, addresses and favourites remain. Check that a repeated request does not extend the deadline and that recovery is rejected at the deadline. Verify a shared delivery or staff identity cannot be deleted. Exercise concurrent recovery and cleanup using two database connections and confirm only one succeeds.

Confirm `cron.job` and `cron.job_run_details` show the scheduled job. Inspect pg_net responses and application logs for non-2xx responses. Test expiry without an open browser and verify Auth and storage removal, retained financial records, and notification delivery. Failed items are retried after 15 minutes. Review pending jobs and mail outbox rows if processing stalls. A successful pg_net enqueue alone does not confirm application success.

## Retention

The cleanup preserves pseudonymous order and financial records and removes customer personal data and eligible storage objects. Review retention requirements and backup policies before production deployment. Existing backups follow the project's retention policy.
