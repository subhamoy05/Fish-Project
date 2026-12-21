# Post-implementation update

Separate loopback PostgreSQL 19 connections accepted 10/10, 50/50 and 100/100 synthetic checkouts at batch-relative p95 289, 1191 and 1886 ms. Client connection establishment included. One date and serialized capacity checks. These are database calls only. A capped run rejected 61 of 100 when 61 earlier orders already occupied a 100-order day. Final Next compile took 2.9 seconds. Image optimization is limited to local raster assets. No Web Vitals measurement.

[Tracker](IMPLEMENTATION_TRACKER.md) · [Release review](FINAL_PRODUCTION_READINESS_REPORT.md)

---

## Original audit baseline

# Performance and capacity

Local production compilation 1.907 s on successful retry. This is build time only. No Lighthouse, field vitals, cold start, throughput or concurrency measurement. No isolated load target supplied. Lint flagged native image usage including src/features/storefront/StorefrontApp.tsx:1702. Profile actual responsive image bytes and LCP before changing loaders.

Measure cold and warm home, shop, detail and checkout on throttled mobile. Record LCP, CLS, INP, transferred JS, long tasks and bootstrap payload. Compare admin bootstrap query counts and pagination with realistic synthetic volumes. Lazy-load map and camera where measurement warrants it.

src/lib/map-config.ts:1–7 provides configurable OpenStreetMap tiles and attribution. Confirm visible attribution, normal caching and no bulk prefetch per [tile policy](https://operations.osmfoundation.org/policies/tiles/). Verify runtime provider overrides, quota and manual address fallback. No unlimited capacity assumed.

Staging only after RF02–04. Ramp concurrent reads separately from writes. Synchronize last stock, coupon, slot, duplicate payment events and partner updates. Record p95, errors, pool saturation, lock waits and row invariants. Stop on inconsistency. No capacity estimate.
