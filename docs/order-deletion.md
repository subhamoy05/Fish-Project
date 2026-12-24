# Super Admin permanent order deletion

The Orders screen supports individual, selected, and filtered deletion. Settings contains Order Data Management for date ranges, completed or cancelled orders, and the entire history. The server verifies the current database role and previews a fixed set of order IDs. Global deletion requires `DELETE ALL ORDERS` and a sign-in within ten minutes.

## Deployment

1. Review and apply `supabase/migrations/20261224170000_super_admin_order_deletion.sql` to staging first. It changes nullable references and adds indexes and protected job/audit tables. Schedule the migration for a suitable maintenance window on a large database.
2. Deploy the application with the existing server-only Supabase service role configuration. Set a strong random `ORDER_DELETION_CRON_SECRET` in the server environment.
3. Configure Supabase Vault secrets `rojfresh_app_origin` (the deployed HTTPS origin, without a trailing slash) and `rojfresh_order_deletion_cron_secret` (the same secret). Apply `supabase/migrations/20261224171000_order_deletion_worker.sql` with pg_cron, pg_net and Vault available. The worker runs every minute.
4. Verify the scheduled job, internal endpoint, and storage cleanup using disposable staging orders. The worker is needed to resume large jobs after the browser closes and retry failed file cleanup.

No production deletion is performed by either migration. Do not run a deletion against production as a deployment test.

## Retention and recovery

Orders and eligible operational history are physically deleted in transactions of up to 50 orders. Previews are limited to 100,000 orders. A changed target stops the next batch for review. Earlier completed batches remain deleted. Failed or stale jobs are visible in Order Data Management. An optional CSV export is available before starting.

Payments, refunds, wallet entries, coupon redemption records, support tickets, reviews, and cash collection evidence are retained with an order reference where applicable. External payments and refunds are untouched, and outstanding cash remains available for reconciliation. Stock is restored only for unprepared orders eligible under the existing cancellation rule. Verified order-specific proof files are queued for removal through the Storage API. Shared or unverifiable proof paths are retained. Cleanup failures remain queued for retry.

Administrative audit records are stored separately from order history. An unexpected foreign key blocks deletion until its retention behavior is reviewed.

## Verification

Run `npm test`, `npx tsc --noEmit`, `npm run lint`, and `npm run build`. The isolated PostgreSQL tests use PGlite and never connect to production. For environments where Turbopack cannot create Windows junctions, `npx next build --webpack` produces a production build.
