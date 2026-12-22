-- РНП → «Финансовый отчёт» (владелец, 23 декабря 2026, макет утверждён, «делай отчёт»).
-- fin_expenses: операционные расходы, общие (nm_id пуст) и по артикулу; d_to: расход разложен поровну по дням d..d_to.
-- fin_weeks: недели отчёта: отметка «Выплачено» и готовые цифры прошлых недель, перенесённых из таблицы владельца (v).
-- fin_sales_daily: продажи до СПП и штуки по дням из финотчёта WB (за вычетом возвратов), чтобы страница не перебирала сам отчёт.
create table if not exists public.fin_expenses (
    id          uuid primary key default gen_random_uuid(),
    cabinet_id  uuid not null references public.cabinets(id) on delete cascade,
    d           date not null,
    d_to        date,
    cat         text not null default 'misc' check (cat in ('give', 'ads', 'pay', 'rent', 'misc')),
    nm_id       bigint,
    amount      numeric not null check (amount > 0),
    note        text not null default '',
    created_by  uuid default auth.uid(),
    created_at  timestamptz not null default now(),
    check (d_to is null or d_to >= d)
);
create index if not exists fin_expenses_cab_idx on public.fin_expenses (cabinet_id, d);

create table if not exists public.fin_weeks (
    cabinet_id  uuid not null references public.cabinets(id) on delete cascade,
    a           date not null,
    b           date not null,
    paid        boolean not null default false,
    v           jsonb,      -- [до СПП, с СПП, к перечислению, логистика, хранение, приёмка, штрафы, удержания, себестоимость, шт]
    primary key (cabinet_id, a)
);

create table if not exists public.fin_sales_daily (
    cabinet_id  uuid not null references public.cabinets(id) on delete cascade,
    d           date not null,
    base        numeric not null default 0,
    qty         integer not null default 0,
    primary key (cabinet_id, d)
);

alter table public.fin_expenses enable row level security;
alter table public.fin_weeks enable row level security;
alter table public.fin_sales_daily enable row level security;
drop policy if exists fin_expenses_read on public.fin_expenses;
create policy fin_expenses_read on public.fin_expenses for select to authenticated using (cabinet_id in (select public.current_user_view_cabinet_ids()));
drop policy if exists fin_expenses_add on public.fin_expenses;
create policy fin_expenses_add on public.fin_expenses for insert to authenticated with check (public.can_access_cabinet(cabinet_id));
drop policy if exists fin_expenses_del on public.fin_expenses;
create policy fin_expenses_del on public.fin_expenses for delete to authenticated using (public.can_access_cabinet(cabinet_id));
drop policy if exists fin_weeks_read on public.fin_weeks;
create policy fin_weeks_read on public.fin_weeks for select to authenticated using (cabinet_id in (select public.current_user_view_cabinet_ids()));
drop policy if exists fin_weeks_add on public.fin_weeks;
create policy fin_weeks_add on public.fin_weeks for insert to authenticated with check (public.can_access_cabinet(cabinet_id));
drop policy if exists fin_weeks_set on public.fin_weeks;
create policy fin_weeks_set on public.fin_weeks for update to authenticated using (public.can_access_cabinet(cabinet_id)) with check (public.can_access_cabinet(cabinet_id));
drop policy if exists fin_sales_daily_read on public.fin_sales_daily;
create policy fin_sales_daily_read on public.fin_sales_daily for select to authenticated using (cabinet_id in (select public.current_user_view_cabinet_ids()));
revoke all on public.fin_expenses, public.fin_weeks, public.fin_sales_daily from anon, authenticated;
grant select, insert, delete on public.fin_expenses to authenticated;
-- цифры прошлых недель (v) с сайта не правятся, только отметка «Выплачено»
grant select, insert (cabinet_id, a, b, paid), update (cabinet_id, a, b, paid) on public.fin_weeks to authenticated;
grant select on public.fin_sales_daily to authenticated;

create or replace function public.fin_sales_refresh(p_from date, p_to date) returns integer
language plpgsql security definer set search_path = public as $$
declare c record; n integer := 0;
begin
    for c in select id from public.cabinets where coalesce(wb_token_set, false) loop
        insert into public.fin_sales_daily (cabinet_id, d, base, qty)
        select c.id, r.rr_dt,
            sum(case when r.supplier_oper_name = 'Продажа' then r.retail_price_withdisc_rub else -r.retail_price_withdisc_rub end),
            sum(case when r.supplier_oper_name = 'Продажа' then r.quantity else -r.quantity end)
        from public.raw_finance_report r
        where r.cabinet_id = c.id and r.rr_dt between p_from and p_to and r.supplier_oper_name in ('Продажа', 'Возврат')
        group by r.rr_dt
        on conflict (cabinet_id, d) do update set base = excluded.base, qty = excluded.qty;
        n := n + 1;
    end loop;
    return n;
end $$;
revoke all on function public.fin_sales_refresh(date, date) from public, anon, authenticated;

-- каждые 3 часа последние 3 дня, ночью последние 16 (WB дописывает отчёт задним числом)
select cron.schedule('fin-sales-3h', '47 */3 * * *', $cron$select public.fin_sales_refresh(((now() at time zone 'Asia/Bishkek')::date) - 3, (now() at time zone 'Asia/Bishkek')::date)$cron$);
select cron.schedule('fin-sales-night', '17 22 * * *', $cron$select public.fin_sales_refresh(((now() at time zone 'Asia/Bishkek')::date) - 16, (now() at time zone 'Asia/Bishkek')::date)$cron$);
