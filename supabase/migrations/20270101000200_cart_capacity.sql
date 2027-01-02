begin;

-- Upgrade existing catalog functions as well as fresh installations.
create or replace function public.business_date() returns date language sql stable set search_path='' as $$
 select (now() at time zone 'Asia/Kolkata')::date
$$;
drop policy if exists "current prices are public" on public.daily_prices;
create policy "current prices are public" on public.daily_prices for select using (effective_date<=public.business_date());
drop policy if exists "current inventory is public" on public.daily_inventory;
create policy "current inventory is public" on public.daily_inventory for select using (inventory_date>=public.business_date());
create or replace function public.sync_stock() returns trigger language plpgsql set search_path='' as $$
declare previous integer := coalesce(old.available_quantity_grams,0);
begin
 if tg_op='INSERT' or previous<>new.available_quantity_grams then
   insert into public.stock_movements(product_id,variant_id,movement_type,quantity_grams,previous_grams,new_grams,reason)
   values(new.product_id,new.id,case when tg_op='INSERT' then 'received' else 'adjusted' end,
     new.available_quantity_grams-previous,previous,new.available_quantity_grams,
     'Variant '||new.id::text||' transaction '||txid_current()::text);
 end if;
 insert into public.daily_inventory as d(variant_id,inventory_date,received_grams)
 values(new.id,public.business_date(),new.available_quantity_grams)
 on conflict(variant_id,inventory_date) do update
 set received_grams=excluded.received_grams+d.reserved_grams+d.sold_grams;
 return new;
end $$;

create or replace function public.bulk_catalog(ids uuid[], actor uuid, pct numeric, stock integer)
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
   select i,public.business_date(),p.purchase_price_paise,round(p.selling_price_paise*(100+pct)/100),actor
   from unnest(ids) i cross join lateral (
     select * from public.daily_prices where product_id=i and effective_date<=public.business_date()
     order by effective_date desc limit 1 for update
   ) p where round(p.selling_price_paise*(100+pct)/100)>0
   on conflict(product_id,effective_date) do update set selling_price_paise=excluded.selling_price_paise,
     purchase_price_paise=excluded.purchase_price_paise,created_by=actor;
   get diagnostics n=row_count;
   if n<>cardinality(ids) then raise exception 'Missing or invalid selling price'; end if;
 end if;
 return cardinality(ids);
end $$;

create or replace function public.import_catalog(batch jsonb, actor uuid) returns integer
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
 select s.id,public.business_date(),coalesce(i.buy,(
    select purchase_price_paise from public.daily_prices where product_id=s.id and effective_date<=public.business_date()
    order by effective_date desc limit 1),0),i.sell,actor
 from saved s join incoming i using(sku)
 on conflict(product_id,effective_date) do update set selling_price_paise=excluded.selling_price_paise,
 purchase_price_paise=excluded.purchase_price_paise,created_by=actor;
 return updated;
end $$;


create table public.cart_receipts (
 customer_id uuid references public.profiles(id) on delete cascade,
 request_id uuid not null,
 payload jsonb not null,
 primary key(customer_id,request_id)
);
alter table public.cart_receipts enable row level security;
revoke all on public.cart_receipts from public,anon,authenticated;
grant select,insert,delete on public.cart_receipts to service_role;

-- Account erasure retains an anonymized profile, so FK cascade alone is insufficient.
create function public.erase_cart_receipts() returns trigger language plpgsql set search_path='' as $$
begin
 delete from public.cart_receipts where customer_id=new.id;
 return new;
end $$;
revoke execute on function public.erase_cart_receipts from public,anon,authenticated;
create trigger erase_cart_receipts after update of status on public.profiles
 for each row when (new.status='deleted') execute function public.erase_cart_receipts();

