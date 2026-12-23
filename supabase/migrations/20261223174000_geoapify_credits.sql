-- Shared credit accounting in quarter-credit units. Access is server-only.
alter table public.map_request_slots add column if not exists credit_units bigint not null default 0;

create or replace function public.reserve_geoapify_credits(
  units integer, priority boolean, daily_credits integer, reserved_credits integer, credits_per_second integer
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  current_time_utc timestamptz := clock_timestamp();
  day_key text := 'geoapify:day:' || to_char(current_time_utc at time zone 'UTC', 'YYYY-MM-DD');
  daily_used bigint := 0;
  second_used bigint := 0;
begin
  if units is null or units not in (1, 4) or daily_credits not between 1 and 100000
    or reserved_credits not between 0 and daily_credits or credits_per_second not between 1 and 100
    or daily_credits is null or reserved_credits is null or credits_per_second is null then return false; end if;
  perform pg_advisory_xact_lock(71821, 914);
  current_time_utc := clock_timestamp();
  day_key := 'geoapify:day:' || to_char(current_time_utc at time zone 'UTC', 'YYYY-MM-DD');
  select credit_units into daily_used from public.map_request_slots where provider = day_key;
  select case when date_trunc('second', reserved_at) = date_trunc('second', current_time_utc)
    then credit_units else 0 end into second_used from public.map_request_slots where provider = 'geoapify:second';
  if coalesce(daily_used, 0) + units > (daily_credits - case when priority then 0 else reserved_credits end) * 4
    or coalesce(second_used, 0) + units > credits_per_second * 4 then return false; end if;
  insert into public.map_request_slots(provider, reserved_at, credit_units) values (day_key, current_time_utc, units)
    on conflict (provider) do update set credit_units = public.map_request_slots.credit_units + excluded.credit_units,
      reserved_at = excluded.reserved_at;
  insert into public.map_request_slots(provider, reserved_at, credit_units) values ('geoapify:second', current_time_utc, units)
    on conflict (provider) do update set credit_units = case
      when date_trunc('second', public.map_request_slots.reserved_at) = date_trunc('second', excluded.reserved_at)
      then public.map_request_slots.credit_units + excluded.credit_units else excluded.credit_units end,
      reserved_at = excluded.reserved_at;
  return true;
end;
$$;
revoke execute on function public.reserve_geoapify_credits(integer, boolean, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.reserve_geoapify_credits(integer, boolean, integer, integer, integer) to service_role;

-- Routing charges depend on the returned distance. Record the surcharge once
-- per upstream response so subsequent reservations see the actual cost.
create or replace function public.record_geoapify_route_surcharge(extra_credits integer)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  day_key text := 'geoapify:day:' || to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD');
begin
  if extra_credits is null or extra_credits not between 1 and 100 then
    raise exception 'Invalid route surcharge';
  end if;
  perform pg_advisory_xact_lock(71821, 914);
  insert into public.map_request_slots(provider, reserved_at, credit_units)
    values (day_key, clock_timestamp(), extra_credits * 4)
    on conflict (provider) do update set credit_units = public.map_request_slots.credit_units + excluded.credit_units,
      reserved_at = excluded.reserved_at;
end;
$$;
revoke execute on function public.record_geoapify_route_surcharge(integer) from public, anon, authenticated;
grant execute on function public.record_geoapify_route_surcharge(integer) to service_role;
