-- Пересборка дашборда за последние дни раз в 15 минут вместо 5: база не справлялась (таймауты, долгая загрузка РНП на телефоне).
do $$
declare j bigint;
begin
  select jobid into j from cron.job where jobname = 'dash-daily-recent';
  if j is not null then perform cron.alter_job(j, schedule := '*/15 * * * *'); end if;
end $$;
