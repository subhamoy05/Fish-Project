# Database setup

Use a separate Supabase project for development and production. Apply migrations in filename order with the Supabase CLI after linking the isolated project. Never run these migrations against the original demo database.

Configure phone authentication with a real SMS provider, enable storage policies for product and delivery-proof assets, and create the first `super_admin` role through a controlled server-side operation. Do not seed customer, order, payment, review, or revenue data.

The checkout service must calculate totals from active database prices, validate service areas and delivery capacity, reserve inventory transactionally, and require an idempotency key. Client totals are display hints only.
