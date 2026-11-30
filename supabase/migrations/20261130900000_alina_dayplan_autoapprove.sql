-- Владелец, 30 ноября 2026: «до 3 декабря согласуй сам». Каждую ночь в 00:05 МСК план дня согласуется автоматически на 1, 2 и 3 декабря, потом задача сама выключается.
select cron.unschedule('alina-dayplan-autoapprove') where exists (select 1 from cron.job where jobname = 'alina-dayplan-autoapprove');
select cron.schedule('alina-dayplan-autoapprove', '5 21 * * *', $job$
do $$
declare d text := to_char((now() at time zone 'Europe/Moscow'), 'DD.MM.YYYY');
begin
  if (now() at time zone 'Europe/Moscow')::date between date '2026-12-01' and date '2026-12-03' then
    insert into alina_settings(key, value) values ('dayPlan', jsonb_build_object('day', d, 'status', 'approved', 'approved_at', now(), 'approved_by', 'owner-auto'))
    on conflict (key) do update set value = excluded.value;
  elsif (now() at time zone 'Europe/Moscow')::date > date '2026-12-03' then
    perform cron.unschedule('alina-dayplan-autoapprove');
  end if;
end $$;
$job$);
