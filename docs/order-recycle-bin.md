# Order History and Recycle Bin

## Deployment

1. Check that the target Supabase project has the existing RojFresh migrations through `20261220225612_handover.sql`, including the admin boundary and both cancellation migrations. Review the pending migration list before deploying.
2. Apply [20261220235900_order_bin.sql](../supabase/migrations/20261220235900_order_bin.sql) once in staging through the usual migration pipeline or Supabase SQL Editor. The transaction adds nullable columns, indexes, restrictive policies and service-only functions. It does not move or remove orders. Schedule the index build during low traffic on large tables.
3. Keep the existing Supabase URL, publishable key and server-only service role configuration. No new environment variable is required. Deploy the Next.js build after the migration. The admin bootstrap uses the PostgREST computed field `order_can_archive`.
4. Sign in at `/admin/orders` on staging. Use synthetic delivered and paid orders for single delete and bulk restore. Verify the order disappears from Order History, remains in customer history and reports, and returns after restoration. Check `audit_logs` for `order.delete`, `order.restore` and `order.purge`. Verify a pending order has no trash action. Repeat deployment to production only after staging checks.

## Permissions and retention

Admins can move one eligible order at a time and restore one or more. Super Admins can also move a selection and permanently delete one eligible record after typing DELETE. The UI shows 25 rows per page. Selection applies to the current filtered page. The API limits a transaction to 50 IDs.

Soft deletion only changes bin metadata. Active fulfillment, unsettled payments and open refunds block deletion. The bin records the actor UUID and displays the profile name when available. The reporting dataset retains its existing 200-order window. The orders screen fetches history in batches of 200 and filters locally.

Permanent deletion defaults to a hold. No automatic expiry is configured. Only a cancelled order with failed or expired payment, no refund amount and no referencing rows can qualify. A database administrator must first verify all applicable retention periods, legal holds, external invoices, financial records and non-FK dependencies. Only after clearance, set `orders.purge_after` for that specific binned order to the approved UTC release time. NULL blocks removal. Restoring or moving an order back to the bin resets clearance. Never remove linked records to make an order eligible. Most real orders have items or history and will remain protected.

Run `node --test tests/order-bin.test.mjs` for isolated PGlite checks. This test does not connect to Supabase. Use synthetic staging records only for end-to-end verification.
