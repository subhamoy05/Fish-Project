-- Server computes the catalog, preparation, locality and calendar quote.
-- A shared revision lock pins those inputs until the order commits.
create table public.checkout_version(singleton boolean primary key check(singleton), token uuid not null);
insert into public.checkout_version values(true,gen_random_uuid());
alter table public.checkout_version enable row level security;
revoke all on public.checkout_version from public,anon,authenticated;
grant select,update on public.checkout_version to service_role;
create function public.bump_checkout_version() returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 update public.checkout_version set token=gen_random_uuid() where singleton;
 return null;
end $$;
do $$
declare t text;
begin
 foreach t in array array['products','categories','preparation_options','product_preparation_options','daily_prices','daily_inventory','service_areas','business_settings'] loop
 execute format('create trigger checkout_change after insert or update or delete on public.%I for each statement execute function public.bump_checkout_version()',t);
 end loop;
end $$;
create trigger checkout_change after insert or delete or update of grams,product_id,active,selling_price_paise,available_from on public.product_variants
for each statement execute function public.bump_checkout_version();

create function public.checkout_revision() returns uuid language sql security invoker set search_path=pg_catalog,public as $$
 select token from public.checkout_version where singleton
$$;

create function public.checkout_cod(customer uuid,expected_revision uuid,quote jsonb,lines jsonb,new_address jsonb,coupon uuid,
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
 select * into strict z from public.service_areas where id=q.service_area_id and active and pin=q.delivery_pincode;
 if q.delivery_date <= (now() at time zone 'Asia/Kolkata')::date or q.delivery_latitude is null or q.delivery_longitude is null
 or zone_limit is null or day_limit is null or minimum_input is null then raise exception 'Invalid delivery'; end if;
 perform pg_advisory_xact_lock(71821,q.delivery_date-date '2000-01-01');
 if (select count(*) filter(where service_area_id=z.id)>=zone_limit or (day_limit>0 and count(*)>=day_limit)
 from public.orders where delivery_date=q.delivery_date and status<>'cancelled') then raise exception 'Slot full'; end if;

 if q.address_id is null then
 a:=jsonb_populate_record(null::public.customer_addresses,new_address);
 if nullif(trim(a.address_line),'') is null then raise exception 'Address required'; end if;
 insert into public.customer_addresses(customer_id,label,address_line,locality,pin,service_area_id,latitude,longitude,gps_accuracy,confirmed_locality_key,location_confirmed_at)
 values(customer,'Home',a.address_line,a.locality,z.pin,z.id,q.delivery_latitude,q.delivery_longitude,a.gps_accuracy,a.confirmed_locality_key,now())
 returning id into q.address_id;
 else
 select * into strict a from public.customer_addresses where id=q.address_id and customer_id=customer and service_area_id=z.id and pin=z.pin for share;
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
 values(q.reference,customer,q.address_id,z.id,q.delivery_date,q.delivery_window,q.delivery_latitude,q.delivery_longitude,z.pin,q.delivery_address_snapshot,'confirmed','pending',subtotal,discount,fee,q.total_paise,q.idempotency_key) returning id into q.id;
 insert into public.order_items(order_id,product_id,variant_id,preparation,gross_grams,unit_price_paise,quantity)
 select q.id,i.product_id,i.variant_id,i.preparation,i.gross_grams,i.unit_price_paise,i.quantity from jsonb_populate_recordset(null::public.order_items,lines) i;
 insert into public.order_status_history(order_id,to_status,actor_id,note) values(q.id,'confirmed',customer,'COD checkout');
 insert into public.capacity_reservations(service_area_id,delivery_date,order_id) values(z.id,q.delivery_date,q.id);
 insert into public.payments(order_id,provider,amount_paise,status) values(q.id,'cod',q.total_paise,'pending');
 if coupon is not null then insert into public.coupon_redemptions(coupon_id,customer_id,order_id) values(coupon,customer,q.id); end if;
 return jsonb_build_object('id',q.id,'replayed',false);
end $$;
revoke execute on function public.checkout_cod,public.checkout_revision,public.bump_checkout_version from public,anon,authenticated;
grant execute on function public.checkout_cod,public.checkout_revision to service_role;
-- Update future cancellation notification branding. Existing records remain unchanged.
CREATE OR REPLACE FUNCTION public.cancel_checkout(
  expected_status text, expected_payment text,
  p_order_id uuid,
  p_actor_id uuid,
  p_reason text,
  p_note text DEFAULT NULL,
  p_refund_status text DEFAULT 'none',
  p_refund_amount_paise integer DEFAULT 0,
  p_actor_role text DEFAULT 'customer',
  p_internal_admin_note text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_now timestamptz := now();
  v_item record;
  v_should_restore_stock boolean := false;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Order not found.', 'code', 404);
  END IF;

  IF v_order.status::text IS DISTINCT FROM expected_status OR v_order.payment_status::text IS DISTINCT FROM expected_payment THEN
    raise exception 'Order changed';
  END IF;
  IF v_order.status='delivered' OR (p_actor_role='customer' AND v_order.customer_id<>p_actor_id) THEN
    raise exception 'Cancellation denied';
  END IF;
  IF v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This order has already been cancelled.', 'code', 409);
  END IF;

  -- Only restore fresh sellable stock if preparation has NOT started
  v_should_restore_stock := v_order.status IN ('pending_payment', 'confirmed') AND v_order.stock_restored_at IS NULL;

  UPDATE public.orders
  SET
    previous_order_status = v_order.status,
    status = 'cancelled',
    cancelled_at = v_now,
    cancelled_by = p_actor_id,
    cancelled_by_role = COALESCE(p_actor_role, 'customer'),
    cancellation_reason = p_reason,
    cancellation_note = p_note,
    refund_status = COALESCE(p_refund_status, 'none'),
    refund_amount_paise = COALESCE(p_refund_amount_paise, 0),
    stock_restored_at = CASE WHEN v_should_restore_stock THEN v_now ELSE v_order.stock_restored_at END,
    updated_at = v_now
  WHERE id = p_order_id;

  INSERT INTO public.order_cancellations (
    order_id,
    customer_id,
    cancelled_by,
    cancelled_by_role,
    previous_status,
    cancellation_reason,
    customer_note,
    internal_admin_note,
    refund_amount_paise,
    idempotency_key,
    created_at
  ) VALUES (
    p_order_id,
    v_order.customer_id,
    p_actor_id,
    COALESCE(p_actor_role, 'customer'),
    v_order.status,
    p_reason,
    CASE WHEN p_actor_role = 'customer' THEN p_note ELSE NULL END,
    p_internal_admin_note,
    COALESCE(p_refund_amount_paise, 0),
    p_idempotency_key,
    v_now
  )
  ON CONFLICT (order_id) DO NOTHING;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, actor_id, note)
  VALUES (
    p_order_id,
    v_order.status,
    'cancelled',
    p_actor_id,
    CASE
      WHEN p_note IS NOT NULL AND length(trim(p_note)) > 0 THEN p_reason || ' — ' || trim(p_note)
      ELSE p_reason
    END
  );

  -- Release delivery capacity reservation if present
  UPDATE public.capacity_reservations
  SET released_at=v_now WHERE order_id=p_order_id and released_at is null;
  IF v_should_restore_stock THEN
    FOR v_item IN SELECT variant_id,sum(quantity*gross_grams) grams FROM public.order_items
      WHERE order_id=p_order_id GROUP BY variant_id ORDER BY variant_id LOOP
      UPDATE public.product_variants SET available_quantity_grams=available_quantity_grams+v_item.grams
      WHERE id=v_item.variant_id;
      IF NOT FOUND THEN raise exception 'Missing variant'; END IF;
    END LOOP;
  END IF;
  IF v_order.payment_status='paid' AND v_order.total_paise>0 THEN
    INSERT INTO public.refund_transactions(order_id,order_reference,payment_id,provider_payment_id,payment_gateway,refund_amount_paise,idempotency_key,processed_by)
    SELECT p_order_id,v_order.reference,p.id,p.provider_payment_id,coalesce(p.provider,'manual'),v_order.total_paise,'cancel:'||p_order_id,p_actor_id
    FROM (select 1) base LEFT JOIN LATERAL
      (select * from public.payments where order_id=p_order_id and status='paid' order by created_at desc limit 1) p ON true;
  END IF;
  INSERT INTO public.notifications(customer_id,channel,template,payload,status,sent_at)
  VALUES(v_order.customer_id,'web','order_cancelled',jsonb_build_object('title','Order cancelled','message','RojFresh order '||v_order.reference||' cancelled','order_id',p_order_id),'sent',v_now);

  RETURN jsonb_build_object(
    'ok', true,
    'order_id', p_order_id,
    'reference', v_order.reference,
    'previous_status', v_order.status,
    'stock_restored', v_should_restore_stock,
    'cancelled_at', v_now
  );
END;
$$;

revoke execute on function public.cancel_checkout from public,anon,authenticated;
grant execute on function public.cancel_checkout to service_role;
