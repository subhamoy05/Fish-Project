# Post-implementation update

Edge passed the ten requested homepage widths and five policy drafts at 360 and 1280. Footer and signup links now open the relevant documents. Existing account section routes retained. Signed-in navigation is blocked. The stale shop selector was corrected and Catla returned identical results in both languages. No new categories surfaced.

[Tracker](IMPLEMENTATION_TRACKER.md) · [Release review](FINAL_PRODUCTION_READINESS_REPORT.md)

---

## Original audit baseline

# Customer experience

Headless Edge at height 800, desktop emulation, location prompt dismissed. Widths 320, 360, 375, 390, 414, 768, 1024, 1280, 1440 and 1920 each rendered a header and six homepage product cards. Document scroll width was viewport minus 15 px throughout. This checks horizontal overflow only. No physical Chrome or Safari, visual signoff or full keyboard walkthrough.

Keep white and blue. Preserve dedicated account section URLs in src/components/account/routes.ts:1–18 for overview, orders, wishlist, addresses, coupons, profile, notifications, reviews, support and privacy. Verify deep links and browser back after login. Keep review detail on product and order views with brief approved summaries on home. Keep unavailable categories hidden. Use category and unit metadata for future groceries, isolate fish cut and gross weight rules.

## Acceptance checklist
- Home and shop — compare both scripts for Bengali and English search against known stocked products. Check clear, empty and offline states, image cropping, price/kg, portion price, deal labels and accessible add buttons.
- Cart and checkout — test quantity changes, disabled stock, address rejection, map fallback, delivery fee and cutoff before submission. Keep sticky totals clear of keyboard and safe areas. Announce pending, retry and receipt states.
- Account and tracking — check notification preferences, support, review eligibility, cancellation confirmation, refund timeline and delivery code refresh. Confirm loading boundaries recover from failed requests.
- Staff — check narrow order tables, confirmation dialogs, proof camera permissions, interrupted uploads and visible assignment status.
- Apply [WCAG 2.2](https://www.w3.org/TR/WCAG22/) AA checks for labels, focus return, unobscured controls, target sizing, contrast, zoom, live feedback and reduced motion. No conformance claim. RF05 covers consent.
