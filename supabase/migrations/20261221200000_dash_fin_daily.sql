-- Дашборд: готовые цифры по дням («день закрылся, цифры сохранены», владелец, 21 декабря 2026).
-- Одна строка на кабинет и день: сырые слагаемые финансов WB и Ozon и себестоимость дня. Любой период дашборд собирает
-- простым сложением строк (один маленький запрос), без пересчёта тяжёлых функций. Налог берётся из настроек при показе.
-- Дни старше 14 суток замораживаются (WB дописывает отчёт задним числом примерно две недели) и больше не пересчитываются.
create table if not exists public.dash_fin_daily (
    cabinet_id uuid not null,
    d date not null,
    wb jsonb,              -- {tot: строка rnp_cabinet_totals за день, adv: ded_adv}, null если WB не подключён
    oz jsonb,              -- сумма строк ozon_finance_daily за день, null если Ozon не подключён
    cost_wb numeric not null default 0,
    cost_oz numeric not null default 0,
    frozen boolean not null default false,
    updated_at timestamptz not null default now(),
    primary key (cabinet_id, d)
);
alter table public.dash_fin_daily enable row level security;
drop policy if exists dash_fin_daily_read on public.dash_fin_daily;
create policy dash_fin_daily_read on public.dash_fin_daily for select using (cabinet_id in (select public.current_user_view_cabinet_ids()));
revoke all on public.dash_fin_daily from anon, authenticated;
grant select on public.dash_fin_daily to authenticated;

create or replace function public.dash_fin_daily_refresh(p_from date, p_to date, p_cabinet uuid default null, p_force boolean default false) returns integer
language plpgsql security definer set search_path = public as $$
declare
    c record; n integer := 0; today date := (now() at time zone 'Asia/Bishkek')::date;
    ozrows jsonb; ozarts jsonb;
begin
    for c in select id, coalesce(wb_token_set, false) wb, coalesce(ozon_api_key_set, false) oz from public.cabinets where (p_cabinet is null or id = p_cabinet) loop
        begin
            ozrows := case when c.oz then coalesce(public.ozon_finance_daily(c.id, p_from, p_to), '[]'::jsonb) else '[]'::jsonb end;
            ozarts := case when c.oz then coalesce(public.ozon_rnp_articles(c.id), '[]'::jsonb) else '[]'::jsonb end;
            with days as (
                select g::date d from generate_series(p_from, p_to, interval '1 day') g
                where p_force or not exists (select 1 from public.dash_fin_daily x where x.cabinet_id = c.id and x.d = g::date and x.frozen)
            ),
            tot as (select to_jsonb(t) j, (t.d)::date d from public.rnp_cabinet_totals(c.id, p_from, p_to, null) t where c.wb),
            spl as (select (t.d)::date d, sum(coalesce(t.ded_adv, 0)) adv from public.rnp_cabinet_fin_split(c.id, p_from, p_to, null) t where c.wb group by 1),
            wcost as (
                select d.date d, sum(greatest(0, coalesce(d.sales_count, 0) - coalesce(d.returns_count, 0)) * (coalesce(a.cost_price, 0) + coalesce(a.other_costs_unit, a.other_costs, 0))) v
                from public.rnp_daily_data d join public.rnp_articles a on a.cabinet_id::text = d.cabinet_id::text and a.nm_id = d.nm_id
                where c.wb and d.cabinet_id::text = c.id::text and d.date between p_from and p_to group by d.date
            ),
            oa as (
                select (e->>'nm_id') nm, coalesce(nullif(e->>'other_costs_unit', '')::numeric, nullif(e->>'other_costs', '')::numeric, 0) + coalesce((e->>'cost_price')::numeric, 0) u
                from jsonb_array_elements(ozarts) e
            ),
            oz as (
                select left(e->>'date', 10)::date d,
                    jsonb_build_object('realization', sum(coalesce((e->>'realization')::numeric, 0)), 'to_transfer', sum(coalesce((e->>'to_transfer')::numeric, 0)),
                        'delivery_sum', sum(coalesce((e->>'delivery_sum')::numeric, 0)), 'storage_sum', sum(coalesce((e->>'storage_sum')::numeric, 0)),
                        'penalty_sum', sum(coalesce((e->>'penalty_sum')::numeric, 0)), 'deduction_sum', sum(coalesce((e->>'deduction_sum')::numeric, 0)),
                        'ad_charged', sum(coalesce((e->>'ad_charged')::numeric, 0))) j,
                    sum(greatest(0, coalesce((e->>'sales_count')::numeric, 0) - coalesce((e->>'returns_count')::numeric, 0)) * coalesce(oa.u, 0)) cost
                from jsonb_array_elements(ozrows) e left join oa on oa.nm = e->>'nm_id' group by 1
            )
            insert into public.dash_fin_daily (cabinet_id, d, wb, oz, cost_wb, cost_oz, frozen, updated_at)
            select c.id, days.d,
                case when c.wb then jsonb_build_object('tot', coalesce(tot.j, '{}'::jsonb), 'adv', coalesce(spl.adv, 0)) end,
                case when c.oz then coalesce(oz.j, '{}'::jsonb) end,
                coalesce(wcost.v, 0), coalesce(oz.cost, 0), days.d < today - 14, now()
            from days left join tot on tot.d = days.d left join spl on spl.d = days.d left join wcost on wcost.d = days.d left join oz on oz.d = days.d
            on conflict (cabinet_id, d) do update set wb = excluded.wb, oz = excluded.oz, cost_wb = excluded.cost_wb, cost_oz = excluded.cost_oz, frozen = excluded.frozen, updated_at = now();
            n := n + 1;
        exception when others then
            raise warning 'dash_fin_daily_refresh % : %', c.id, sqlerrm;
        end;
    end loop;
    return n;
end $$;
revoke all on function public.dash_fin_daily_refresh(date, date, uuid, boolean) from public, anon, authenticated;

-- каждые 10 минут: сегодня и два прошлых дня; ночью (03:30 Бишкек): последние 16 суток, старше 14 замораживаются
select cron.unschedule('dash-fin-daily-10m') where exists (select 1 from cron.job where jobname = 'dash-fin-daily-10m');
select cron.schedule('dash-fin-daily-10m', '*/10 * * * *', $cron$select public.dash_fin_daily_refresh(((now() at time zone 'Asia/Bishkek')::date) - 2, (now() at time zone 'Asia/Bishkek')::date)$cron$);
select cron.unschedule('dash-fin-daily-night') where exists (select 1 from cron.job where jobname = 'dash-fin-daily-night');
select cron.schedule('dash-fin-daily-night', '30 21 * * *', $cron$select public.dash_fin_daily_refresh(((now() at time zone 'Asia/Bishkek')::date) - 16, (now() at time zone 'Asia/Bishkek')::date)$cron$);
