-- «Утечка → задача» (ТЗ владельца, 16 декабря 2026, функция 3 из 6): правила находят потери по артикулам и сами заводят задачи.
-- Правила (пороги на кабинет в leak_settings): выкуп упал, ДРР выше лимита, остатка меньше N дней, новый штраф. Одна проблема на артикул = одна открытая задача.
create table if not exists public.leak_settings (
    cabinet_id uuid primary key,
    buyout_drop numeric not null default 5,    -- п.п. падения выкупа (14 дней к предыдущим 14)
    drr_limit numeric not null default 25,     -- ДРР, % (реклама за 7 дней / заказы за 7 дней)
    stock_days numeric not null default 7,     -- дней запаса
    pen_min numeric not null default 300       -- сумма штрафа за 3 дня, сом
);
create table if not exists public.leak_tasks (
    id uuid primary key default gen_random_uuid(),
    cabinet_id uuid not null,
    kind text not null,                        -- buyout | drr | stock | penalty
    nm_id bigint not null,
    title text not null,
    detail text not null default '',
    loss numeric not null default 0,           -- оценка потерь, сом
    metric numeric,                            -- значение метрики при создании (по правилу)
    metric_done numeric,                       -- значение при закрытии
    metric_after numeric,                      -- значение через 7 дней после «готово»
    assignee text not null default '',
    due date not null default ((now() at time zone 'Asia/Bishkek')::date + 3),
    status text not null default 'new',        -- new | work | done
    created_at timestamptz not null default now(),
    done_at timestamptz
);
create unique index if not exists leak_tasks_open_uq on public.leak_tasks (cabinet_id, kind, nm_id) where status <> 'done';
create index if not exists leak_tasks_cab on public.leak_tasks (cabinet_id, status, created_at desc);
alter table public.leak_tasks enable row level security;
alter table public.leak_settings enable row level security;
drop policy if exists leak_tasks_read on public.leak_tasks;
create policy leak_tasks_read on public.leak_tasks for select using (cabinet_id in (select public.current_user_view_cabinet_ids()));
drop policy if exists leak_settings_read on public.leak_settings;
create policy leak_settings_read on public.leak_settings for select using (cabinet_id in (select public.current_user_view_cabinet_ids()));

