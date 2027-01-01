-- План вывода денег: день прихода, площадка, сумма. Реклама и чистая прибыль недели стоят в строке WB. Цифры вносятся в базу, в репозитории их нет.
create table if not exists public.payout_plan (
    cabinet_id uuid not null references public.cabinets(id) on delete cascade,
    d date not null,
    mp text not null check (mp in ('wb', 'oz')),
    amount numeric not null default 0,
    ad numeric not null default 0,
    profit numeric not null default 0,
    primary key (cabinet_id, d, mp)
);
alter table public.payout_plan enable row level security;
drop policy if exists payout_plan_read on public.payout_plan;
create policy payout_plan_read on public.payout_plan for select to authenticated using ((select public.can_access_cabinet(cabinet_id)));
revoke all on public.payout_plan from anon, authenticated;
grant select on public.payout_plan to authenticated;
grant all on public.payout_plan to service_role;
