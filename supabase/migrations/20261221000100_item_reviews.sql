begin;
alter table public.reviews
 drop constraint if exists reviews_customer_id_product_id_order_id_key,
 drop constraint if exists reviews_body_check,
 drop constraint if exists reviews_body_length_check,
 add constraint reviews_body_length_check check(length(body)<=2000),
 add column if not exists order_item_id uuid unique references public.order_items(id),
 add column if not exists freshness integer check(freshness between 1 and 5),
 add column if not exists cutting integer check(cutting between 1 and 5),
 add column if not exists packaging integer check(packaging between 1 and 5),
 add column if not exists tags text[] not null default '{}',
 add column if not exists photos text[] not null default '{}' check(cardinality(photos)<=3),
 add column if not exists approved text[] not null default '{}' check(approved <@ photos),
 add column if not exists reason text,
 add column if not exists reply text,
 add column if not exists revision integer not null default 1,
 add column if not exists status text not null default 'pending' check(status in ('pending','published','rejected'));

-- Preserve unmatched legacy records privately for reconciliation.
update public.reviews r set order_item_id=(
 select (array_agg(i.id))[1] from public.order_items i join public.orders o on o.id=i.order_id
 where i.order_id=r.order_id and i.product_id=r.product_id and o.customer_id=r.customer_id
 and o.status='delivered' having count(*)=1);
update public.reviews set verified=order_item_id is not null,
 status=case when published and verified and order_item_id is not null then 'published' else 'pending' end,
 published=published and verified and order_item_id is not null;
alter table public.reviews
 drop constraint if exists reviews_published_consistency_check,
 add constraint reviews_published_consistency_check check(published=(status='published') and (not published or (verified and order_item_id is not null)));
create index if not exists review_owner on public.reviews(customer_id,created_at desc);
create index if not exists review_order on public.reviews(order_id);
create index if not exists review_queue on public.reviews(status,created_at desc);
create table if not exists public.review_reports(
 review_id uuid references public.reviews on delete cascade,
 reporter uuid references public.profiles, reason text not null check(length(reason) between 1 and 500),
 created_at timestamptz default now(), primary key(review_id,reporter));
create table if not exists public.review_audit(
 id bigint generated always as identity primary key, review_id uuid not null,
 actor uuid not null, action text not null, reason text not null, details jsonb,
 created_at timestamptz default now());
create index if not exists review_history on public.review_audit(review_id,created_at desc);
create table if not exists public.review_cleanup(path text primary key, due timestamptz default now());
alter table public.review_reports enable row level security;
alter table public.review_audit enable row level security;
alter table public.review_cleanup enable row level security;
drop policy if exists "published reviews are public" on public.reviews;
drop policy if exists "customers manage own reviews" on public.reviews;
drop policy if exists "admins moderate reviews" on public.reviews;
-- All reads go through server projections. Deny direct Data API and realtime access.
revoke all on public.reviews,public.review_reports,public.review_audit,public.review_cleanup from public,anon,authenticated;
grant all on public.reviews,public.review_reports,public.review_cleanup to service_role;
grant select,insert on public.review_audit to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('review-images','review-images',false,5242880,array['image/webp'])
 on conflict do nothing;
drop policy if exists review_images_private on storage.objects;
create policy review_images_private on storage.objects as restrictive for all to anon,authenticated
 using(bucket_id <> 'review-images') with check(bucket_id <> 'review-images');

create or replace view public.product_ratings with(security_invoker=true) as
 select product_id,count(*) as total,round(avg(rating),1) as average,
 count(*) filter(where trim(body)<>'') as written,
 array[count(*) filter(where rating=1),count(*) filter(where rating=2),
 count(*) filter(where rating=3),count(*) filter(where rating=4),count(*) filter(where rating=5)] as distribution
 from public.reviews where published group by product_id;
revoke all on public.product_ratings from public,anon,authenticated;
grant select on public.product_ratings to service_role;
create or replace view public.review_analytics with(security_invoker=true) as
 select product_id,p.name->>'en' product,count(*) total,sum(rating) points,
 count(*) filter(where status='pending') pending,count(*) filter(where published) published,
 count(*) filter(where status='rejected') rejected
 from public.reviews r join public.products p on p.id=r.product_id group by product_id,p.id;
revoke all on public.review_analytics from public,anon,authenticated;
grant select on public.review_analytics to service_role;

create or replace function public.change_review(actor_id uuid, op text, payload jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare
 r public.reviews;
 item public.order_items;
 paths text[]:=array(select jsonb_array_elements_text(payload->'photos'));
 note text:=nullif(trim(payload->>'reason'),'');
begin
 if op='create' then
  select * into strict item from public.order_items where id=(payload->>'item')::uuid for share;
  r.order_id:=item.order_id;
  r.product_id:=item.product_id;
  r.order_item_id:=item.id;
 else
  select * into strict r from public.reviews where id=(payload->>'id')::uuid for update;
  if op='report' and r.published and actor_id<>r.customer_id then
   insert into public.review_reports(review_id,reporter,reason) values(r.id,actor_id,note);
   return;
  end if;
  if r.revision is distinct from (payload->>'revision')::int then raise exception 'stale'; end if;
 end if;
 if op in ('publish','reject','reply','resolve') then
  if not exists(select from public.user_roles where user_id=actor_id and role in ('admin','super_admin'))
    or note is null or length(note)>1000 then raise exception 'denied'; end if;
  if op='resolve' then
   payload:=payload||jsonb_build_object('reports',(select jsonb_agg(reason) from public.review_reports where review_id=r.id));
   delete from public.review_reports where review_id=r.id;
  elsif op='reply' then
   update public.reviews set reply=note,revision=revision+1 where id=r.id;
  else
   update public.reviews set status=case when op='publish' then 'published' else 'rejected' end,
    published=op='publish',reason=note,revision=revision+1,
    approved=case when op='publish' then paths else '{}' end where id=r.id;
  end if;
  insert into public.review_audit(review_id,actor,action,reason,details) values(r.id,actor_id,op,note,payload);
  return;
 end if;
 if op<>'create' and actor_id<>r.customer_id then raise exception 'denied'; end if;
 if op='delete' then
  delete from public.reviews where id=r.id;
  paths:='{}';
 elsif op in ('create','edit') then
  if not exists(select from public.user_roles where user_id=actor_id and role='customer') then raise exception 'customer required'; end if;
  perform 1 from public.orders where id=r.order_id and customer_id=actor_id and status='delivered' for share;
  if not found or r.order_item_id is null then raise exception 'denied'; end if;
  if op='create' then
   insert into public.reviews(order_id,product_id,customer_id,order_item_id,rating,body,verified)
   values(r.order_id,r.product_id,actor_id,r.order_item_id,(payload->>'rating')::int,'',true) returning id into r.id;
  end if;
  update public.reviews set rating=(payload->>'rating')::int,body=trim(coalesce(payload->>'body','')),
   freshness=(payload->>'freshness')::int,cutting=(payload->>'cutting')::int,packaging=(payload->>'packaging')::int,
   tags=array(select jsonb_array_elements_text(payload->'tags')),photos=paths,approved='{}',
   status='pending',published=false,reason=null,reply=null,revision=revision+1 where id=r.id;
  delete from public.review_cleanup where path=any(paths);
 else raise exception 'unknown action';
 end if;
 insert into public.review_cleanup(path) select p from unnest(r.photos) p where not(p=any(paths)) on conflict do nothing;
end $$;
revoke all on function public.change_review(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.change_review(uuid,text,jsonb) to service_role;
commit;
