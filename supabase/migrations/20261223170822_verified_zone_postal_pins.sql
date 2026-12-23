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
 if q.delivery_date <= (now() at time zone 'Asia/Kolkata')::date or q.delivery_latitude is null or q.delivery_longitude is null
 or zone_limit is null or day_limit is null or minimum_input is null then raise exception 'Invalid delivery'; end if;
 perform pg_advisory_xact_lock(71821,q.delivery_date-date '2000-01-01');
 if (select count(*) filter(where service_area_id=z.id)>=zone_limit or (day_limit>0 and count(*)>=day_limit)
 from public.orders where delivery_date=q.delivery_date and status<>'cancelled') then raise exception 'Slot full'; end if;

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
