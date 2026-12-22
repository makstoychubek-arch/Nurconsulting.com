-- Разгрузка базы (22 декабря 2026). НЕ ПРИМЕНЕНО: ждёт слова владельца.
-- Замер за 3 часа: dash-snapshot-10m в среднем 17 с (до 47 с), dash-fin-daily-10m 7 с, dash-snapshot-months-1h 23 с. Все стартуют в одну минуту,
-- и в это время быстрые запросы сайта (0,1 с) растягиваются до 4–5 с.
-- Снимки fin и fin_m0..2 больше не нужны: сайт складывает финансы из dash_fin_daily одним маленьким запросом. Остаются снимки заказов и выкупов (ob, ob3).
create or replace function public.dash_snapshot_refresh(p_cabinet uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare
    c record; n integer := 0;
    y date := ((now() at time zone 'Asia/Bishkek')::date) - 1; f date := ((now() at time zone 'Asia/Bishkek')::date) - 28;
begin
    for c in select id, coalesce(wb_token_set, false) wb, coalesce(ozon_api_key_set, false) oz from public.cabinets where (p_cabinet is null or id = p_cabinet) loop
        begin
            insert into public.dash_snapshots (cabinet_id, kind, d_from, d_to, payload, updated_at)
            values (c.id, 'ob', f, y, jsonb_build_object(
                'wb', case when c.wb then public.dash_snap_by_day(public.rnp_orders_daily(c.id, f, y)) else '[]'::jsonb end,
                'oz', case when c.oz then public.dash_snap_by_day(public.ozon_orders_daily(c.id, f, y)) else '[]'::jsonb end), now())
            on conflict (cabinet_id, kind) do update set d_from = excluded.d_from, d_to = excluded.d_to, payload = excluded.payload, updated_at = now();
            n := n + 1;
        exception when others then
            raise warning 'dash_snapshot_refresh % : %', c.id, sqlerrm;
        end;
    end loop;
    return n;
end $$;
revoke all on function public.dash_snapshot_refresh(uuid) from public, anon, authenticated;

create or replace function public.dash_snapshot_months(p_cabinet uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare
    c record; n integer := 0;
    y date := ((now() at time zone 'Asia/Bishkek')::date) - 1;
    m2 date := (date_trunc('month', now() at time zone 'Asia/Bishkek') - interval '2 month')::date;
begin
    for c in select id, coalesce(wb_token_set, false) wb, coalesce(ozon_api_key_set, false) oz from public.cabinets where (p_cabinet is null or id = p_cabinet) loop
        begin
            insert into public.dash_snapshots (cabinet_id, kind, d_from, d_to, payload, updated_at)
            values (c.id, 'ob3', m2, y, jsonb_build_object(
                'wb', case when c.wb then public.dash_snap_by_day(public.rnp_orders_daily(c.id, m2, y)) else '[]'::jsonb end,
                'oz', case when c.oz then public.dash_snap_by_day(public.ozon_orders_daily(c.id, m2, y)) else '[]'::jsonb end), now())
            on conflict (cabinet_id, kind) do update set d_from = excluded.d_from, d_to = excluded.d_to, payload = excluded.payload, updated_at = now();
            n := n + 1;
        exception when others then
            raise warning 'dash_snapshot_months % : %', c.id, sqlerrm;
        end;
    end loop;
    return n;
end $$;
revoke all on function public.dash_snapshot_months(uuid) from public, anon, authenticated;

drop function if exists public.dash_snapshot_fin_row(public.cabinets, text, date, date);
-- старые снимки финансов: копия цифр, которые лежат в dash_fin_daily; без обновления они показывали бы прошлое
delete from public.dash_snapshots where kind like 'fin%';

-- разные минуты, чтобы тяжёлые задания не шли одновременно (cron.schedule с тем же именем меняет расписание)
select cron.schedule('dash-snapshot-10m', '4,34 * * * *', $cron$select public.dash_snapshot_refresh()$cron$);
select cron.schedule('dash-snapshot-months-1h', '17 1,7,13,19 * * *', $cron$select public.dash_snapshot_months()$cron$);
select cron.schedule('dash-fin-daily-10m', '8,28,48 * * * *', $cron$select public.dash_fin_daily_refresh(((now() at time zone 'Asia/Bishkek')::date) - 2, (now() at time zone 'Asia/Bishkek')::date)$cron$);
select cron.schedule('dash-daily-recent', '11,26,41,56 * * * *', $cron$select public.dash_daily_refresh(((now() at time zone 'Asia/Bishkek')::date - 2), ((now() at time zone 'Asia/Bishkek')::date + 1), null)$cron$);
