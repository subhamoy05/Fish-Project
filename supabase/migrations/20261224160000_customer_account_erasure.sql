-- Customer erasure retains pseudonymous financial references. Apply after all existing migrations.
begin;
-- Constraint names can differ on older deployments. Remove only the foreign
-- key from profiles.id to auth.users.id, if it still exists.
do $$
declare fk record;
begin
  for fk in
    select c.conname
    from pg_constraint c
    join pg_attribute src on src.attrelid = c.conrelid and src.attname = 'id'
    join pg_attribute dst on dst.attrelid = c.confrelid and dst.attname = 'id'
    where c.contype = 'f'
      and c.conrelid = 'public.profiles'::regclass
      and c.confrelid = 'auth.users'::regclass
      and c.conkey = array[src.attnum]::smallint[]
      and c.confkey = array[dst.attnum]::smallint[]
  loop
    execute format('alter table public.profiles drop constraint %I', fk.conname);
  end loop;
end $$;
alter table public.orders drop constraint if exists orders_cancelled_by_fkey;
alter table public.orders add constraint orders_cancelled_by_fkey foreign key(cancelled_by) references auth.users(id) on delete set null;
-- A profile can now remain as a non-login financial reference after Auth deletion.
alter table public.profiles drop constraint if exists profiles_status_check;
alter table public.profiles add constraint profiles_status_check check(status in ('active','suspended','deletion_requested','deleted'));
alter table public.profiles
 add column if not exists account_status text not null default 'active' check(account_status in ('active','pending_deletion','deleting')),
 add column if not exists scheduled_deletion_at timestamptz,
 add column if not exists last_recovered_at timestamptz,
 add column if not exists deletion_feedback text,
 add column if not exists erasure_retry_at timestamptz;
-- Fail closed if an existing column has an incompatible definition or values.
do $$
begin
  if exists (
    select 1 from (values ('account_status','text'::regtype),
      ('scheduled_deletion_at','timestamptz'::regtype),
      ('last_recovered_at','timestamptz'::regtype),('deletion_feedback','text'::regtype)) expected(name,typ)
    left join pg_attribute a on a.attrelid='public.profiles'::regclass
      and a.attname=expected.name and not a.attisdropped
    where a.atttypid is distinct from expected.typ
  ) or exists (select 1 from public.profiles where account_status is null
    or account_status not in ('active','pending_deletion','deleting'))
  then raise exception 'Existing profile lifecycle columns need review before applying this migration'; end if;
end $$;
alter table public.profiles alter column account_status set default 'active',
  alter column account_status set not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.profiles'::regclass
    and conname='profiles_rojfresh_account_status_check') then
    alter table public.profiles add constraint profiles_rojfresh_account_status_check
      check (account_status in ('active','pending_deletion','deleting'));
  end if;
end $$;
create index if not exists profiles_pending_erasure on public.profiles(scheduled_deletion_at) where account_status='pending_deletion';


