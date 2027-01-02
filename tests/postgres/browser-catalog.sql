-- Only for a fresh disposable local database after application migrations.
-- Call with psql -v ON_ERROR_STOP=1 -f tests/postgres/browser-catalog.sql.
begin;
do $$
begin
  if inet_client_addr() is not null and inet_client_addr() not in ('127.0.0.1'::inet, '::1'::inet)
    or exists(select from public.products)
    or exists(select from public.service_areas)
    or exists(select from auth.users)
  then raise exception 'Expected an empty disposable loopback project'; end if;
end $$;

insert into public.service_areas(name,pin,coverage,coverage_mode,boundary,boundary_geometry)
values ('Sodepur','700109','full','full','{"supportedPins":["700109"]}',
  '{"type":"Polygon","coordinates":[[[88.36,22.67],[88.40,22.67],[88.40,22.71],[88.36,22.71],[88.36,22.67]]]}');
insert into public.categories(slug,name,active)
values ('daily-essentials','{"en":"Daily Essentials"}',true),
       ('bengali-special','{"en":"Bengali Special"}',true);
insert into public.products(category_id,sku,slug,name,featured,best_seller,new_arrival,regular_price_paise,active)
select c.id,upper(f.slug),f.slug,jsonb_build_object('en',f.en,'bn',f.bn),true,true,true,50000,true
from (values ('pabda','Pabda','পাবদা'),('catla','Catla','কাতলা'),
             ('rohu','Rohu','রুই'),('hilsa','Hilsa','ইলিশ')) f(slug,en,bn)
join public.categories c on c.slug=case when f.slug in ('pabda','hilsa') then 'bengali-special' else 'daily-essentials' end;
insert into public.product_variants(product_id,grams,purchase_price_paise,selling_price_paise,available_quantity_grams,active)
select id,g,20000,50000,20000,true from public.products cross join unnest(array[500,1000]) g;
insert into public.daily_prices(product_id,effective_date,selling_price_paise,purchase_price_paise)
select id,public.business_date(),50000,20000 from public.products;
insert into public.product_preparation_options(product_id,preparation_option_id)
select p.id,o.id from public.products p cross join public.preparation_options o where o.code in ('whole','curry_cut');
commit;
