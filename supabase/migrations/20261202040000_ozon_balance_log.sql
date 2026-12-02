-- Журнал баланса Ozon по часам (владелец, 2 декабря 2026): сколько на балансе, из чего он состоит и что изменилось к прошлому снимку.
-- Пишет функция ozon-balance-log (cron раз в час). Читают только те, кто видит кабинет.
create table if not exists public.ozon_balance_log (
    id bigserial primary key,
    cabinet_id uuid not null references public.cabinets(id) on delete cascade,
    at timestamptz not null default now(),
    closing numeric not null default 0,
    opening numeric not null default 0,
    currency text not null default 'RUB',
    delta numeric,
    flat jsonb not null default '{}'::jsonb,
    diff jsonb not null default '[]'::jsonb,
    raw jsonb
);
create index if not exists ozon_balance_log_cab_at_idx on public.ozon_balance_log (cabinet_id, at desc);
alter table public.ozon_balance_log enable row level security;
drop policy if exists ozon_balance_log_read on public.ozon_balance_log;
create policy ozon_balance_log_read on public.ozon_balance_log for select to authenticated using (public.can_view_cabinet(cabinet_id::text));
