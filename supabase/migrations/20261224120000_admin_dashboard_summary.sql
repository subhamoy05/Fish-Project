-- Read-only operational aggregates. Only the authenticated server endpoint calls this.
create or replace function public.admin_dashboard_summary(p_start timestamptz, p_end timestamptz)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with period as (
    select id, reference, status, payment_status, total_paise, created_at, delivery_date, deleted_at
    from public.orders
    where created_at >= p_start and created_at < p_end
  ), daily as (
    select (created_at at time zone 'Asia/Kolkata')::date as day,
      coalesce(sum(total_paise) filter (where status <> 'cancelled' and payment_status in ('paid','authorized')), 0) as revenue
    from period group by 1
  ), stock as (
    select p.id, p.name, coalesce(sum(v.available_quantity_grams) filter (where v.active), 0) as grams
    from public.products p left join public.product_variants v on v.product_id = p.id
    where p.active and not p.archived
    group by p.id, p.name
  )
  select jsonb_build_object(
    'orders', (select count(*) from period),
    'paidPaise', (select coalesce(sum(total_paise),0) from period where status <> 'cancelled' and payment_status = 'paid'),
    'authorizedPaise', (select coalesce(sum(total_paise),0) from period where status <> 'cancelled' and payment_status = 'authorized'),
    'pending', (select count(*) from period where status::text in ('pending_payment','confirmed','procurement_pending','procured','preparing','packed')),
    'tomorrow', (select count(*) from public.orders where deleted_at is null and status <> 'cancelled'
      and delivery_date = (now() at time zone 'Asia/Kolkata')::date + 1),
    'products', (select count(*) from stock),
    'customers', (select count(distinct user_id) from public.user_roles where role::text = 'customer'),
    'serviceAreas', (select count(*) from public.service_areas where active),
    'lowStock', (select count(*) from stock where grams < 2000),
    'stockAlerts', (select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from
      (select id, name, grams from stock where grams < 2000 order by grams, id limit 8) s),
    'pendingRefunds', (select count(*) from public.refund_transactions where refund_status in ('pending','under_review','approved','processing')),
    'status', (select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from
      (select status, count(*) as count from period group by status order by count(*) desc) s),
    'daily', (select coalesce(jsonb_agg(to_jsonb(d) order by day), '[]'::jsonb) from daily d),
    'recent', (select coalesce(jsonb_agg(to_jsonb(r) order by created_at desc), '[]'::jsonb) from
      (select * from period where deleted_at is null order by created_at desc, id limit 8) r)
  );
$$;
revoke all on function public.admin_dashboard_summary(timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.admin_dashboard_summary(timestamptz,timestamptz) to service_role;

create or replace function public.admin_audit_search(p_search text, p_offset integer, p_ascending boolean)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with matches as (
    select a.id, a.actor_id, a.action, a.entity, a.entity_id, a.metadata, a.created_at,
      p.full_name as actor_name, p.mobile_e164 as actor_mobile
    from public.audit_logs a left join public.profiles p on p.id = a.actor_id
    where strpos(lower(concat_ws(' ', a.action, a.entity, p.full_name, a.metadata::text)), lower(p_search)) > 0
  ), page as (
    select * from matches
    order by case when p_ascending then created_at end asc,
      case when not p_ascending then created_at end desc, id
    limit 50 offset greatest(p_offset, 0)
  )
  select jsonb_build_object('total', (select count(*) from matches), 'logs',
    (select coalesce(jsonb_agg(
      (to_jsonb(page) - 'actor_name' - 'actor_mobile') ||
        jsonb_build_object('profiles', case when actor_id is null then null else
          jsonb_build_object('full_name', actor_name, 'mobile_e164', actor_mobile) end)
      order by case when p_ascending then created_at end asc,
        case when not p_ascending then created_at end desc, id
    ), '[]'::jsonb) from page));
$$;
revoke all on function public.admin_audit_search(text,integer,boolean) from public, anon, authenticated;
grant execute on function public.admin_audit_search(text,integer,boolean) to service_role;
