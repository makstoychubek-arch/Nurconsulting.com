-- «Замороженные деньги» (ТЗ владельца, 16 декабря 2026, функция 2 из 6): остаток × себестоимость по артикулам без продаж 30 / 60 / 90+ дней.
-- wb_stocks хранит только сегодняшний срез, поэтому раз в сутки пишем снимок в stock_daily (по нему считаем дни, когда товар был в наличии).
create table if not exists public.stock_daily (
    cabinet_id uuid not null,
    day date not null,
    mp text not null,            -- 'wb' | 'ozon'
    item text not null,          -- nm_id (WB) или offer_id (Ozon)
    size text not null default '',
    qty integer not null default 0,
    primary key (cabinet_id, day, mp, item, size)
);
create index if not exists stock_daily_cab_day on public.stock_daily (cabinet_id, day);
alter table public.stock_daily enable row level security;
drop policy if exists stock_daily_read on public.stock_daily;
create policy stock_daily_read on public.stock_daily for select using (cabinet_id in (select public.current_user_view_cabinet_ids()));

create or replace function public.stock_daily_snapshot()
returns integer language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Bishkek')::date; n integer := 0; k integer;
begin
    insert into stock_daily (cabinet_id, day, mp, item, size, qty)
    select cabinet_id, d, 'wb', nm_id::text, coalesce(tech_size, ''), sum(coalesce(quantity, 0))::int
    from wb_stocks where nm_id is not null group by cabinet_id, nm_id, coalesce(tech_size, '')
    on conflict (cabinet_id, day, mp, item, size) do update set qty = excluded.qty;
    get diagnostics k = row_count; n := n + k;
    insert into stock_daily (cabinet_id, day, mp, item, size, qty)
    select cabinet_id, d, 'ozon', offer_id, '', sum(coalesce(present, 0))::int
    from ozon_stocks where offer_id is not null group by cabinet_id, offer_id
    on conflict (cabinet_id, day, mp, item, size) do update set qty = excluded.qty;
    get diagnostics k = row_count; n := n + k;
    delete from stock_daily where day < d - 120;
    return n;
end $$;
revoke all on function public.stock_daily_snapshot() from public, anon, authenticated;
grant execute on function public.stock_daily_snapshot() to service_role;

-- Замороженные деньги по артикулам WB. Заморожено = остаток × себестоимость (cost_price). Дней запаса = остаток / (продажи за 30 дней / дней в наличии за 30 дней).
-- Дни до начала снимков считаем «в наличии» (история копится вперёд). Новинки младше 30 дней не выводим.
create or replace function public.frozen_money(p_cabinet uuid)
returns table (nm_id bigint, name text, qty integer, cost numeric, has_cost boolean, frozen numeric, last_sale date, days_idle integer,
               sold30 integer, days_in_stock30 integer, stock_days numeric, bucket text, sizes jsonb, hist_days integer)
language sql stable security invoker set search_path = public as $$
    with t as (select (now() at time zone 'Asia/Bishkek')::date as d),
    st as materialized (
        select s.nm_id, sum(coalesce(s.quantity, 0))::int as qty,
               jsonb_agg(jsonb_build_object('size', coalesce(nullif(s.tech_size, ''), '—'), 'qty', coalesce(s.quantity, 0))) as sizes
        from (select nm_id, tech_size, sum(quantity) as quantity from wb_stocks where cabinet_id = p_cabinet and nm_id is not null group by nm_id, tech_size) s
        group by s.nm_id
    ),
    hist as materialized (select count(distinct day)::int as n from stock_daily, t where cabinet_id = p_cabinet and mp = 'wb' and day > t.d - 30),
    seen as materialized (select item::bigint as nm, count(distinct day)::int as n from stock_daily, t where cabinet_id = p_cabinet and mp = 'wb' and day > t.d - 30 and qty > 0 group by item),
    sl as materialized (
        select r.nm_id, max(r.date) filter (where r.sales_count > 0) as last_sale,
               coalesce(sum(r.sales_count) filter (where r.date > t.d - 30), 0)::int as sold30
        from rnp_daily_data r, t where r.cabinet_id = p_cabinet::text group by r.nm_id
    )
    select st.nm_id, a.name, st.qty, coalesce(nullif(a.cost_price::text, '')::numeric, 0) as cost,
           coalesce(nullif(a.cost_price::text, '')::numeric, 0) > 0 as has_cost,
           st.qty * coalesce(nullif(a.cost_price::text, '')::numeric, 0) as frozen,
           sl.last_sale, case when sl.last_sale is null then null else (t.d - sl.last_sale)::int end as days_idle,
           coalesce(sl.sold30, 0), (coalesce(seen.n, 0) + greatest(0, 30 - hist.n))::int as days_in_stock30,
           case when coalesce(sl.sold30, 0) > 0 then round(st.qty / (sl.sold30::numeric / nullif(coalesce(seen.n, 0) + greatest(0, 30 - hist.n), 0)), 1) end as stock_days,
           case when sl.last_sale is null or t.d - sl.last_sale >= 90 then '90+' when t.d - sl.last_sale >= 60 then '60' when t.d - sl.last_sale >= 30 then '30' else 'ok' end as bucket,
           st.sizes, hist.n
    from st cross join t cross join hist
    join rnp_articles a on a.cabinet_id = p_cabinet::text and a.nm_id = st.nm_id
    left join sl on sl.nm_id = st.nm_id
    left join seen on seen.nm = st.nm_id
    where st.qty > 0 and a.created_at <= now() - interval '30 days'
    order by 6 desc;
$$;
revoke all on function public.frozen_money(uuid) from public, anon;
grant execute on function public.frozen_money(uuid) to authenticated, service_role;

select cron.unschedule('stock-daily-snapshot') where exists (select 1 from cron.job where jobname = 'stock-daily-snapshot');
select cron.schedule('stock-daily-snapshot', '50 17 * * *', $cron$select public.stock_daily_snapshot()$cron$);
select public.stock_daily_snapshot();