-- Direct writes would bypass serialization and stock checks. Keep owner reads.
revoke insert,update,delete on public.cart_items from public,anon,authenticated;
create function public.mutate_cart(owner_id uuid, operation text, items jsonb,
 request_id uuid default null, remove_product uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 line record;
 prior jsonb;
 payload jsonb := jsonb_build_array(operation,items,remove_product);
begin
 if operation is null or operation not in ('merge','replace','upsert_one','remove')
    or jsonb_typeof(items) is distinct from 'array' then raise exception 'Invalid cart'; end if;
 -- Serialize even when no item rows exist.
 perform 1 from public.profiles where id=owner_id and status='active' for update;
 if not found then raise exception 'Account unavailable'; end if;
 select r.payload into prior from public.cart_receipts r
 where r.customer_id=owner_id and r.request_id=mutate_cart.request_id;
 if found then
   if prior<>payload then raise exception 'Request reused'; end if;
 elsif operation='remove' then
   delete from public.cart_items where customer_id=owner_id
   and (remove_product is null or product_id=remove_product);
 else
   if exists(select from jsonb_to_recordset(items) as x(product_id uuid,grams int,preparation_code text,quantity int)
      group by product_id,grams,preparation_code having count(*)>1 or
      bool_or(quantity is null or quantity not between 1 and 99 or nullif(trim(preparation_code),'') is null))
   then raise exception 'Invalid line'; end if;
   if operation='replace' then
     delete from public.cart_items where customer_id=owner_id;
   end if;
   for line in select * from jsonb_to_recordset(items) as x(product_id uuid,grams int,
      preparation_code text,preparation_label text,quantity int) order by product_id,grams,preparation_code
   loop
     insert into public.cart_items as c(customer_id,product_id,variant_id,grams,preparation_code,preparation_label,quantity)
     select owner_id,v.product_id,v.id,v.grams,line.preparation_code,line.preparation_label,line.quantity
     from public.product_variants v join public.products p on p.id=v.product_id
     where v.product_id=line.product_id and v.grams=line.grams and v.active and p.active
     for share of v,p
     on conflict(customer_id,product_id,grams,preparation_code) do update
     set quantity=case when operation='merge' then c.quantity+excluded.quantity else excluded.quantity end,
         variant_id=excluded.variant_id,preparation_label=excluded.preparation_label,updated_at=now();
     if not found then raise exception 'Invalid variant'; end if;
     if (select sum(c.quantity::bigint*c.grams)>v.available_quantity_grams
         from public.cart_items c join public.product_variants v on v.id=c.variant_id
         where c.customer_id=owner_id and c.product_id=line.product_id and c.grams=line.grams
         group by v.id) then raise exception 'Insufficient stock'; end if;
   end loop;
   if request_id is not null then
     insert into public.cart_receipts values(owner_id,request_id,payload);
   end if;
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(c)-'customer_id' order by created_at,id),'[]')
   from public.cart_items c where customer_id=owner_id);
end $$;
revoke execute on function public.mutate_cart from public,anon,authenticated;
grant execute on function public.mutate_cart to service_role;

-- One morning window per area. Both configured quotas are daily.
create index capacity_active_date on public.orders(delivery_date,service_area_id)
 include(id,status) where status<>'cancelled';
create view public.capacity_orders with (security_invoker=true) as
 select o.delivery_date,o.service_area_id from public.orders o
 where o.status<>'cancelled' and not exists (
   select from public.capacity_reservations r where r.order_id=o.id
   and (r.released_at is not null or (o.status='pending_payment' and r.expires_at<=now()))
 );
revoke all on public.capacity_orders from public,anon,authenticated;
grant select on public.capacity_orders to service_role;

create function public.upcoming_capacity() returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(t),'[]') from (
  select delivery_date,service_area_id,count(*) as booked
  from public.capacity_orders where delivery_date between public.business_date()+1 and public.business_date()+31
  group by delivery_date,service_area_id
 ) t
$$;
revoke execute on function public.upcoming_capacity from public,anon,authenticated;
grant execute on function public.upcoming_capacity to service_role;


-- Preserve the confirmed postal PIN through atomic checkout.
create or replace function public.checkout_cod(customer uuid,expected_revision uuid,quote jsonb,lines jsonb,new_address jsonb,coupon uuid,
 zone_limit int,day_limit int,full_name_input text,mobile_input text,minimum_input int,free_input int)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
 q public.orders%rowtype;
 a public.customer_addresses%rowtype;
 z public.service_areas%rowtype;
 c public.coupons%rowtype;
 item record;
 existing uuid;
 subtotal int := 0;
 discount int := 0;
 fee int;
