-- Server-only coordination for the public geocoder.
create table public.map_request_slots (
  provider text primary key,
  reserved_at timestamptz not null
);
alter table public.map_request_slots enable row level security;
revoke all on public.map_request_slots from anon, authenticated;
grant all on public.map_request_slots to service_role;

create function public.reserve_map_request() returns boolean
language plpgsql security invoker set search_path = '' as $$
declare acquired boolean;
begin
  insert into public.map_request_slots(provider, reserved_at) values ('geocoder', clock_timestamp())
  on conflict (provider) do update set reserved_at = excluded.reserved_at
    where public.map_request_slots.reserved_at <= clock_timestamp() - interval '1 second'
  returning true into acquired;
  return coalesce(acquired, false);
end;
$$;
revoke all on function public.reserve_map_request() from public, anon, authenticated;
grant execute on function public.reserve_map_request() to service_role;

create table public.delivery_locations (
  order_id uuid primary key references public.orders(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  updated_at timestamptz not null default now()
);
alter table public.delivery_locations enable row level security;
revoke all on public.delivery_locations from anon, authenticated;
grant select on public.delivery_locations to authenticated;
grant all on public.delivery_locations to service_role;
create policy "Customers can read active order location" on public.delivery_locations
  for select to authenticated using (exists (
    select 1 from public.orders o where o.id = order_id
      and o.customer_id = (select auth.uid()) and o.status = 'out_for_delivery'
  ));

create function public.publish_delivery_location(actor uuid, target uuid, lat double precision, lng double precision)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if lat is null or lng is null or not (lat between -90 and 90 and lng between -180 and 180) then return false; end if;
  perform 1 from public.orders o join public.delivery_partners p on p.id = o.delivery_partner_id
    where o.id = target and o.status = 'out_for_delivery' and p.user_id = actor and p.is_active
    and o.customer_id <> actor for update of o;
  if not found then return false; end if;
  insert into public.delivery_locations(order_id, latitude, longitude, updated_at)
    values (target, lat, lng, clock_timestamp())
    on conflict (order_id) do update set latitude = excluded.latitude, longitude = excluded.longitude,
      updated_at = excluded.updated_at
    where public.delivery_locations.updated_at <= clock_timestamp() - interval '10 seconds';
  return true;
end;
$$;
revoke all on function public.publish_delivery_location(uuid, uuid, double precision, double precision) from public, anon, authenticated;
grant execute on function public.publish_delivery_location(uuid, uuid, double precision, double precision) to service_role;

create function public.clear_delivery_location() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'out_for_delivery' or new.delivery_partner_id is distinct from old.delivery_partner_id then
    delete from public.delivery_locations where order_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function public.clear_delivery_location() from public, anon, authenticated;
create trigger clear_delivery_location after update of status, delivery_partner_id on public.orders
  for each row execute function public.clear_delivery_location();
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'delivery_locations') then
    alter publication supabase_realtime add table public.delivery_locations;
  end if;
end $$;
