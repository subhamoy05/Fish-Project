# API documentation status

There is currently no backend API; all persistence is localStorage and all order operations are demo client functions. Production endpoints still required: auth/OTP, catalog, addresses, cart, checkout reservation, payments/webhooks/refunds, orders/tracking, support, admin operations, rider operations and notifications.

Every mutation must validate the authenticated role, use server time, return structured errors, accept an idempotency key where applicable, and never trust client totals or status transitions.