begin
 q:=jsonb_populate_record(null::public.orders,quote);
 if customer is null or customer is distinct from q.customer_id or nullif(trim(q.idempotency_key),'') is null
 or q.delivery_address_snapshot->>'paymentMethod' is distinct from 'cod'
 or q.payment_status is distinct from 'pending' or q.status is distinct from 'confirmed'
 then raise exception 'Invalid checkout'; end if;
 perform pg_advisory_xact_lock(hashtextextended(customer::text || q.idempotency_key,0));
 select id into existing from public.orders where customer_id=customer and idempotency_key=q.idempotency_key;
 if found then return jsonb_build_object('id',existing,'replayed',true); end if;

 perform 1 from public.checkout_version where singleton and token=expected_revision for share;
 if not found then raise exception 'Quote changed'; end if;
 insert into public.profiles(id,full_name,mobile_e164) values(customer,full_name_input,mobile_input)
 on conflict(id) do update set full_name=excluded.full_name,mobile_e164=excluded.mobile_e164,
 mobile_verified_at=case when profiles.mobile_e164=excluded.mobile_e164 then profiles.mobile_verified_at end,updated_at=now()
 where profiles.status='active';
 if not found then raise exception 'Account unavailable'; end if;
 select * into strict z from public.service_areas where id=q.service_area_id and active;
 if q.delivery_pincode is null or q.delivery_pincode !~ '^[0-9]{6}$'
 then raise exception 'Invalid postal PIN'; end if;
 if q.delivery_date <= public.business_date() or q.delivery_latitude is null or q.delivery_longitude is null
 or zone_limit is null or day_limit is null or minimum_input is null then raise exception 'Invalid delivery'; end if;
 perform pg_advisory_xact_lock(71821,q.delivery_date-date '2000-01-01');
 if (select count(*) filter(where service_area_id=z.id)>=zone_limit or (day_limit>0 and count(*)>=day_limit)
 from public.capacity_orders where delivery_date=q.delivery_date) then raise exception 'Slot full'; end if;

 if q.address_id is null then
 a:=jsonb_populate_record(null::public.customer_addresses,new_address);
 if nullif(trim(a.address_line),'') is null then raise exception 'Address required'; end if;
 insert into public.customer_addresses(customer_id,label,address_line,locality,pin,service_area_id,latitude,longitude,gps_accuracy,confirmed_locality_key,location_confirmed_at,
 house_no,building,street,landmark,instructions,city,state)
 values(customer,'Home',a.address_line,a.locality,q.delivery_pincode,z.id,q.delivery_latitude,q.delivery_longitude,a.gps_accuracy,a.confirmed_locality_key,now(),
 coalesce(a.house_no,''),coalesce(a.building,''),coalesce(a.street,''),coalesce(a.landmark,''),coalesce(a.instructions,''),a.city,a.state)
 returning id into q.address_id;
 else
 select * into strict a from public.customer_addresses where id=q.address_id and customer_id=customer and service_area_id=z.id and pin=q.delivery_pincode for share;
 if (a.latitude is not null and (a.latitude<>round(q.delivery_latitude::numeric,6) or a.longitude<>round(q.delivery_longitude::numeric,6)))
 or a.updated_at is distinct from (quote->>'address_version')::timestamptz then raise exception 'Address changed'; end if;
 end if;
 for item in select * from jsonb_populate_recordset(null::public.order_items,lines) order by variant_id loop
 if item.quantity not between 1 and 99 or item.unit_price_paise<=0 then raise exception 'Invalid line'; end if;
 update public.product_variants set available_quantity_grams=available_quantity_grams-item.quantity*item.gross_grams
 where id=item.variant_id and product_id=item.product_id and active and grams=item.gross_grams and (available_from is null or available_from<=q.delivery_date)
 and available_quantity_grams>=item.quantity*item.gross_grams;
 if not found then raise exception 'Insufficient inventory'; end if;
 subtotal:=subtotal+item.quantity*item.unit_price_paise;
 end loop;
 if subtotal<=0 or subtotal<minimum_input or subtotal is distinct from q.subtotal_paise then raise exception 'Invalid subtotal'; end if;
 if coupon is not null then
 update public.coupons set redeemed_count=redeemed_count+1 where id=coupon and active
 and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>=now())
 and (max_redemptions is null or redeemed_count<max_redemptions) and minimum_order_paise<=subtotal
 returning * into strict c;
 discount:=case when c.discount_percent>0 then round(subtotal::numeric*c.discount_percent/100) else least(subtotal,coalesce(c.discount_paise,0)) end;
 end if;
 fee:=case when subtotal-discount>=free_input then 0 else z.delivery_fee_paise end;
 if discount is distinct from q.discount_paise or fee is distinct from q.delivery_fee_paise or subtotal-discount+fee is distinct from q.total_paise then raise exception 'Total changed'; end if;
 insert into public.orders(reference,customer_id,address_id,service_area_id,delivery_date,delivery_window,delivery_latitude,delivery_longitude,delivery_pincode,delivery_address_snapshot,status,payment_status,subtotal_paise,discount_paise,delivery_fee_paise,total_paise,idempotency_key)
 values(q.reference,customer,q.address_id,z.id,q.delivery_date,q.delivery_window,q.delivery_latitude,q.delivery_longitude,q.delivery_pincode,q.delivery_address_snapshot,'confirmed','pending',subtotal,discount,fee,q.total_paise,q.idempotency_key) returning id into q.id;
 insert into public.order_items(order_id,product_id,variant_id,preparation,gross_grams,unit_price_paise,quantity)
 select q.id,i.product_id,i.variant_id,i.preparation,i.gross_grams,i.unit_price_paise,i.quantity from jsonb_populate_recordset(null::public.order_items,lines) i;
 insert into public.order_status_history(order_id,to_status,actor_id,note) values(q.id,'confirmed',customer,'COD checkout');
 insert into public.capacity_reservations(service_area_id,delivery_date,order_id) values(z.id,q.delivery_date,q.id);
 insert into public.payments(order_id,provider,amount_paise,status) values(q.id,'cod',q.total_paise,'pending');
 if coupon is not null then insert into public.coupon_redemptions(coupon_id,customer_id,order_id) values(coupon,customer,q.id); end if;
 return jsonb_build_object('id',q.id,'replayed',false);
end $$;

revoke execute on function public.checkout_cod from public,anon,authenticated;
grant execute on function public.checkout_cod to service_role;

commit;
