begin;

-- Financial, support, coupon and published-review records survive operational
-- deletion. Their original order reference remains available for reconciliation.
alter table public.payments add column if not exists order_reference text;
alter table public.refunds add column if not exists order_reference text;
alter table public.wallet_ledger add column if not exists order_reference text;
alter table public.coupon_redemptions add column if not exists order_reference text;
alter table public.stop_attempts add column if not exists order_reference text;
alter table public.delivery_proofs add column if not exists order_reference text;
alter table public.support_tickets add column if not exists order_reference text;
alter table public.reviews add column if not exists order_reference text;
alter table public.payments alter column order_id drop not null;
alter table public.refunds alter column order_id drop not null;
alter table public.refund_transactions alter column order_id drop not null;
alter table public.coupon_redemptions alter column order_id drop not null;
alter table public.stop_attempts alter column order_id drop not null;
alter table public.delivery_proofs alter column order_id drop not null;
alter table public.reviews alter column order_id drop not null;
-- Published product reviews remain valid after their order item is removed.
alter table public.reviews drop constraint if exists reviews_published_consistency_check;
alter table public.reviews add constraint reviews_published_consistency_check
 check (published=(status='published') and
   (not published or (verified and (order_item_id is not null or order_reference is not null))));

-- PostgreSQL does not automatically index referencing FK columns.
do $$
declare t text;
begin
 foreach t in array array['order_items','order_status_history','capacity_reservations','payments',
   'refunds','refund_transactions','delivery_assignments','delivery_proofs','stop_attempts',
   'delivery_locations','order_cancellations','wallet_ledger','support_tickets','coupon_redemptions','reviews']
 loop
   execute format('create index if not exists %I on public.%I(order_id)','order_delete_'||t||'_idx',t);
 end loop;
end $$;
create index if not exists order_delete_rider_location_idx on public.rider_locations(assignment_id);
create index if not exists order_delete_notice_idx on public.notifications((payload->>'order_id'))
 where payload ? 'order_id';
create index if not exists order_delete_notice_camel_idx on public.notifications((payload->>'orderId'))
 where payload ? 'orderId';

create table public.order_deletion_jobs (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null,
 mode text not null check(mode in ('ids','filter','all')),
 status text not null default 'preview' check(status in ('preview','running','completed','stale','failed')),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '15 minutes',
 started_at timestamptz, finished_at timestamptz,
 total integer not null default 0, processed integer not null default 0,
 impact jsonb not null default '{}'::jsonb, error text, reason text
);
create table public.order_deletion_targets (
 job_id uuid not null references public.order_deletion_jobs(id) on delete cascade,
 order_id uuid not null, signature text not null, impact jsonb not null,
 done boolean not null default false, primary key(job_id,order_id)
);
create index order_deletion_pending on public.order_deletion_targets(job_id,order_id) where not done;
create table public.order_deletion_audit (
 id bigint generated always as identity primary key,
 request_id uuid not null, actor_id uuid not null, occurred_at timestamptz not null default now(),
 deletion_type text not null, affected_count integer not null, result text not null, reason text
);
create table public.order_file_cleanup (
 path text primary key, request_id uuid not null,
 created_at timestamptz not null default now(), attempts integer not null default 0,
 completed_at timestamptz, last_error text
);
alter table public.order_deletion_jobs enable row level security;
alter table public.order_deletion_targets enable row level security;
alter table public.order_deletion_audit enable row level security;
alter table public.order_file_cleanup enable row level security;
revoke all on public.order_deletion_jobs,public.order_deletion_targets,public.order_deletion_audit,public.order_file_cleanup from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.order_deletion_jobs,public.order_deletion_targets,public.order_file_cleanup to service_role;
grant select,insert on public.order_deletion_audit to service_role;
grant usage,select on sequence public.order_deletion_audit_id_seq to service_role;

create function public.order_delete_authorized(actor uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.user_roles r join public.profiles p on p.id=r.user_id
 where r.user_id=actor and r.role::text='super_admin' and p.status='active' and p.account_status='active')
$$;

