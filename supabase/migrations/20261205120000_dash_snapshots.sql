-- Готовые цифры дашборда на сервере («как фото», владелец, 5 декабря 2026): первый заход на новом устройстве или после очистки памяти
-- показывает их сразу, одним маленьким запросом, а свежие считаются следом. Обновляются раз в 10 минут (pg_cron), период 28 дней по вчерашний (Бишкек).
create table if not exists public.dash_snapshots (
    cabinet_id uuid not null,
    kind text not null,
    d_from date not null,
    d_to date not null,
    payload jsonb not null,
    updated_at timestamptz not null default now(),
    primary key (cabinet_id, kind)
);
alter table public.dash_snapshots enable row level security;
drop policy if exists dash_snapshots_read on public.dash_snapshots;
-- читают те, у кого есть доступ к данным кабинета (роль «А/Б-менеджер» сюда не входит)
create policy dash_snapshots_read on public.dash_snapshots for select using (cabinet_id in (select public.current_user_view_cabinet_ids()));
revoke all on public.dash_snapshots from anon, authenticated;
grant select on public.dash_snapshots to authenticated;

-- Суммы по дням одной строкой на день (в сыром виде функции отдают строки по артикулам, это сотни килобайт)
create or replace function public.dash_snap_by_day(p jsonb) returns jsonb language sql immutable as $$
    select coalesce(jsonb_agg(jsonb_build_object('order_date', t.d, 'orders_count', t.o, 'sales_count', t.s) order by t.d), '[]'::jsonb)
    from (select left(e->>'order_date', 10) d, sum(coalesce((e->>'orders_count')::numeric, 0)) o, sum(coalesce((e->>'sales_count')::numeric, 0)) s
          from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) e group by 1) t
$$;

create or replace function public.dash_snapshot_refresh(p_cabinet uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare
    c record; n integer := 0;
    y date := ((now() at time zone 'Asia/Bishkek')::date) - 1; f date := ((now() at time zone 'Asia/Bishkek')::date) - 28;
    opt jsonb; tax numeric; oz jsonb; ozrows jsonb;
begin
    for c in select id, coalesce(wb_token_set, false) wb, coalesce(ozon_api_key_set, false) oz from public.cabinets where (p_cabinet is null or id = p_cabinet) loop
        begin
            insert into public.dash_snapshots (cabinet_id, kind, d_from, d_to, payload, updated_at)
            values (c.id, 'ob', f, y, jsonb_build_object(
                'wb', case when c.wb then public.dash_snap_by_day(public.rnp_orders_daily(c.id, f, y)) else '[]'::jsonb end,
                'oz', case when c.oz then public.dash_snap_by_day(public.ozon_orders_daily(c.id, f, y)) else '[]'::jsonb end), now())
            on conflict (cabinet_id, kind) do update set d_from = excluded.d_from, d_to = excluded.d_to, payload = excluded.payload, updated_at = now();

            select options into opt from public.rnp_settings where cabinet_id::text = c.id::text limit 1;
            tax := case when coalesce((opt->>'taxOn')::boolean, false) then least(60, greatest(0, coalesce((opt->>'taxPct')::numeric, 0))) else 0 end;
            ozrows := case when c.oz then coalesce(public.ozon_finance_daily(c.id, f, y), '[]'::jsonb) else '[]'::jsonb end;
            -- Ozon: одна строка с суммами за период и отдельно чистые продажи по артикулам (для себестоимости)
            oz := case when jsonb_array_length(ozrows) = 0 then '[]'::jsonb else (select jsonb_build_array(jsonb_build_object(
                'realization', sum(coalesce((e->>'realization')::numeric, 0)), 'to_transfer', sum(coalesce((e->>'to_transfer')::numeric, 0)),
                'delivery_sum', sum(coalesce((e->>'delivery_sum')::numeric, 0)), 'storage_sum', sum(coalesce((e->>'storage_sum')::numeric, 0)),
                'penalty_sum', sum(coalesce((e->>'penalty_sum')::numeric, 0)), 'deduction_sum', sum(coalesce((e->>'deduction_sum')::numeric, 0)),
                'ad_charged', sum(coalesce((e->>'ad_charged')::numeric, 0)))) from jsonb_array_elements(ozrows) e) end;
            insert into public.dash_snapshots (cabinet_id, kind, d_from, d_to, payload, updated_at)
            values (c.id, 'fin', f, y, jsonb_build_object(
                'taxPct', tax,
                'tot', case when c.wb then coalesce((select jsonb_agg(to_jsonb(t)) from public.rnp_cabinet_totals(c.id, f, y, null) t), '[]'::jsonb) else null end,
                'split', case when c.wb then coalesce((select jsonb_agg(to_jsonb(t)) from public.rnp_cabinet_fin_split(c.id, f, y, null) t), '[]'::jsonb) else '[]'::jsonb end,
                'arts', case when c.wb then coalesce((select jsonb_agg(jsonb_build_object('nm_id', a.nm_id, 'cost_price', a.cost_price, 'other_costs', a.other_costs, 'other_costs_unit', a.other_costs_unit)) from public.rnp_articles a where a.cabinet_id::text = c.id::text), '[]'::jsonb) else '[]'::jsonb end,
                'sales', case when c.wb then coalesce((select jsonb_agg(jsonb_build_object('nm_id', s.nm_id, 'sales_count', s.net, 'returns_count', 0)) from (select d.nm_id, sum(greatest(0, coalesce(d.sales_count, 0) - coalesce(d.returns_count, 0))) net from public.rnp_daily_data d where d.cabinet_id::text = c.id::text and d.date between f and y group by d.nm_id) s), '[]'::jsonb) else '[]'::jsonb end,
                'ozfin', case when c.oz then oz else null end,
                'ozsales', coalesce((select jsonb_agg(jsonb_build_object('nm_id', q.nm, 'sales_count', q.net, 'returns_count', 0)) from (select e->>'nm_id' nm, sum(greatest(0, coalesce((e->>'sales_count')::numeric, 0) - coalesce((e->>'returns_count')::numeric, 0))) net from jsonb_array_elements(ozrows) e group by 1) q), '[]'::jsonb),
                'ozarts', case when c.oz then coalesce(public.ozon_rnp_articles(c.id), '[]'::jsonb) else '[]'::jsonb end), now())
            on conflict (cabinet_id, kind) do update set d_from = excluded.d_from, d_to = excluded.d_to, payload = excluded.payload, updated_at = now();
            n := n + 1;
        exception when others then
            raise warning 'dash_snapshot_refresh % : %', c.id, sqlerrm;
        end;
    end loop;
    return n;
end $$;
revoke all on function public.dash_snapshot_refresh(uuid) from public, anon, authenticated;

select cron.unschedule('dash-snapshot-10m') where exists (select 1 from cron.job where jobname = 'dash-snapshot-10m');
select cron.schedule('dash-snapshot-10m', '*/10 * * * *', $cron$select public.dash_snapshot_refresh()$cron$);
