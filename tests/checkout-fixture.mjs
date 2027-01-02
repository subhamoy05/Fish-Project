import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
const sql = (name) => readFileSync('supabase/migrations/' + name + '.sql', 'utf8')

export async function seedCheckout(exec) {
  await exec(
    `create role service_role;create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);`,
  )
  await exec(
    sql('202612110001_initial_schema')
      .split('create type public.app_role')
      .map((s, i) => (i ? 'create type public.app_role' + s.split('alter table public.profiles')[0] : ''))
      .join(''),
  )
  await exec(
    sql('202612140003_production_hardening')
      .split('create table if not exists public.coupons')[1]
      .split('alter table public.coupons')
      .map((s, i) => (i ? '' : 'create table if not exists public.coupons' + s))
      .join(''),
  )
  await exec(sql('202612190001_order_cancellation_system').split('-- Add configurable')[0])
  await exec(sql('202612190002_cancellation_refund_complete').split('-- 5.')[0])
  const pricing = sql('202612110002_catalog_auth_foundation')
  await exec(
    pricing.slice(
      pricing.indexOf('create table public.daily_prices'),
      pricing.indexOf('alter table public.daily_prices'),
    ),
  )
  await exec(`alter table customer_addresses add locality_id uuid,add receiver_name text,add receiver_phone text,add floor text;
 create unique index customer_addresses_one_default_idx on customer_addresses(customer_id) where is_default;
 alter table profiles add status text default 'active';
 alter table customer_addresses add gps_accuracy float,add confirmed_locality_key text,add location_confirmed_at timestamptz,
 add house_no text,add building text,add street text,add landmark text,add instructions text,add city text,add state text;
 alter table orders add delivery_address_snapshot jsonb,add delivery_latitude float,add delivery_longitude float,add delivery_pincode text;`)
  await exec(sql('20261221000200_checkout'))
  await exec(sql('20261223170822_verified_zone_postal_pins'))
  await exec(sql('20261223000200_legal_cancellation_refunds'))
  const catalog = sql('202612140006_catalog_inventory_combos')
  await exec(
    catalog.slice(
      catalog.indexOf('alter table public.daily_inventory'),
      catalog.indexOf('drop policy if exists "admins read stock movements"'),
    ),
  )
  await exec(sql('20270101000100_integrity'))
  const carts = sql('202612140007_customer_auth_account')
  await exec(carts.slice(carts.indexOf('create table if not exists public.cart_items'), carts.indexOf('drop policy if exists "customers manage own cart"')))
  await exec(sql('20270101000200_cart_capacity'))
  const [a, b, p, v, z, c] = Array.from({ length: 6 }, () => randomUUID())
  await exec(`insert into auth.users values('${a}'),('${b}');
 insert into products(id,sku,slug,name,active) values('${p}','test','test','{}',true);
 insert into product_variants(id,product_id,grams,active,available_quantity_grams,selling_price_paise) values('${v}','${p}',1000,true,5000,100);
 insert into service_areas(id,name,pin) values('${z}','isolated','123456');
 insert into coupons(id,code,active,max_redemptions,discount_paise) values('${c}','TEST',true,1,10)`)
  await exec(`update service_areas set boundary='{"supportedPins":["123456","654321"]}' where id='${z}'`)
  return { a, b, p, v, z, c }
}

export function checkoutFor(one, revision, { a, p, v, z }) {
  return (customer, key, qty = 4, extra = {}, coupon = null, limit = 50) =>
    one('select checkout_cod($1,$2,$3,$4,$5,$6,$7,100,$8,$9,0,null) result', [
      customer,
      revision,
      {
        customer_id: customer,
        reference: key,
        idempotency_key: key,
        service_area_id: z,
        delivery_date: '2099-01-02',
        delivery_window: '[2099-01-02 07:00,2099-01-02 11:00]',
        delivery_latitude: 22,
        delivery_longitude: 88,
        delivery_pincode: '123456',
        delivery_address_snapshot: { paymentMethod: 'cod' },
        status: 'confirmed',
        payment_status: 'pending',
        subtotal_paise: 100 * qty,
        discount_paise: coupon ? 10 : 0,
        delivery_fee_paise: 200,
        total_paise: 100 * qty + 200 - (coupon ? 10 : 0),
        ...extra,
      },
      [
        {
          product_id: p,
          variant_id: v,
          gross_grams: 1000,
          quantity: qty,
          preparation: {},
          unit_price_paise: 100,
        },
      ],
      { address_line: 'test', locality: 'test' },
      coupon,
      limit,
      'Test',
      customer === a ? '+910000000001' : '+910000000002',
    ])
}
