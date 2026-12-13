# Production checklist

- [ ] Isolated Supabase project and migration review
- [ ] Phone OTP provider configured and rate limited
- [ ] Server-side checkout, inventory reservation, and idempotency verified
- [ ] Razorpay (or approved gateway) order, signature, webhook, and refund flows verified
- [ ] Admin, operations, delivery staff, and customer roles tested with RLS
- [ ] Service areas and PIN codes verified by the owner
- [ ] Business name, address, FSSAI, GSTIN, support contacts, and legal pages owner-approved
- [ ] Product, price, inventory, coupon, review, and notification workflows tested
- [ ] Monitoring, backups, restore, rollback, and incident contacts documented
- [ ] `npm run lint`, `npm run typecheck`, `npm run test`, and `npm run build` pass
