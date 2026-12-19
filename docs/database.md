# Database

Use isolated development, staging, and production Supabase projects. Link the intended project with the Supabase CLI and review migration history before applying the SQL files in `supabase/migrations` in order. Test in development first. Never reset a live database.

Configure Auth providers and redirect URLs, Storage policies for product and delivery assets, and Realtime as required. Provision the initial super admin through a controlled server-side operation. Review `supabase/seed-catalog.mjs` before running it against any environment. Do not seed fake customers, orders, payments, or reviews.

## Schema overview

- Identity and access include profiles, roles, addresses and service areas.
- Catalogue and inventory include categories, products, variants, preparations, prices, inventory, suppliers and combos.
- Commerce includes carts, orders, items, status history, payments, refunds and coupons.
- Operations include delivery assignments, locations, proofs, notifications, support and audit logs.
- Business settings hold configurable schedules, storefront content and feature controls.

The SQL migrations define the actual tables, constraints, functions and row policies. Checkout must validate prices in integer paise, inventory, delivery eligibility and capacity on the server and use idempotency for order creation.
