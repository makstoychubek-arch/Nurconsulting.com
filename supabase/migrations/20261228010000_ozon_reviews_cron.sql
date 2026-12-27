-- Автоответчик на отзывы Ozon (владелец, 28 декабря 2026): каждые 10 минут, функция ozon-reviews. Тумблер общий с WB («Агенты → Ответы на отзывы»).
select cron.schedule('ozon-reviews-10m', '7-59/10 * * * *', $$
    select net.http_post(url := 'https://fiukyfyhotctvfdidktx.supabase.co/functions/v1/ozon-reviews',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key' limit 1)),
        body := '{}'::jsonb, timeout_milliseconds := 150000);
$$);
