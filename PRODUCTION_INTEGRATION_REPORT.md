# Production integration report

## Root cause fixed

The dashboard and customer website used different product sources. The dashboard queried Supabase, while the storefront rendered the static `catalog` array from `src/store.ts`. Products created or activated in Supabase therefore could not appear on the website. `src/catalog-live.ts` now queries active products, categories, variants and current daily prices from the configured Supabase project and maps them to the existing storefront card shape.

## Verification

| Check | Status | Result |
| --- | --- | --- |
| Live product query compiles | PASS | Production typecheck passes |
| Active-only public filter | PASS | Query requires `products.active = true`; database RLS remains enabled |
| Current price selection | PASS | Latest effective `daily_prices` row is selected per product |
| Admin dashboard live reads | PASS | Orders, profiles and products queried from Supabase |
| Realtime admin refresh | PASS | Orders and products trigger dashboard reload |
| Customer unit suite | PASS | 11/11 tests passed |
| Product CRUD from admin | BLOCKED | Read table exists; mutation API is not yet implemented |
| Customer checkout persistence | BLOCKED | Existing checkout still uses demo/localStorage path |
| Image storage integration | BLOCKED | Database `image_path` is read, but Storage URL/upload workflow is not configured |

## Required deployment checks

Use the same Supabase project URL and publishable key for the storefront and admin. Apply migrations in order, seed only owner-approved catalog records, enable Realtime for operational tables, and verify product Storage policies before launch.
