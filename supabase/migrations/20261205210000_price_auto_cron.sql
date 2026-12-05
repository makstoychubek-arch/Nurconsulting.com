-- Автоцена: раз в сутки в 09:03 по Бишкеку (03:03 UTC) считаем план (тестовый режим, в WB ничего не отправляем).
select cron.unschedule('price-auto-tick-daily') where exists (select 1 from cron.job where jobname = 'price-auto-tick-daily');
select cron.schedule('price-auto-tick-daily', '3 3 * * *', $cron$
    select net.http_post(url := 'https://fiukyfyhotctvfdidktx.supabase.co/functions/v1/price-auto-tick',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key' limit 1)),
        body := '{}'::jsonb, timeout_milliseconds := 120000);
$cron$);
