-- Configure the Vault secrets rojfresh_app_origin and
-- rojfresh_order_deletion_cron_secret, and the matching server environment
-- variable ORDER_DELETION_CRON_SECRET, before enabling background processing.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
select cron.schedule('rojfresh-order-deletion','* * * * *', $job$
 select net.http_post(
   url := (select decrypted_secret from vault.decrypted_secrets where name='rojfresh_app_origin') || '/api/internal/order-deletion',
   headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' ||
     (select decrypted_secret from vault.decrypted_secrets where name='rojfresh_order_deletion_cron_secret')),
   body := '{}'::jsonb
 ) where exists(select 1 from vault.decrypted_secrets where name='rojfresh_app_origin')
   and exists(select 1 from vault.decrypted_secrets where name='rojfresh_order_deletion_cron_secret');
$job$);
