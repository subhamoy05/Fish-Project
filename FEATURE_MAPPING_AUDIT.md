# Feature mapping audit

| Feature | Customer source | Supabase source | Admin/Super Admin | Status |
| --- | --- | --- | --- | --- |
| Product catalog | `/shop`, product detail | `products`, `categories`, `product_variants`, `daily_prices` | Dashboard product read; CRUD pending | Live catalog query added |
| Product availability | Shop cards and checkout rules | `products.active`, variants, daily inventory | Inventory section | Read policy present; stock mutation pending |
| Categories | Shop category filters | `categories` | Dashboard navigation | Database mapping available; editor pending |
| Cart | Cart route and local state | `carts`, `cart_items` not yet implemented | Not applicable | BLOCKED: browser state |
| Checkout/orders | Checkout and order history | `orders`, `order_items`, addresses | Orders dashboard | BLOCKED: storefront still uses demo submit path |
| Delivery areas | Location modal and scheduling | `service_areas`, capacity reservations | Delivery section | Read foundation present; CRUD pending |
| Payments/refunds | Checkout payment choice | `payments`, `refunds`, webhook events | Finance section | BLOCKED: gateway/webhook configuration |
| Customers | Account/order presentation | `profiles`, addresses | Customers dashboard | Live customer count; scoped management pending |
| Reviews/support | Home content and support flows | `reviews`, `support_tickets` | Moderation section | Tables present; UI pending |
| Business settings | Delivery timing and storefront copy | `business_settings` | Settings section | Table present; content migration pending |

The storefront now uses active Supabase products and current daily prices when the Supabase environment is configured. If the query fails, it shows an error/empty state rather than silently mixing stale database and hardcoded products.