-- Fail closed when the deployed schema contains an unreviewed order dependency.
create function public.order_delete_schema_ok() returns boolean
language sql stable security invoker set search_path='' as $$
 select not exists (
   select 1 from pg_catalog.pg_constraint c
   where c.contype='f' and c.confrelid='public.orders'::regclass
   and (cardinality(c.conkey)<>1 or cardinality(c.confkey)<>1 or
     c.conrelid not in (
       'public.order_items'::regclass,'public.order_status_history'::regclass,
       'public.capacity_reservations'::regclass,'public.payments'::regclass,
       'public.refunds'::regclass,'public.refund_transactions'::regclass,
       'public.delivery_assignments'::regclass,'public.delivery_proofs'::regclass,
       'public.stop_attempts'::regclass,'public.delivery_locations'::regclass,
       'public.order_cancellations'::regclass,'public.wallet_ledger'::regclass,
       'public.support_tickets'::regclass,'public.coupon_redemptions'::regclass,'public.reviews'::regclass
     ) or not exists(select 1 from pg_catalog.pg_attribute a
       where a.attrelid=c.conrelid and a.attnum=c.conkey[1] and a.attname='order_id')
       or not exists(select 1 from pg_catalog.pg_attribute a
       where a.attrelid=c.confrelid and a.attnum=c.confkey[1] and a.attname='id'))
 ) and not exists (
   select 1 from pg_catalog.pg_constraint c where c.contype='f'
   and c.confrelid in ('public.order_items'::regclass,'public.stop_attempts'::regclass,
     'public.delivery_assignments'::regclass,'public.payments'::regclass,'public.reviews'::regclass)
   and not (
     (c.confrelid='public.order_items'::regclass and c.conrelid='public.reviews'::regclass) or
     (c.confrelid='public.stop_attempts'::regclass and c.conrelid in ('public.stop_cash'::regclass,'public.delivery_proofs'::regclass)) or
     (c.confrelid='public.delivery_assignments'::regclass and c.conrelid='public.rider_locations'::regclass) or
     (c.confrelid='public.payments'::regclass and c.conrelid='public.refunds'::regclass) or
     (c.confrelid='public.reviews'::regclass and c.conrelid='public.review_reports'::regclass)
   )
 )
$$;

-- Hash the order and its actual direct dependents. Only hashes leave this function.
create function public.order_delete_signature(p_id uuid) returns text
language plpgsql stable security invoker set search_path='' as $$
declare o jsonb; f record; part text; result text; cash text; loc text;
begin
 select to_jsonb(t) into o from public.orders t where id=p_id;
 if o is null then return null; end if;
 if exists(select 1 from public.reviews r join public.order_items i on i.id=r.order_item_id
   where i.order_id=p_id and r.order_id is distinct from p_id)
 then raise exception 'Inconsistent review reference'; end if;
 result:=md5(o::text);
 for f in select c.conrelid::regclass as rel,a.attname
   from pg_catalog.pg_constraint c join pg_catalog.pg_attribute a
   on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
   where c.contype='f' and c.confrelid='public.orders'::regclass
     and c.conrelid<>'public.delivery_locations'::regclass order by c.conrelid,c.oid
 loop
   execute format($q$select md5(coalesce(string_agg(md5(to_jsonb(t)::text), '' order by md5(to_jsonb(t)::text)),'')) from %s t where %I=$1$q$,f.rel,f.attname)
     into part using p_id;
   result:=md5(result||part);
 end loop;
 select md5(coalesce(string_agg(to_jsonb(c)::text,'' order by c.attempt),'')) into cash
 from public.stop_cash c join public.stop_attempts a on a.id=c.attempt where a.order_id=p_id;
 -- GPS telemetry changes continuously and does not change the deletion impact.
 loc:='';
 select md5(coalesce(string_agg(to_jsonb(n)::text,'' order by n.id),'')) into part
 from public.notifications n where n.payload->>'order_id'=p_id::text or n.payload->>'orderId'=p_id::text;
 return md5(result||cash||loc||part);
end $$;