-- Находки по кабинету (без записи): артикул, правило, потери, заголовок.
create or replace function public.leak_findings(p_cabinet uuid)
returns table (kind text, nm_id bigint, title text, detail text, loss numeric, metric numeric)
language sql stable security definer set search_path = public as $$
    with t as (select (now() at time zone 'Asia/Bishkek')::date as d),
    s as (select coalesce((select buyout_drop from leak_settings where cabinet_id = p_cabinet), 5) as bd,
                 coalesce((select drr_limit from leak_settings where cabinet_id = p_cabinet), 25) as dl,
                 coalesce((select stock_days from leak_settings where cabinet_id = p_cabinet), 7) as sd,
                 coalesce((select pen_min from leak_settings where cabinet_id = p_cabinet), 300) as pm),
    a as (select r.nm_id,
            sum(r.orders_count) filter (where r.date > t.d - 14) o1, sum(r.sales_count) filter (where r.date > t.d - 14) s1,
            sum(r.orders_count) filter (where r.date <= t.d - 14 and r.date > t.d - 28) o0, sum(r.sales_count) filter (where r.date <= t.d - 14 and r.date > t.d - 28) s0,
            sum(r.sales_sum) filter (where r.date > t.d - 14) ss1,
            sum(r.ad_spend) filter (where r.date > t.d - 7) ad7, sum(r.orders_sum) filter (where r.date > t.d - 7) os7, sum(r.orders_count) filter (where r.date > t.d - 7) o7
          from rnp_daily_data r, t where r.cabinet_id = p_cabinet::text and r.date > t.d - 28 group by r.nm_id),
    nm as (select a.*, coalesce(x.name, a.nm_id::text) as nm_name from a left join rnp_articles x on x.cabinet_id = p_cabinet::text and x.nm_id = a.nm_id)
    -- 1. Выкуп упал
    select 'buyout'::text, nm.nm_id, 'Упал выкуп: ' || nm.nm_name,
           'Выкуп ' || round(nm.s1::numeric / nm.o1 * 100, 1) || '% за 14 дней против ' || round(nm.s0::numeric / nm.o0 * 100, 1) || '% до этого',
           round(((nm.s0::numeric / nm.o0) - (nm.s1::numeric / nm.o1)) * nm.o1 * (nm.ss1 / nullif(nm.s1, 0))), round(nm.s1::numeric / nm.o1 * 100, 1)
    from nm, s where nm.o1 >= 20 and nm.o0 >= 20 and (nm.s0::numeric / nm.o0 - nm.s1::numeric / nm.o1) * 100 > s.bd
    union all
    -- 2. ДРР выше лимита
    select 'drr', nm.nm_id, 'ДРР выше лимита: ' || nm.nm_name,
           'ДРР ' || round(nm.ad7 / nm.os7 * 100, 1) || '% за 7 дней при лимите ' || s.dl || '%, реклама ' || round(nm.ad7) || ' сом',
           round(nm.ad7 - s.dl / 100 * nm.os7), round(nm.ad7 / nm.os7 * 100, 1)
    from nm, s where nm.os7 > 0 and nm.ad7 >= 3000 and nm.ad7 / nm.os7 * 100 > s.dl
    union all
    -- 3. Остатка меньше N дней
    select 'stock', nm.nm_id, 'Остатка хватит меньше чем на ' || s.sd::int || ' дн.: ' || nm.nm_name,
           'Остаток ' || w.q || ' шт, заказов ' || round(nm.o7::numeric / 7, 1) || ' в день: хватит на ' || round(w.q / (nm.o7::numeric / 7), 1) || ' дн.',
           round((s.sd - w.q / (nm.o7::numeric / 7)) * (nm.o7::numeric / 7) * (nm.os7 / nm.o7)), round(w.q / (nm.o7::numeric / 7), 1)
    from nm cross join s
    join lateral (select sum(quantity)::numeric as q from wb_stocks where cabinet_id = p_cabinet and wb_stocks.nm_id = nm.nm_id) w on true
    where nm.o7 >= 7 and w.q is not null and w.q > 0 and w.q / (nm.o7::numeric / 7) < s.sd
    union all
    -- 4. Новый штраф за 3 дня
    select 'penalty', p.nm_id, 'Новый штраф: ' || coalesce(x.name, p.nm_id::text), 'Штрафы за 3 дня: ' || round(p.sm) || ' сом', round(p.sm), round(p.sm)
    from (select f.nm_id, sum(coalesce(f.penalty, 0)) as sm from raw_finance_report f, t
          where f.cabinet_id = p_cabinet and f.rr_dt > t.d - 3 and f.nm_id is not null
          group by f.nm_id having sum(coalesce(f.penalty, 0)) >= (select pm from s)) p
    left join rnp_articles x on x.cabinet_id = p_cabinet::text and x.nm_id = p.nm_id;
$$;
revoke all on function public.leak_findings(uuid) from public, anon;
grant execute on function public.leak_findings(uuid) to authenticated, service_role;

-- Завести задачи по находкам (без дублей) и вернуть, сколько строк затронуто. Из интерфейса: только по своим кабинетам.
create or replace function public.leak_scan(p_cabinet uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare k integer;
begin
    if auth.uid() is not null and p_cabinet not in (select public.current_user_view_cabinet_ids()) then raise exception 'no access'; end if;
    insert into leak_tasks (cabinet_id, kind, nm_id, title, detail, loss, metric)
    select p_cabinet, f.kind, f.nm_id, f.title, f.detail, greatest(coalesce(f.loss, 0), 0), f.metric from leak_findings(p_cabinet) f
    on conflict (cabinet_id, kind, nm_id) where status <> 'done' do update set detail = excluded.detail, loss = excluded.loss, metric = excluded.metric;
    get diagnostics k = row_count;
    return k;
end $$;
revoke all on function public.leak_scan(uuid) from public, anon;
grant execute on function public.leak_scan(uuid) to authenticated, service_role;

-- Раз в сутки по всем кабинетам; через 7 дней после «готово» записываем, что стало с метрикой.
create or replace function public.leak_scan_all() returns integer language plpgsql security definer set search_path = public as $$
declare c record; n integer := 0;
begin
    for c in select id from cabinets loop n := n + leak_scan(c.id); end loop;
    update leak_tasks l set metric_after = (select f.metric from leak_findings(l.cabinet_id) f where f.kind = l.kind and f.nm_id = l.nm_id limit 1)
      where l.status = 'done' and l.done_at < now() - interval '7 days' and l.metric_after is null;
    return n;
end $$;
revoke all on function public.leak_scan_all() from public, anon, authenticated;
grant execute on function public.leak_scan_all() to service_role;

select cron.unschedule('leak-scan-daily') where exists (select 1 from cron.job where jobname = 'leak-scan-daily');
select cron.schedule('leak-scan-daily', '30 3 * * *', $cron$select public.leak_scan_all()$cron$);
