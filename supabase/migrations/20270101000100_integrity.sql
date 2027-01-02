begin;
set local time zone 'Asia/Kolkata';
-- Inventory is now a projection. A sale must not upgrade the shared quote lock.
drop trigger checkout_change on public.daily_inventory;
create trigger checkout_change after insert or update or delete on public.daily_inventory
 for each statement when (pg_trigger_depth()=0) execute function public.bump_checkout_version();
-- Retain the ledger when an unreferenced catalog product is removed.
alter table public.stock_movements
 drop constraint stock_movements_product_id_fkey,
 alter column product_id drop not null,
 add constraint stock_movements_product_id_fkey foreign key(product_id) references public.products(id) on delete set null;
revoke insert,update,delete on public.stock_movements from public,anon,authenticated;
grant select,insert on public.stock_movements to service_role;
create index stock_history on public.stock_movements(variant_id,created_at);

create function public.sync_stock() returns trigger language plpgsql set search_path='' as $$
declare previous integer := coalesce(old.available_quantity_grams,0);
begin
 if tg_op='INSERT' or previous<>new.available_quantity_grams then
   insert into public.stock_movements(product_id,variant_id,movement_type,quantity_grams,previous_grams,new_grams,reason)
   values(new.product_id,new.id,case when tg_op='INSERT' then 'received' else 'adjusted' end,
     new.available_quantity_grams-previous,previous,new.available_quantity_grams,
     'Variant '||new.id::text||' transaction '||txid_current()::text);
 end if;
 insert into public.daily_inventory as d(variant_id,inventory_date,received_grams)
 values(new.id,current_date,new.available_quantity_grams)
 on conflict(variant_id,inventory_date) do update
 set received_grams=excluded.received_grams+d.reserved_grams+d.sold_grams;
 return new;
end $$;
create trigger sync_stock after insert or update of available_quantity_grams on public.product_variants
 for each row execute function public.sync_stock();
insert into public.daily_inventory as d(variant_id,inventory_date,received_grams)
select id,current_date,available_quantity_grams from public.product_variants
on conflict(variant_id,inventory_date) do update
set received_grams=excluded.received_grams+d.reserved_grams+d.sold_grams;

create function public.delete_catalog_product(product uuid) returns void
language plpgsql set search_path='' as $$
begin
 perform id from public.products where id=product for update;
 if not found or exists(select from public.order_items where product_id=product)
 then raise exception 'Product unavailable for deletion'; end if;
 perform id from public.product_variants where product_id=product order by id for update;
 insert into public.stock_movements(product_id,variant_id,movement_type,quantity_grams,previous_grams,new_grams,reason)
 select product,id,'adjusted',-available_quantity_grams,available_quantity_grams,0,'Removed '||product::text||' variant '||id::text from public.product_variants where product_id=product;
 delete from public.daily_inventory where variant_id in (select id from public.product_variants where product_id=product);
 delete from public.daily_prices where product_id=product;
 delete from public.products where id=product;
end $$;
revoke execute on function public.delete_catalog_product(uuid) from public,anon,authenticated;
grant execute on function public.delete_catalog_product(uuid) to service_role;

create function public.save_variants(product uuid, batch jsonb) returns void
language plpgsql set search_path='' as $$
declare r record;
begin
 perform id from public.products where id=product for update;
 if not found then raise exception 'Missing product'; end if;
 for r in select * from jsonb_to_recordset(batch) as v(grams integer,stock integer,expected integer,buy integer,sell integer,active boolean)
   order by grams loop
   insert into public.product_variants as v(product_id,grams,available_quantity_grams,purchase_price_paise,selling_price_paise,active)
   values(product,r.grams,r.stock,r.buy,r.sell,r.active)
   on conflict(product_id,grams) do update set available_quantity_grams=r.stock,
    purchase_price_paise=coalesce(r.buy,v.purchase_price_paise),selling_price_paise=coalesce(r.sell,v.selling_price_paise),active=r.active
   where r.expected is null or v.available_quantity_grams=r.expected;
   if not found then raise exception 'Stock changed'; end if;
 end loop;
