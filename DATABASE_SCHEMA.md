# Database schema plan

No database or migration files exist in this repository. The production schema must be introduced as additive Supabase migrations with RLS, foreign keys, indexes and audit triggers.

Required groups: profiles/roles/addresses/service_areas; products/categories/variants/preparations/prices/inventory; carts/orders/order_items/status_history; payments/webhook_events/refunds/invoices; suppliers/procurement/preparation/quality/packaging; delivery_assignments/rider_locations/proofs; attendance/salaries/incentives/COD; promotions/benefits/referrals/credit_ledger; reviews/support/notifications; business_settings/audit_logs.

Checkout must use integer paise, immutable price snapshots, idempotency keys, transactional inventory reservations and a capacity reservation constraint for 30 deliveries per date.

