# Post-implementation update

Migration 17 adds checkout_version, change triggers, checkout_revision, checkout_cod and cancel_checkout. The API computes the trusted catalog and serviceability quote. The transaction checks the revision under lock, aggregates line values, checks stock and capacity and validates discounts and fees. Required writes roll back together. Notifications, audit logging and cart cleanup remain after commit. Cancellation uses released_at and restores variant grams once before preparation. Paid refunds queue for reconciliation. The old cancellation RPC is no longer called by these routes. The partial-schema test applied and reversed the new migration. Verify migration order, service_role grants and trigger behavior with actual administration clients before release.

[Tracker](IMPLEMENTATION_TRACKER.md) · [Release review](FINAL_PRODUCTION_READINESS_REPORT.md)

---

## Original audit baseline

# Postgres review

16 local migrations from initial schema through item reviews. Deployed history, generated type parity, storage grants, backups and data quality unverified. Local PGlite tests provide partial integration evidence. No remote SQL executed.

|Contract|Evidence and remaining check|
|---|---|
|Identity|202612110001_initial_schema.sql:11 unique mobile_e164. Compare normalized profile ownership with auth identities, including legacy nulls.|
|Order replay|Same file:54 unique customer_id and idempotency_key. Good for stable keys. Check simultaneous conflict handling and RF04.|
|Price and units|src/app/api/orders/route.ts:245–315 validates integer quantities 1–99 and positive grams, calculates paise per portion and minimum. Compare combined duplicate variants, disabled items, line rounding and coupon expiry with invoice.|
|Capacity|Same route:111–112 and 497. Count and reservation separate. Verify deployed constraints for last area and daily slot, cutoff timezone and cancellation release.|
|Refunds|202612190002_cancellation_refund_complete.sql:72–74 defines conditional unique refund key. Verify payment settlement, cancellation history and one stock restoration per approved cancellation.|
|Handover and reviews|See security report and tests. Compare stop_attempts and delivery_proofs joins, private review storage, approved image expiry and moderation against deployed migrations.|
|Order bin|Verify retention, audited restore and permanent deletion restrictions with disposable fixtures only.|

## Safe migration sequence
Snapshot and restore-test staging first. Diff applied versions, constraints, functions, indexes, grants and policies. Reconcile orphan headers, missing payments, negative availability and coupon totals read-only. Preserve exceptions for owner review. Add an isolated transaction function with explicit caller checks, row locks, capacity checks and idempotent receipt. Keep notification outbox separate from external delivery. Validate plans for customer history, assignment, area/date and review lookups before adding indexes. Roll out behind a switch and retain old data. Roll back traffic before reverting compatible changes. No deployed inconsistency confirmed.