create table if not exists public.customer_erasure_verifications (
  challenge_hash text primary key,
  customer_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '5 minutes',
  proof_hash text unique
);
create table if not exists public.customer_erasure_jobs (
  customer_id uuid primary key references public.profiles(id),
  proof_hash text not null unique,
  objects jsonb not null default '[]',
  reason text,
  feedback text,
  notification_email text,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.customer_erasure_limits (
  customer_id uuid primary key,
  attempts integer not null,
  window_start timestamptz not null
);
alter table public.customer_erasure_jobs add column if not exists notification_email text;
alter table public.customer_erasure_verifications enable row level security;
alter table public.customer_erasure_jobs enable row level security;
alter table public.customer_erasure_limits enable row level security;
revoke all on public.customer_erasure_verifications, public.customer_erasure_jobs, public.customer_erasure_limits from public,anon,authenticated;
grant all on public.customer_erasure_verifications, public.customer_erasure_jobs, public.customer_erasure_limits to service_role;

create or replace function public.customer_erasure_limit(p_user uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
  insert into public.customer_erasure_limits(customer_id,attempts,window_start) values(p_user,1,now())
  on conflict(customer_id) do update set
    attempts=case when customer_erasure_limits.window_start < now()-interval '10 minutes' then 1 else customer_erasure_limits.attempts+1 end,
    window_start=case when customer_erasure_limits.window_start < now()-interval '10 minutes' then now() else customer_erasure_limits.window_start end
  returning attempts into n;
  return n <= 20;
end $$;

create or replace function public.customer_erasure_allowed(p_user uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.user_roles where user_id=p_user and role::text='customer')
 and not exists(select 1 from public.user_roles where user_id=p_user and role::text<>'customer')
 and not exists(select 1 from public.delivery_partners where user_id=p_user)
$$;
create or replace function public.customer_erasure_blocked(p_user uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.orders o where o.customer_id=p_user and (
   o.status::text not in ('delivered','cancelled','refunded')
   or coalesce(o.refund_status,'none') not in ('none','completed','failed','rejected')
   or o.payment_status::text in ('authorized','partially_refunded')
   or exists(select 1 from public.refunds r where r.order_id=o.id and r.status in ('requested','processing'))
   or exists(select 1 from public.refund_transactions r where r.order_id=o.id and r.refund_status in ('pending','under_review','approved','processing'))
   or exists(select 1 from public.payments p where p.order_id=o.id and p.status::text in ('authorized','partially_refunded'))
   or exists(select 1 from public.stop_attempts a join public.stop_cash c on c.attempt=a.id where a.order_id=o.id and c.state='disputed')
 ))
$$;

-- Serialize checkout and membership changes with erasure using the same profile row.
create or replace function public.lock_customer_identity() returns trigger
language plpgsql security definer set search_path='' as $$
declare uid uuid; st text;
begin
  if current_setting('role',true)='service_role' and current_setting('rojfresh.account_erasure',true)='on' then return new; end if;
  uid := (to_jsonb(new)->>tg_argv[0])::uuid;
  if uid is null then return new; end if;
  select status into st from public.profiles where id=uid and account_status='active' for update;
  if not found or st not in ('active','deletion_requested') then
    raise exception 'Account unavailable';
  end if;
  return new;
end $$;
revoke all on function public.lock_customer_identity() from public,anon,authenticated;
drop trigger if exists lock_order_customer on public.orders;
drop trigger if exists lock_customer_role on public.user_roles;
drop trigger if exists lock_delivery_identity on public.delivery_partners;
drop trigger if exists lock_customer_address on public.customer_addresses;
drop trigger if exists lock_customer_cart on public.cart_items;
drop trigger if exists lock_customer_wishlist on public.wishlist_items;
drop trigger if exists lock_customer_review on public.reviews;
create trigger lock_order_customer before insert on public.orders for each row execute function public.lock_customer_identity('customer_id');
create trigger lock_customer_role before insert on public.user_roles for each row execute function public.lock_customer_identity('user_id');
create trigger lock_delivery_identity before insert or update of user_id on public.delivery_partners for each row execute function public.lock_customer_identity('user_id');
create trigger lock_customer_address before insert or update on public.customer_addresses for each row execute function public.lock_customer_identity('customer_id');
create trigger lock_customer_cart before insert or update on public.cart_items for each row execute function public.lock_customer_identity('customer_id');
create trigger lock_customer_wishlist before insert or update on public.wishlist_items for each row execute function public.lock_customer_identity('customer_id');
create trigger lock_customer_review before insert or update on public.reviews for each row execute function public.lock_customer_identity('customer_id');

-- Serialize financial changes with the same customer lock during erasure.
create or replace function public.lock_erasure_order() returns trigger
language plpgsql security definer set search_path='' as $$
declare oid uuid; uid uuid; st text;
begin
 if current_setting('role',true)='service_role' and current_setting('rojfresh.account_erasure',true)='on' then return new; end if;
 if tg_table_name='orders' then uid := new.customer_id;
 elsif tg_table_name='stop_cash' then
   select a.order_id into oid from public.stop_attempts a where a.id=(to_jsonb(new)->>'attempt')::uuid;
 else oid := (to_jsonb(new)->>'order_id')::uuid;
 end if;
 if uid is null then select customer_id into uid from public.orders where id=oid; end if;
 if uid is null then return new; end if;
 select status into st from public.profiles where id=uid for update;
 if st='suspended' and exists(select 1 from public.customer_erasure_jobs where customer_id=uid and completed_at is null) then
   raise exception 'Account deletion in progress';
 end if;
 return new;
end $$;
revoke all on function public.lock_erasure_order() from public,anon,authenticated;
drop trigger if exists lock_erasure_order_update on public.orders;
drop trigger if exists lock_erasure_refund on public.refunds;
drop trigger if exists lock_erasure_refund_tx on public.refund_transactions;
drop trigger if exists lock_erasure_payment on public.payments;
drop trigger if exists lock_erasure_cash on public.stop_cash;
create trigger lock_erasure_order_update before update on public.orders for each row execute function public.lock_erasure_order();
create trigger lock_erasure_refund before insert or update on public.refunds for each row execute function public.lock_erasure_order();
create trigger lock_erasure_refund_tx before insert or update on public.refund_transactions for each row execute function public.lock_erasure_order();
create trigger lock_erasure_payment before insert or update on public.payments for each row execute function public.lock_erasure_order();
create trigger lock_erasure_cash before insert or update on public.stop_cash for each row execute function public.lock_erasure_order();

-- Reject stale JWTs for customer data after the identity is locked.
create or replace function public.identity_is_active() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p join auth.users u on u.id=p.id where p.id=(select auth.uid()) and p.status in ('active','deletion_requested') and p.account_status='active')
$$;
revoke all on function public.identity_is_active() from public;
grant execute on function public.identity_is_active() to authenticated;
do $$ declare t text; begin
 foreach t in array array['profiles','customer_addresses','orders','order_items','order_status_history','cart_items','wishlist_items','notifications','support_tickets','wallet_ledger','order_cancellations','refund_transactions'] loop
  execute format('drop policy if exists erasure_active_identity on public.%I',t);
  execute format('create policy erasure_active_identity on public.%I as restrictive for all to authenticated using (public.identity_is_active()) with check (public.identity_is_active())',t);
 end loop;
end $$;
drop policy if exists erasure_avatar_write on storage.objects;
create policy erasure_avatar_write on storage.objects as restrictive for all to authenticated
 using (bucket_id <> 'customer-avatars' or public.identity_is_active())
 with check (bucket_id <> 'customer-avatars' or public.identity_is_active());

-- Allow only the erasure transaction to redact immutable delivery destinations.
create or replace function public.keep_delivery_destination() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if current_setting('role',true)='service_role' and current_setting('rojfresh.account_erasure',true)='on' then return new; end if;
 if old.delivery_address_snapshot is not null and
    (old.delivery_address_snapshot,old.delivery_latitude,old.delivery_longitude,old.delivery_pincode,old.service_area_id)
    is distinct from (new.delivery_address_snapshot,new.delivery_latitude,new.delivery_longitude,new.delivery_pincode,new.service_area_id) then
   raise exception 'Confirmed delivery destinations are immutable';
 end if;
 return new;
end $$;

create or replace function public.prepare_customer_erasure(p_user uuid,p_proof text,p_reason text,p_feedback text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.customer_erasure_jobs; objs jsonb; st text;
begin
 select status into st from public.profiles where id=p_user for update;
 if not found then raise exception 'Unavailable'; end if;
 select * into j from public.customer_erasure_jobs where customer_id=p_user;
 if found then
  return to_jsonb(j);
 end if;
 if not public.customer_erasure_allowed(p_user) then raise exception 'Protected identity'; end if;
 if not exists(select 1 from public.profiles where id=p_user and account_status='pending_deletion'
   and scheduled_deletion_at<=now()) then raise exception 'Not due'; end if;
 if public.customer_erasure_blocked(p_user) then raise exception 'Active orders'; end if;
 if exists(select 1 from storage.objects o where coalesce(to_jsonb(o)->>'owner_id',to_jsonb(o)->>'owner')=p_user::text
    and o.bucket_id not in ('customer-avatars','review-images')) then raise exception 'Storage requires review'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('bucket',bucket,'path',path)),'[]'::jsonb) into objs from (
   select 'customer-avatars'::text bucket,o.name path from storage.objects o
   where o.bucket_id='customer-avatars' and (o.name like p_user::text||'/%' or coalesce(to_jsonb(o)->>'owner_id',to_jsonb(o)->>'owner')=p_user::text)
   union
   select 'review-images',unnest(photos) from public.reviews where customer_id=p_user
   union
   select 'review-images',o.name from storage.objects o where o.bucket_id='review-images'
     and coalesce(to_jsonb(o)->>'owner_id',to_jsonb(o)->>'owner')=p_user::text
 ) s;
 update public.profiles set status='suspended',account_status='deleting',updated_at=now() where id=p_user;
 insert into public.customer_erasure_jobs(customer_id,proof_hash,objects,reason,feedback,notification_email)
 values(p_user,p_proof,objs,left(p_reason,100),left(p_feedback,1000),(select email from auth.users where id=p_user)) returning * into j;
 perform set_config('rojfresh.account_erasure','on',true);
 delete from public.customer_erasure_verifications where customer_id=p_user;
 delete from public.cart_items where customer_id=p_user;
 delete from public.wishlist_items where customer_id=p_user;
 delete from public.notifications where customer_id=p_user;
 delete from public.review_reports where reporter=p_user;
 delete from public.reviews where customer_id=p_user;
 update public.orders set cancelled_by=null where cancelled_by=p_user;
 update public.order_cancellations set customer_note=null where customer_id=p_user;
 update public.support_tickets set subject='Account removed',description='',resolution_note=null where customer_id=p_user;
 update public.orders set delivery_address_snapshot=jsonb_build_object('paymentMethod',delivery_address_snapshot->>'paymentMethod'),
   delivery_latitude=null,delivery_longitude=null,delivery_pincode=null,cancellation_note=null where customer_id=p_user;
 -- Orders retain their address FK. Replace only the referenced rows, remove other saved addresses.
 delete from public.customer_addresses a where a.customer_id=p_user and not exists(select 1 from public.orders o where o.address_id=a.id);
 update public.customer_addresses set label='Removed',address_line='Removed',locality='Removed',pin='000000',
  latitude=null,longitude=null,gps_accuracy=null,confirmed_locality_key=null,location_confirmed_at=null,
  house_no='',building='',street='',landmark='',instructions='',floor=null,receiver_name=null,receiver_phone=null,city=null,state=null,is_default=false
 where customer_id=p_user;
 update public.profiles set full_name=null,email=null,mobile_e164=null,mobile_verified_at=null,avatar_url=null,
  preferred_language='en',marketing_opt_in=false,sms_opt_in=false,whatsapp_opt_in=false,email_opt_in=false,
  terms_accepted_at=null,privacy_accepted_at=null,profile_completed_at=null,deletion_reason=null,deletion_feedback=null,
  updated_at=now() where id=p_user;
 delete from public.user_roles where user_id=p_user;
 return to_jsonb(j);
