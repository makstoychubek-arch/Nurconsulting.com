-- «Данные за текущий и два прошлых месяца уже загружены» (владелец, 16 декабря 2026): к снимкам дашборда (dash_snapshots) добавляются
--   ob3     заказы и выкупы по дням с 1-го числа позапрошлого месяца по вчера (график любого периода внутри открывается сразу);
--   fin_m0  финансы за текущий месяц (1-е число по вчера), fin_m1 за прошлый месяц, fin_m2 за позапрошлый.
-- Обновляются раз в час (две главные 28-дневные строки ob и fin по-прежнему раз в 10 минут). Читать их можно так же, как прежние.
create or replace function public.dash_snapshot_fin_row(c public.cabinets, kind_ text, f date, y date) returns void
language plpgsql security definer set search_path = public as $$
declare opt jsonb; tax numeric; oz jsonb; ozrows jsonb; wb boolean := coalesce(c.wb_token_set, false); ozk boolean := coalesce(c.ozon_api_key_set, false);
begin
    select options into opt from public.rnp_settings where cabinet_id::text = c.id::text limit 1;
    tax := case when coalesce((opt->>'taxOn')::boolean, false) then least(60, greatest(0, coalesce((opt->>'taxPct')::numeric, 0))) else 0 end;
    ozrows := case when ozk then coalesce(public.ozon_finance_daily(c.id, f, y), '[]'::jsonb) else '[]'::jsonb end;
    oz := case when jsonb_array_length(ozrows) = 0 then '[]'::jsonb else (select jsonb_build_array(jsonb_build_object(
        'realization', sum(coalesce((e->>'realization')::numeric, 0)), 'to_transfer', sum(coalesce((e->>'to_transfer')::numeric, 0)),
        'delivery_sum', sum(coalesce((e->>'delivery_sum')::numeric, 0)), 'storage_sum', sum(coalesce((e->>'storage_sum')::numeric, 0)),
        'penalty_sum', sum(coalesce((e->>'penalty_sum')::numeric, 0)), 'deduction_sum', sum(coalesce((e->>'deduction_sum')::numeric, 0)),
        'ad_charged', sum(coalesce((e->>'ad_charged')::numeric, 0)))) from jsonb_array_elements(ozrows) e) end;
    insert into public.dash_snapshots (cabinet_id, kind, d_from, d_to, payload, updated_at)
    values (c.id, kind_, f, y, jsonb_build_object(
        'taxPct', tax,
        'tot', case when wb then coalesce((select jsonb_agg(to_jsonb(t)) from public.rnp_cabinet_totals(c.id, f, y, null) t), '[]'::jsonb) else null end,
        'split', case when wb then coalesce((select jsonb_agg(to_jsonb(t)) from public.rnp_cabinet_fin_split(c.id, f, y, null) t), '[]'::jsonb) else '[]'::jsonb end,
        'arts', case when wb then coalesce((select jsonb_agg(jsonb_build_object('nm_id', a.nm_id, 'cost_price', a.cost_price, 'other_costs', a.other_costs, 'other_costs_unit', a.other_costs_unit)) from public.rnp_articles a where a.cabinet_id::text = c.id::text), '[]'::jsonb) else '[]'::jsonb end,
        'sales', case when wb then coalesce((select jsonb_agg(jsonb_build_object('nm_id', s.nm_id, 'sales_count', s.net, 'returns_count', 0)) from (select d.nm_id, sum(greatest(0, coalesce(d.sales_count, 0) - coalesce(d.returns_count, 0))) net from public.rnp_daily_data d where d.cabinet_id::text = c.id::text and d.date between f and y group by d.nm_id) s), '[]'::jsonb) else '[]'::jsonb end,
        'ozfin', case when ozk then oz else null end,
        'ozsales', coalesce((select jsonb_agg(jsonb_build_object('nm_id', q.nm, 'sales_count', q.net, 'returns_count', 0)) from (select e->>'nm_id' nm, sum(greatest(0, coalesce((e->>'sales_count')::numeric, 0) - coalesce((e->>'returns_count')::numeric, 0))) net from jsonb_array_elements(ozrows) e group by 1) q), '[]'::jsonb),
        'ozarts', case when ozk then coalesce(public.ozon_rnp_articles(c.id), '[]'::jsonb) else '[]'::jsonb end), now())
    on conflict (cabinet_id, kind) do update set d_from = excluded.d_from, d_to = excluded.d_to, payload = excluded.payload, updated_at = now();
end $$;
revoke all on function public.dash_snapshot_fin_row(public.cabinets, text, date, date) from public, anon, authenticated;

create or replace function public.dash_snapshot_months(p_cabinet uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare
    c public.cabinets; n integer := 0;
    t date := (now() at time zone 'Asia/Bishkek')::date; y date := ((now() at time zone 'Asia/Bishkek')::date) - 1;
    m0 date := date_trunc('month', (now() at time zone 'Asia/Bishkek'))::date;
    m1 date; m2 date;
begin
    m1 := (m0 - interval '1 month')::date; m2 := (m0 - interval '2 month')::date;
    for c in select * from public.cabinets where (p_cabinet is null or id = p_cabinet) loop
        begin
            insert into public.dash_snapshots (cabinet_id, kind, d_from, d_to, payload, updated_at)
            values (c.id, 'ob3', m2, y, jsonb_build_object(
                'wb', case when coalesce(c.wb_token_set, false) then public.dash_snap_by_day(public.rnp_orders_daily(c.id, m2, y)) else '[]'::jsonb end,
                'oz', case when coalesce(c.ozon_api_key_set, false) then public.dash_snap_by_day(public.ozon_orders_daily(c.id, m2, y)) else '[]'::jsonb end), now())
            on conflict (cabinet_id, kind) do update set d_from = excluded.d_from, d_to = excluded.d_to, payload = excluded.payload, updated_at = now();
            if t > m0 then perform public.dash_snapshot_fin_row(c, 'fin_m0', m0, y); end if;
            perform public.dash_snapshot_fin_row(c, 'fin_m1', m1, (m0 - 1));
            perform public.dash_snapshot_fin_row(c, 'fin_m2', m2, (m1 - 1));
            n := n + 1;
        exception when others then
            raise warning 'dash_snapshot_months % : %', c.id, sqlerrm;
        end;
    end loop;
    return n;
end $$;
revoke all on function public.dash_snapshot_months(uuid) from public, anon, authenticated;

select cron.unschedule('dash-snapshot-months-1h') where exists (select 1 from cron.job where jobname = 'dash-snapshot-months-1h');
select cron.schedule('dash-snapshot-months-1h', '7 * * * *', $cron$select public.dash_snapshot_months()$cron$);