end $$;
revoke execute on function public.save_variants(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_variants(uuid,jsonb) to service_role;

create function public.bulk_catalog(ids uuid[], actor uuid, pct numeric, stock integer)
returns integer language plpgsql set search_path='' as $$
declare n integer;
begin
 if coalesce(cardinality(ids),0)=0 or (pct is null)=(stock is null)
 or pct<=-90 or pct>500 or pct<>round(pct,2) or stock<0 then raise exception 'Invalid adjustment'; end if;
 perform id from public.products where id=any(ids) order by id for update;
 if not found or (select count(*) from public.products where id=any(ids))<>cardinality(ids)
 then raise exception 'Unknown or duplicate product'; end if;
 if stock is not null then
   if exists(select from unnest(ids) i where not exists(select from public.product_variants where product_id=i))
   then raise exception 'Missing variant'; end if;
   update public.product_variants set available_quantity_grams=stock where product_id=any(ids);
 else
   insert into public.daily_prices(product_id,effective_date,purchase_price_paise,selling_price_paise,created_by)
   select i,current_date,p.purchase_price_paise,round(p.selling_price_paise*(100+pct)/100),actor
   from unnest(ids) i cross join lateral (
     select * from public.daily_prices where product_id=i and effective_date<=current_date
     order by effective_date desc limit 1 for update
   ) p where round(p.selling_price_paise*(100+pct)/100)>0
   on conflict(product_id,effective_date) do update set selling_price_paise=excluded.selling_price_paise,
     purchase_price_paise=excluded.purchase_price_paise,created_by=actor;
   get diagnostics n=row_count;
   if n<>cardinality(ids) then raise exception 'Missing or invalid selling price'; end if;
 end if;
 return cardinality(ids);
end $$;

create function public.import_catalog(batch jsonb, actor uuid) returns integer
language plpgsql set search_path='' as $$
declare updated integer;
begin
 if jsonb_array_length(batch) not between 1 and 10000 or exists(
   select from jsonb_array_elements(batch) r where coalesce((r->>'sell')::integer,0)<=0
 ) then raise exception 'Invalid import'; end if;
 perform pg_advisory_xact_lock(hashtextextended('import_catalog',0));
 perform p.id from public.products p join jsonb_array_elements(batch) r on p.sku=r->>'sku'
 order by p.id for update of p;
 get diagnostics updated=row_count;
 with incoming as (
   select * from jsonb_to_recordset(batch) as x(sku text,slug text,name jsonb,active boolean,sell integer,buy integer)
 ), saved as (
   insert into public.products(sku,slug,name,active)
   select sku,slug,name,active from incoming order by sku
   on conflict(sku) do update set name=products.name||excluded.name,slug=excluded.slug,active=excluded.active,updated_at=now()
   returning id,sku
 )
 insert into public.daily_prices(product_id,effective_date,purchase_price_paise,selling_price_paise,created_by)
 select s.id,current_date,coalesce(i.buy,(
    select purchase_price_paise from public.daily_prices where product_id=s.id and effective_date<=current_date
    order by effective_date desc limit 1),0),i.sell,actor
 from saved s join incoming i using(sku)
 on conflict(product_id,effective_date) do update set selling_price_paise=excluded.selling_price_paise,
 purchase_price_paise=excluded.purchase_price_paise,created_by=actor;
 return updated;
end $$;

create index if not exists revenue_delivery_date on public.orders(delivery_date);
create index if not exists revenue_refunds on public.refund_transactions(order_id,refund_status);
create function public.revenue_report(start_day date,end_day date,period text)
returns jsonb language sql stable set search_path='' as $$
 with totals as (
 select date_trunc(period,delivery_date::timestamp)::date as day,count(*) as n,sum(total_paise) as gross,
 sum(case when payment_status in ('paid','authorized','partially_refunded')
 then greatest(0,total_paise-greatest(0,returned)) else 0 end) as net
 from public.orders o cross join lateral (
   select case when count(*)>0 then coalesce(sum(t.refund_amount_paise) filter(where t.refund_status='completed'),0)
     when o.payment_status='partially_refunded' or o.refund_status='completed' then o.refund_amount_paise else 0 end as returned
   from public.refund_transactions t where t.order_id=o.id
 ) refunds where status not in ('cancelled','delivery_failed')
 and payment_status not in ('failed','expired','refunded')
 and (returned<total_paise or returned=0)
 and (start_day is null or delivery_date>=start_day) and (end_day is null or delivery_date<=end_day)
 group by 1)
 select jsonb_build_object('count',coalesce(sum(n),0),'gross',coalesce(sum(gross),0),
 'net',coalesce(sum(net),0),'series',coalesce(jsonb_agg(jsonb_build_array(day,net) order by day),'[]')) from totals
$$;

revoke insert,update,delete on public.customer_addresses from public,anon,authenticated;
alter table public.customer_addresses add column if not exists deleted_at timestamptz;
create function public.save_address(owner_id uuid,target uuid,changes jsonb,remove_address boolean)
returns public.customer_addresses language plpgsql set search_path='' as $$
declare a public.customer_addresses; was_default boolean;
begin
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text,1));
 if target is not null then
   select * into strict a from public.customer_addresses where id=target and customer_id=owner_id and deleted_at is null for update;
   if changes ? 'expected_version' and a.updated_at is distinct from (changes->>'expected_version')::timestamptz then
     raise exception 'Address changed' using errcode='40001';
   end if;
   was_default:=a.is_default;
   if remove_address then
     update public.customer_addresses set is_default=false,deleted_at=now(),updated_at=now() where id=target;
     if was_default then
       update public.customer_addresses set is_default=true,updated_at=now() where id=(
         select id from public.customer_addresses where customer_id=owner_id and deleted_at is null order by created_at desc,id limit 1);
     end if;
     return a;
   end if;
 end if;
 a:=jsonb_populate_record(a,changes);
 a.is_default:=coalesce(a.is_default,false) or coalesce(was_default,false) or not exists(
   select from public.customer_addresses where customer_id=owner_id and is_default and deleted_at is null);
 if a.is_default then
   update public.customer_addresses set is_default=false,updated_at=now()
   where customer_id=owner_id and is_default and id is distinct from target;
 end if;
 if target is null then
   insert into public.customer_addresses(customer_id,label,address_line,locality,pin,latitude,longitude,service_area_id,locality_id,is_default,house_no,floor,building,street,landmark,city,state,receiver_name,receiver_phone,instructions,confirmed_locality_key,location_confirmed_at)
   values(owner_id,a.label,a.address_line,a.locality,a.pin,a.latitude,a.longitude,a.service_area_id,a.locality_id,a.is_default,a.house_no,a.floor,a.building,a.street,a.landmark,a.city,a.state,a.receiver_name,a.receiver_phone,a.instructions,a.confirmed_locality_key,a.location_confirmed_at) returning * into a;
 else
   update public.customer_addresses set (label,address_line,locality,pin,latitude,longitude,service_area_id,locality_id,is_default,house_no,floor,building,street,landmark,city,state,receiver_name,receiver_phone,instructions,confirmed_locality_key,location_confirmed_at,updated_at)=(a.label,a.address_line,a.locality,a.pin,a.latitude,a.longitude,a.service_area_id,a.locality_id,a.is_default,a.house_no,a.floor,a.building,a.street,a.landmark,a.city,a.state,a.receiver_name,a.receiver_phone,a.instructions,a.confirmed_locality_key,a.location_confirmed_at,now()) where id=target returning * into strict a;
 end if;
 return a;
end $$;
revoke execute on function public.bulk_catalog(uuid[],uuid,numeric,integer) from public,anon,authenticated;
grant execute on function public.bulk_catalog(uuid[],uuid,numeric,integer) to service_role;
revoke execute on function public.import_catalog(jsonb,uuid) from public,anon,authenticated;
grant execute on function public.import_catalog(jsonb,uuid) to service_role;
revoke execute on function public.save_address(uuid,uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.save_address(uuid,uuid,jsonb,boolean) to service_role;
revoke execute on function public.revenue_report(date,date,text) from public,anon,authenticated;
grant execute on function public.revenue_report(date,date,text) to service_role;
revoke execute on function public.sync_stock() from public,anon,authenticated;
grant execute on function public.sync_stock() to service_role;
commit;