end $$;

create or replace function public.complete_customer_erasure(p_user uuid,p_proof text) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 insert into public.customer_erasure_mail(customer_id,request_at,kind,email)
 select j.customer_id,p.deletion_requested_at,'deleted',j.notification_email from public.customer_erasure_jobs j
 join public.profiles p on p.id=j.customer_id where j.customer_id=p_user and j.proof_hash=p_proof
 and j.notification_email is not null and p.deletion_requested_at is not null on conflict do nothing;
 update public.customer_erasure_jobs set notification_email=null,completed_at=coalesce(completed_at,now()),objects='[]',reason=null,feedback=null
 where customer_id=p_user and proof_hash=p_proof;
 if not found then return false; end if;
 update public.profiles set status='deleted',deletion_requested_at=null,scheduled_deletion_at=null,deletion_reason=null,updated_at=now() where id=p_user;
 return true;
end $$;

revoke all on function public.customer_erasure_limit(uuid),public.customer_erasure_allowed(uuid),
 public.customer_erasure_blocked(uuid),public.prepare_customer_erasure(uuid,text,text,text),
 public.complete_customer_erasure(uuid,text) from public,anon,authenticated;
grant execute on function public.customer_erasure_limit(uuid),public.customer_erasure_allowed(uuid),
 public.customer_erasure_blocked(uuid),public.prepare_customer_erasure(uuid,text,text,text),
 public.complete_customer_erasure(uuid,text) to service_role;
commit;
