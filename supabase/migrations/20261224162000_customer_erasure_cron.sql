-- Configure the two Vault secrets described in the deployment guide before enabling traffic.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
select cron.schedule('rojfresh-customer-erasure','*/5 * * * *', $job$
 select net.http_post(
   url := (select decrypted_secret from vault.decrypted_secrets where name='rojfresh_app_origin') || '/api/internal/customer-erasure',
   headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' ||
     (select decrypted_secret from vault.decrypted_secrets where name='rojfresh_erasure_cron_secret')),
   body := '{}'::jsonb
 ) where exists(select 1 from vault.decrypted_secrets where name='rojfresh_app_origin')
   and exists(select 1 from vault.decrypted_secrets where name='rojfresh_erasure_cron_secret');
$job$);
