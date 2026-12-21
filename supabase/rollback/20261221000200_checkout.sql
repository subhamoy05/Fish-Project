-- Pause checkout and cancellation before rollback. Preserve all order data.
drop function public.checkout_cod;
drop function public.checkout_revision;
drop trigger checkout_change on public.products;
drop trigger checkout_change on public.categories;
drop trigger checkout_change on public.preparation_options;
drop trigger checkout_change on public.product_preparation_options;
drop trigger checkout_change on public.daily_prices;
drop trigger checkout_change on public.daily_inventory;
drop trigger checkout_change on public.service_areas;
drop trigger checkout_change on public.business_settings;
drop trigger checkout_change on public.product_variants;
drop function public.bump_checkout_version();
drop table public.checkout_version;
drop function public.cancel_checkout;