create function public.order_delete_impact(p_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
 'value',o.total_paise,
 'active',case when o.status::text not in ('delivered','cancelled','delivery_failed','refunded') then 1 else 0 end,
 'delivered',case when o.status::text='delivered' then 1 else 0 end,
 'cancelled',case when o.status::text='cancelled' then 1 else 0 end,
 'history',(select count(*) from public.order_status_history where order_id=o.id),
 'deliveries',case when exists(select 1 from public.stop_attempts where order_id=o.id and closed is null)
   or (o.delivery_partner_id is not null and o.status::text not in ('delivered','cancelled','delivery_failed','refunded'))
   then 1 else 0 end,
 'financial',(select count(*) from public.payments where order_id=o.id)
   +(select count(*) from public.refunds where order_id=o.id)
   +(select count(*) from public.refund_transactions where order_id=o.id)
   +(select count(*) from public.wallet_ledger where order_id=o.id)
   +(select count(*) from public.coupon_redemptions where order_id=o.id)
   +(select count(*) from public.stop_cash c join public.stop_attempts a on a.id=c.attempt where a.order_id=o.id),
 'reviews',(select count(*) from public.reviews where order_id=o.id),
 'support',(select count(*) from public.support_tickets where order_id=o.id),
 'date',o.created_at)
 from public.orders o where o.id=p_id
$$;

-- Filters are a closed vocabulary. Calendar dates use the business timezone.
create function public.order_delete_matches(o public.orders, f jsonb) returns boolean
language plpgsql stable security invoker set search_path='' as $$
declare d date := (o.created_at at time zone 'Asia/Kolkata')::date;
begin
 return (not f ? 'from' or d >= (f->>'from')::date)
 and (not f ? 'to' or d <= (f->>'to')::date)
 and (not f ? 'before' or d < (f->>'before')::date)
 and (not f ? 'deliveryDate' or o.delivery_date=(f->>'deliveryDate')::date)
 and (not f ? 'status' or o.status::text=f->>'status')
 and (not f ? 'paymentStatus' or o.payment_status::text=f->>'paymentStatus')
 and (not f ? 'method' or o.delivery_address_snapshot->>'paymentMethod'=f->>'method')
 and (not f ? 'customer' or o.customer_id=(f->>'customer')::uuid)
 and (not f ? 'partner' or o.delivery_partner_id=(f->>'partner')::uuid)
 and (not f ? 'zone' or o.service_area_id=(f->>'zone')::uuid)
 and (not f ? 'order' or o.reference=f->>'order' or o.id::text=lower(f->>'order'))
 and (not f ? 'search' or strpos(lower(o.reference||' '||o.id::text),lower(f->>'search'))>0
   or exists(select 1 from public.profiles p where p.id=o.customer_id and
     strpos(lower(coalesce(p.full_name,'')||' '||coalesce(p.mobile_e164,'')),lower(f->>'search'))>0)
   or exists(select 1 from public.service_areas z where z.id=o.service_area_id and
     strpos(lower(coalesce(z.name,'')||' '||coalesce(z.pin,'')),lower(f->>'search'))>0));
end $$;

