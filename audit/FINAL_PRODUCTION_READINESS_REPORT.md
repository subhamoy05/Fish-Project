# RojFresh post-implementation release review

**NOT READY** · Local changes only. No production migration, real payment, live order mutation or outgoing notification test. Existing uncommitted work retained. This review covers changed paths and local regression tests. It does not certify the deployed system.

## Findings and disposition

Baseline 2 P0, 1 P1, 4 P2 and 1 P3. See [implementation tracker](IMPLEMENTATION_TRACKER.md) for individual status. Seven original issues received engineering changes including the incremental RF08 extraction. RF05 has working draft pages and awaits approval. The original counts are historical. Local fixes are not deployment signoff.

- RF01 and RF07 — unsupported online checkout is rejected and privileged order edits cannot grant payment status. No trusted online provider flow was identified. No webhook or online transaction is accepted. COD is available when enabled and recorded pending. Keep online disabled. Reconcile historical manual references independently before fulfillment. A future gateway needs signed event validation, amount, currency and order matching, transaction uniqueness and reconciliation tests.
- RF02–04 — order writes use a service-only invoker RPC with a locked configuration version and guarded stock, coupon and capacity updates. Quote calculation stays in the authenticated server route. Persistent browser attempt keys use customer, delivery day and sorted cart lines. Web Locks coordinate supporting browsers. Verify blocked storage, unsupported locks, stale tabs, changed addresses and intentional repeat purchases in staging. Existing orders remain untouched.
- RF05–08 — public draft documents, restored browser runner, generic checkout errors and smaller storefront modules. Confirm the legal entity, contact and grievance details, applicable FSSAI and tax information, privacy retention, cutoff, return conditions, charges, refund method and timelines before publishing or relying on consent.
- Additional findings RF09–13 — cancellation used missing columns, incompatible stock units and could initiate refunds before commit. The new route records pending refund work transactionally. A human or trusted integration must reconcile it. Profile lookup failures could be mistaken for missing data. Recovery query handling, a stale search selector, retake cooldown, proof retry and image warnings were addressed. No evidence establishes the cause of the reported production OAuth and invitation failures.

## Verification

|Check|Local outcome|
|---|---|
|npm test|52 passed including all original 48|
|npm run lint and npm run typecheck|Passed, zero lint warnings. Run typecheck separately from build to avoid transient missing generated types.|
|npm run build|Passed. Parent lockfile ignored. Confirm production metadataBase before release.|
|npm audit|Zero known advisories at installation. Nine earlier update candidates deferred pending compatibility testing. Only Playwright added.|
|npm run test:e2e|3 passed, 4 skipped in 17 s. Edge on loopback. Public search, product navigation, ten homepage widths, policy views and guest API denial passed.|
|PGlite|Partial schema, injected payment insert failure, replay, payment state rejection, coupon and capacity limits, single restoration, stale revision and rollback passed.|
|PostgreSQL contention|Two independent requests for 4 kg each on 5 kg yielded one success, one rejection and 1 kg remaining.|

Database-only batches used an isolated PostgreSQL 19 fixture with separate connections. At sufficient capacity 10, 50 and 100 customers produced 10, 50 and 100 successes. Batch-relative p95 was 289, 1191 and 1886 ms. No unexpected errors, duplicate references or slot discrepancies observed. Coupon counts matched each batch and stock reached zero. With 39 remaining daily slots, only 39 of 100 succeeded and 61 kg remained. These runs preceded the final available-from guard and cancellation refinements. The final migration passed PGlite. The temporary native harness was not retained. HTTP latency, production capacity and sustained load remain unmeasured.

|Role|Evidence and outstanding verification|
|---|---|
|Customer|Public browsing passed. OAuth, real phone ownership, session expiry, saved address, authenticated checkout, tracking, cancellation and review chain blocked.|
|Admin|Guest denial and local access tests passed. Actual preparation, dispatch and cancellation dashboard blocked.|
|Super Admin|Local role and invitation tests passed. Live permission changes, RLS and audit history blocked.|
|Delivery partner|Local handover, recovery of codes, replacement proof and camera tests passed. Real onboarding, storage, cash and completion blocked.|

## Isolated retest

Build first and run npm run test:e2e. Uses installed Windows Edge or Playwright Chromium. For the four skipped journeys use only a disposable loopback Supabase project. Configure the same local project for build and runtime, disable external mail and payment integrations, and supply test fixtures through a secure local environment. Set ROJFRESH_LOCAL_E2E=1 with NEXT_PUBLIC_SUPABASE_URL on 127.0.0.1. The isolated suite needs E2E_INVITE_HASH, E2E_CUSTOMER, E2E_ADMIN, E2E_SUPER, E2E_RIDER, E2E_PARTNER_ID, E2E_CUSTOMER_STATE, E2E_CART and E2E_PROOF_JPEG. Use a fresh invitation, disposable bearer sessions, a test-only browser state file, a serviceable cart payload and a non-personal test JPEG. Keep credentials out of reports and Git. Confirm Google callback allowlists, Site URL, invitation templates, expiry, recovery and cross-account boundaries separately.

## Deployment and rollback

1. Compare applied migrations, table columns, old function overloads, RLS, private buckets and service grants against the target. Reconcile historical partial orders and manual payments without deleting history. Back up and demonstrate restore.
2. Rehearse [migration](../supabase/migrations/20261221000200_checkout.sql) after the preceding migrations on isolated staging. Check quote changes, date cutoff, catalog edits, cash recording and refund reconciliation. Run the authenticated suite and test every role. Obtain owner and database approval before any production application.
3. Pause checkout and cancellation during cutover. Apply the reviewed migration transactionally before deploying matching application code. Verify function access and a disposable receipt on staging. Monitor checkout failures, lock waits, incomplete receipts and queued refunds.
4. On failure keep ordering paused, retain transaction records and roll back application traffic to a compatible release. Use the [rollback SQL](../supabase/rollback/20261221000200_checkout.sql) only after checking dependencies and approval. It removes the new functions, triggers and revision table. It does not reverse customer transactions. Do not reopen the unsafe legacy payment or split-write path.

No overall score assigned. Release requires isolated role verification, database approval, legal review and operational ownership of pending refunds.