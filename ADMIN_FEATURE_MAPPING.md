# Admin feature mapping

Admin access is granted only after Supabase email/password authentication and a matching row in `public.user_roles`. Database access remains protected by RLS.

| Customer feature | Admin control | Database source | Status |
| --- | --- | --- | --- |
| Catalog browsing | Product, category, image and availability management | `products`, `product_variants`, `categories`, `daily_prices` | Read dashboard connected; CRUD pending |
| Price display | Daily selling price and discount management | `daily_prices`, `coupons` | Read foundation present; mutation API pending |
| Cart and checkout | Order queue, status, address and payment review | `orders`, `order_items`, `payments`, `customer_addresses` | Live order read table; status mutation pending |
| Delivery selection | Service areas, capacity, slots and closures | `service_areas`, `capacity_reservations`, `business_settings` | RLS/read foundation present; management UI pending |
| Inventory | Daily stock and movement management | `daily_inventory`, `product_variants` | Read policy present; atomic stock mutation pending |
| Customer history | Customer profile, addresses and orders | `profiles`, `customer_addresses`, `orders` | Profile count and order reads present; scoped customer module pending |
| Refunds | Refund request and reconciliation | `payments`, `refunds` | Tables/policies present; gateway workflow pending |
| Reviews/support | Moderation and support operations | `reviews`, `support_tickets` | Tables/policies present; UI pending |

Admin mutations must be implemented through server route handlers or database RPCs. The browser must never be authoritative for prices, inventory, totals, payment state or status transitions.