create function public.super_admin_order_page(actor uuid, filters jsonb, sort_key text, ascending boolean, page_offset integer, page_size integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare ids jsonb; total bigint;
begin
 if not public.order_delete_authorized(actor) then raise exception 'Forbidden'; end if;
 if sort_key not in ('created','delivery','total') or page_offset<0 or page_size not between 1 and 100
 then raise exception 'Invalid page'; end if;
 select count(*) into total from public.orders o where public.order_delete_matches(o,filters);
 select coalesce(jsonb_agg(s.id),'[]'::jsonb) into ids from (
   select o.id from public.orders o where public.order_delete_matches(o,filters)
   order by
     case when sort_key='created' and ascending then o.created_at end asc,
     case when sort_key='created' and not ascending then o.created_at end desc,
     case when sort_key='delivery' and ascending then o.delivery_date end asc,
     case when sort_key='delivery' and not ascending then o.delivery_date end desc,
     case when sort_key='total' and ascending then o.total_paise end asc,
     case when sort_key='total' and not ascending then o.total_paise end desc, o.id
   limit page_size offset page_offset
 ) s;
 return jsonb_build_object('ids',ids,'total',total);
end $$;

create function public.super_admin_preview_order_deletion(actor uuid, target_mode text, ids uuid[], filters jsonb, reason_input text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j uuid; n integer; stats jsonb; k text; detail jsonb;
begin
 if not public.order_delete_authorized(actor) then raise exception 'Forbidden'; end if;
 if not public.order_delete_schema_ok() then raise exception 'Unreviewed order dependency'; end if;
 if target_mode not in ('ids','filter','all') or target_mode is null then raise exception 'Invalid selection'; end if;
 filters:=coalesce(filters,'{}'::jsonb);
 if jsonb_typeof(filters)<>'object' then raise exception 'Invalid filters'; end if;
 for k in select jsonb_object_keys(filters) loop
   if k not in ('from','to','before','deliveryDate','search','status','paymentStatus','method','customer','partner','zone','order')
      or jsonb_typeof(filters->k)<>'string' or length(trim(filters->>k))=0
   then raise exception 'Invalid filters'; end if;
 end loop;
 if (target_mode='ids' and (coalesce(cardinality(ids),0) not between 1 and 1000 or
      cardinality(ids)<>(select count(distinct x) from unnest(ids) x) or filters<>'{}'))
    or (target_mode='filter' and (filters='{}' or coalesce(cardinality(ids),0)<>0))
    or (target_mode='all' and (filters<>'{}' or coalesce(cardinality(ids),0)<>0))
 then raise exception 'Invalid selection'; end if;
 if filters ? 'from' and filters ? 'to' and (filters->>'from')::date>(filters->>'to')::date
 then raise exception 'Invalid date range'; end if;
 if filters ? 'status' and not exists(select 1 from unnest(enum_range(null::public.order_status)) s where s::text=filters->>'status')
 then raise exception 'Invalid status'; end if;
 if filters ? 'paymentStatus' and not exists(select 1 from unnest(enum_range(null::public.payment_status)) s where s::text=filters->>'paymentStatus')
 then raise exception 'Invalid payment status'; end if;
 if filters ? 'method' and filters->>'method' not in ('cod','online','card','upi','wallet') then raise exception 'Invalid payment method'; end if;
 insert into public.order_deletion_jobs(actor_id,mode,reason) values(actor,target_mode,left(reason_input,250)) returning id into j;
 insert into public.order_deletion_targets(job_id,order_id,signature,impact)
 select j,o.id,public.order_delete_signature(o.id),public.order_delete_impact(o.id)
 from public.orders o where target_mode='all' or
   (target_mode='ids' and o.id=any(ids)) or
   (target_mode='filter' and public.order_delete_matches(o,filters));
 get diagnostics n=row_count;
 if n=0 or (target_mode='ids' and n<>cardinality(ids)) or n>100000 then raise exception 'Selection empty, changed or too large'; end if;
 -- A selection covering the entire database uses the global confirmation.
 if n>1 and n=(select count(*) from public.orders) then
   target_mode:='all';
   update public.order_deletion_jobs set mode='all' where id=j;
 end if;
 select jsonb_build_object(
   'value',coalesce(sum((impact->>'value')::bigint),0),
   'active',coalesce(sum((impact->>'active')::bigint),0),
   'delivered',coalesce(sum((impact->>'delivered')::bigint),0),
   'cancelled',coalesce(sum((impact->>'cancelled')::bigint),0),
   'history',coalesce(sum((impact->>'history')::bigint),0),
   'deliveries',coalesce(sum((impact->>'deliveries')::bigint),0),
   'financial',coalesce(sum((impact->>'financial')::bigint),0),
   'reviews',coalesce(sum((impact->>'reviews')::bigint),0),
   'support',coalesce(sum((impact->>'support')::bigint),0),
   'oldest',min(impact->>'date'),'latest',max(impact->>'date'))
 into stats from public.order_deletion_targets where job_id=j;
 update public.order_deletion_jobs set total=n,impact=stats where id=j;
 if n=1 then
   select jsonb_build_object('reference',o.reference,'customer',p.full_name,'status',o.status,
     'payment',o.payment_status,'date',o.created_at) into detail
   from public.order_deletion_targets t join public.orders o on o.id=t.order_id
   left join public.profiles p on p.id=o.customer_id where t.job_id=j;
 end if;
 return jsonb_build_object('id',j,'total',n,'impact',stats,'mode',target_mode,'detail',detail);
end $$;

create function public.super_admin_order_deletion_stats(actor uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.order_delete_authorized(actor) then raise exception 'Forbidden'; end if;
 return (select jsonb_build_object('total',count(*),
   'active',count(*) filter(where status::text not in ('delivered','cancelled','delivery_failed','refunded')),
   'delivered',count(*) filter(where status::text='delivered'),
   'cancelled',count(*) filter(where status::text='cancelled'),
   'oldest',min(created_at),'latest',max(created_at),
   'history',(select count(*) from public.order_status_history)) from public.orders);
end $$;

create function public.super_admin_start_order_deletion(actor uuid, job uuid, confirmation text, recent_auth boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.order_deletion_jobs;
begin
 if not public.order_delete_authorized(actor) then raise exception 'Forbidden'; end if;
 select * into j from public.order_deletion_jobs where id=job and actor_id=actor for update;
 if not found then raise exception 'Job not found'; end if;
 if j.status<>'preview' then return jsonb_build_object('status',j.status,'processed',j.processed,'total',j.total); end if;
 if j.expires_at<now() then raise exception 'Preview expired'; end if;
 if j.mode='all' and (confirmation is distinct from 'DELETE ALL ORDERS' or recent_auth is distinct from true)
 then raise exception 'Recent authentication and global confirmation required'; end if;
 if j.mode<>'all' and confirmation is distinct from 'DELETE' then raise exception 'Confirmation required'; end if;
 update public.order_deletion_jobs set status='running',started_at=now() where id=job;
 insert into public.order_deletion_audit(request_id,actor_id,deletion_type,affected_count,result,reason)
 values(job,actor,j.mode,0,'started',j.reason);
 return jsonb_build_object('status','running','processed',0,'total',j.total);
end $$;

-- One transaction per batch. A stale target stops the batch before any mutation.
create function public.super_admin_run_order_deletion(job uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare j public.order_deletion_jobs; t record; f record; o public.orders;
 item record; n integer:=0; ids uuid[]; paths text[]; customers uuid[]; partners uuid[];
begin
 select * into j from public.order_deletion_jobs where id=job for update;
 if not found then raise exception 'Job not found'; end if;
 if not public.order_delete_authorized(j.actor_id) then raise exception 'Forbidden'; end if;
 if j.status<>'running' then
   return jsonb_build_object('status',j.status,'processed',j.processed,'total',j.total);
 end if;
 if not public.order_delete_schema_ok() then raise exception 'Unreviewed order dependency'; end if;
 select array_agg(order_id order by order_id) into ids from (
   select order_id from public.order_deletion_targets where job_id=job and not done order by order_id limit 50
 ) s;
 if ids is null then raise exception 'Missing targets'; end if;
 perform 1 from public.orders where id=any(ids) order by id for update;
 select array_agg(distinct customer_id) into customers from public.orders where id=any(ids);
 select array_agg(distinct p.user_id) into partners from public.delivery_partners p
 where p.user_id is not null and p.id in (
   select delivery_partner_id from public.orders where id=any(ids)
   union select delivery_partner_id from public.delivery_assignments where order_id=any(ids)
 );
 -- Lock all direct children before checking the preview. FK inserts also
 -- require a key-share lock on the parent order.
 for f in select c.conrelid::regclass as rel,a.attname
   from pg_catalog.pg_constraint c join pg_catalog.pg_attribute a
   on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
   where c.contype='f' and c.confrelid='public.orders'::regclass order by c.conrelid,c.oid
 loop
   execute format('select 1 from %s where %I=any($1) for update',f.rel,f.attname) using ids;
 end loop;
 perform 1 from public.stop_cash c join public.stop_attempts a on a.id=c.attempt
   where a.order_id=any(ids) for update of c;
 perform 1 from public.reviews r join public.order_items i on i.id=r.order_item_id
   where i.order_id=any(ids) for update of r;
 perform 1 from public.rider_locations l join public.delivery_assignments a on a.id=l.assignment_id
   where a.order_id=any(ids) for update of l;
 for t in select * from public.order_deletion_targets where job_id=job and order_id=any(ids) order by order_id loop
   if public.order_delete_signature(t.order_id) is distinct from t.signature then
     update public.order_deletion_jobs set status='stale',finished_at=now(),error='Order information changed. Review a new preview.' where id=job;
     insert into public.order_deletion_audit(request_id,actor_id,deletion_type,affected_count,result,reason)
       values(job,j.actor_id,j.mode,j.processed,'stale',j.reason);
     delete from public.order_deletion_targets where job_id=job;
     return jsonb_build_object('status','stale','processed',j.processed,'total',j.total);
   end if;
 end loop;
 for o in select * from public.orders where id=any(ids) order by id loop
   -- Match the checkout/cancellation stock rule. Never replenish prepared,
   -- delivered or already restored stock.
   if o.status::text in ('pending_payment','confirmed') and o.stock_restored_at is null then
     for item in select variant_id,sum(quantity::bigint*gross_grams) as grams
       from public.order_items where order_id=o.id group by variant_id order by variant_id loop
       update public.product_variants set available_quantity_grams=available_quantity_grams+item.grams where id=item.variant_id;
       if not found then raise exception 'Missing inventory variant'; end if;
     end loop;
   end if;
   -- Retain financial obligations, including pending provider refunds and COD
   -- collections. No gateway calls or balance changes occur here.
   update public.payments set order_reference=o.reference,order_id=null where order_id=o.id;
   update public.refunds set order_reference=o.reference,order_id=null where order_id=o.id;
   update public.refund_transactions set order_reference=coalesce(order_reference,o.reference),order_id=null where order_id=o.id;
   update public.wallet_ledger set order_reference=o.reference,order_id=null where order_id=o.id;
   update public.coupon_redemptions set order_reference=o.reference,order_id=null where order_id=o.id;
   update public.support_tickets set order_reference=o.reference,order_id=null where order_id=o.id;
   -- Keep product reviews and their moderation history. Detach item links first.
   update public.reviews set order_reference=o.reference,order_id=null,order_item_id=null
     where order_id=o.id or order_item_id in (select id from public.order_items where order_id=o.id);
   -- Preserve attempts and proof for cash reconciliation. Close active stops.
   update public.delivery_proofs set order_reference=o.reference,order_id=null
     where order_id=o.id and attempt in
       (select a.id from public.stop_attempts a join public.stop_cash c on c.attempt=a.id where a.order_id=o.id);
   select array_agg(p.photo_path) into paths from public.delivery_proofs p where p.order_id=o.id
     and p.photo_path is not null and p.attempt is not null
     and p.photo_path ~ ('^'||p.attempt::text||'/[0-9a-f-]{36}[.]jpg$');
   insert into public.order_file_cleanup(path,request_id)
     select distinct unnest(paths),job on conflict(path) do nothing;
   -- Legacy paths without a verifiable exclusive prefix remain detached for review.
   update public.delivery_proofs set order_reference=o.reference,order_id=null,attempt=null
     where order_id=o.id and photo_path is not null and
       (attempt is null or photo_path !~ ('^'||attempt::text||'/[0-9a-f-]{36}[.]jpg$'));
   delete from public.delivery_proofs where order_id=o.id;
   update public.stop_attempts a set order_reference=o.reference,order_id=null,
     closed=coalesce(closed,now()),hold=true,verifier=null
     where a.order_id=o.id and exists(select 1 from public.stop_cash c where c.attempt=a.id);
   delete from public.stop_attempts where order_id=o.id;
   delete from public.notifications where payload->>'order_id'=o.id::text or payload->>'orderId'=o.id::text;
   delete from public.delivery_locations where order_id=o.id;
   delete from public.delivery_assignments where order_id=o.id;
   delete from public.capacity_reservations where order_id=o.id;
   delete from public.order_cancellations where order_id=o.id;
   delete from public.order_status_history where order_id=o.id;
   delete from public.order_items where order_id=o.id;
   delete from public.orders where id=o.id;
   if not found then raise exception 'Order changed'; end if;
   update public.order_deletion_targets set done=true where job_id=job and order_id=o.id;
   n:=n+1;
 end loop;
 -- A generic, order-free web event refreshes each affected customer's history
 -- through the existing notifications Realtime subscription.
 insert into public.notifications(customer_id,channel,template,payload,status,sent_at)
 select distinct c,'web','order_history_updated',
   jsonb_build_object('title','Order history updated','message','Your order history has been updated.'),
   'sent',now() from unnest(customers) c;
 insert into public.notifications(customer_id,channel,template,payload,status,sent_at)
 select distinct p,'web','delivery_orders_updated',
   jsonb_build_object('title','Delivery orders updated','message','Your delivery dashboard has been updated.'),
   'sent',now() from unnest(partners) p;
 update public.order_deletion_jobs set processed=processed+n,
   status=case when processed+n=total then 'completed' else 'running' end,
   finished_at=case when processed+n=total then now() else null end
   where id=job returning * into j;
 if j.status='completed' then
   insert into public.order_deletion_audit(request_id,actor_id,deletion_type,affected_count,result,reason)
     values(job,j.actor_id,j.mode,j.processed,'completed',j.reason);
   delete from public.order_deletion_targets where job_id=job;
 end if;
 return jsonb_build_object('status',j.status,'processed',j.processed,'total',j.total);
end $$;

-- Legacy purge must not bypass the new preview, role and retention checks.
-- Keep restore available for existing recycle-bin records.
create or replace function public.manage_order_bin(p_actor uuid, p_ids uuid[], p_action text, p_confirmation text)
returns integer language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if p_action is distinct from 'restore' or not public.order_delete_authorized(p_actor)
 then raise exception 'Forbidden'; end if;
 if coalesce(cardinality(p_ids),0) not between 1 and 50 then raise exception 'Invalid request'; end if;
 update public.orders set deleted_at=null,deleted_by=null,purge_after=null where id=any(p_ids) and deleted_at is not null;
 get diagnostics n=row_count;
 if n<>cardinality(p_ids) then raise exception 'Order changed'; end if;
 return n;
end $$;

revoke all on function public.order_delete_authorized(uuid),public.order_delete_schema_ok(),
 public.order_delete_signature(uuid),public.order_delete_impact(uuid),
 public.order_delete_matches(public.orders,jsonb),
 public.super_admin_order_page(uuid,jsonb,text,boolean,integer,integer),
 public.super_admin_preview_order_deletion(uuid,text,uuid[],jsonb,text),
 public.super_admin_start_order_deletion(uuid,uuid,text,boolean),
 public.super_admin_run_order_deletion(uuid),public.super_admin_order_deletion_stats(uuid),public.manage_order_bin(uuid,uuid[],text,text)
 from public,anon,authenticated;
grant execute on function public.order_delete_authorized(uuid),public.order_delete_schema_ok(),
 public.order_delete_signature(uuid),public.order_delete_impact(uuid),
 public.order_delete_matches(public.orders,jsonb),
 public.super_admin_order_page(uuid,jsonb,text,boolean,integer,integer),
 public.super_admin_preview_order_deletion(uuid,text,uuid[],jsonb,text),
 public.super_admin_start_order_deletion(uuid,uuid,text,boolean),
 public.super_admin_run_order_deletion(uuid),public.super_admin_order_deletion_stats(uuid),public.manage_order_bin(uuid,uuid[],text,text)
 to service_role;
notify pgrst,'reload schema';
commit;
