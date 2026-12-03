-- Журнал баланса WB по часам (владелец, 3 декабря 2026): для окна «Баланс WB по часам» на сайте. Пишет функция wb-balance-log (cron раз в час), храним 8 дней.
create table if not exists public.wb_balance_log (
    id bigserial primary key,
    cabinet_id uuid not null references public.cabinets(id) on delete cascade,
    at timestamptz not null default now(),
    current numeric not null default 0,
    for_withdraw numeric,
    currency text,
    delta numeric
);
create index if not exists wb_balance_log_cab_at_idx on public.wb_balance_log (cabinet_id, at desc);
alter table public.wb_balance_log enable row level security;
drop policy if exists wb_balance_log_read on public.wb_balance_log;
create policy wb_balance_log_read on public.wb_balance_log for select to authenticated using (public.can_view_cabinet(cabinet_id::text));
