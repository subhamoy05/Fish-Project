# Supabase setup

Apply migrations with the Supabase CLI in a disposable development project first, then staging and production. The migration intentionally contains no business secrets and does not seed commercial prices.

Before enabling ordering, add server-side RPCs for verified-mobile checkout, capacity reservation, inventory reservation, benefit reservation and validated order-status transitions. These operations must not be implemented as trusted browser writes.
