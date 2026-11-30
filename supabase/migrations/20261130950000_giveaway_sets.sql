-- Раздачи как карточки (владелец, 30 ноября 2026): раздача = набор артикулов с тремя листами («График раздач», «Калькулятор», «Раздачи»).
-- Сайт главный, Google получает копию раз в час (этап 3). Строки блогеров лежат в giveaway_set_rows, значения по ключам колонок листа.
create table if not exists public.giveaway_sets (
    id            uuid primary key default gen_random_uuid(),
    cabinet_id    uuid not null references public.cabinets(id) on delete cascade,
    name          text not null default 'Новая раздача',
    kind          text not null default 'barter',
    articles      jsonb not null default '[]'::jsonb,   -- выбранные артикулы кабинета
    schedule      jsonb not null default '{"blocks":[]}'::jsonb, -- блоки графика: артикул, запрос, раздач по дням
    calc          jsonb not null default '[]'::jsonb,   -- строки калькулятора
    settings      jsonb not null default '{}'::jsonb,   -- google_url, согласование дня, токен
    last_backup_at timestamptz,
    created_by    uuid default auth.uid(),
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now(),
    deleted_at    timestamptz
);
create index if not exists giveaway_sets_cabinet_idx on public.giveaway_sets (cabinet_id) where deleted_at is null;

create table if not exists public.giveaway_set_rows (
    id          uuid primary key default gen_random_uuid(),
    set_id      uuid not null references public.giveaway_sets(id) on delete cascade,
    cabinet_id  uuid not null references public.cabinets(id) on delete cascade,
    pos         integer not null default 0,
    data        jsonb not null default '{}'::jsonb,
    created_by  uuid default auth.uid(),
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);
create index if not exists giveaway_set_rows_set_idx on public.giveaway_set_rows (set_id, pos);

alter table public.giveaway_sets enable row level security;
alter table public.giveaway_set_rows enable row level security;

drop policy if exists "giveaway_sets_access" on public.giveaway_sets;
create policy "giveaway_sets_access" on public.giveaway_sets
    for all to authenticated
    using (public.can_access_cabinet(cabinet_id))
    with check (public.can_access_cabinet(cabinet_id));

drop policy if exists "giveaway_set_rows_access" on public.giveaway_set_rows;
create policy "giveaway_set_rows_access" on public.giveaway_set_rows
    for all to authenticated
    using (public.can_access_cabinet(cabinet_id))
    with check (public.can_access_cabinet(cabinet_id));

revoke all on public.giveaway_sets from anon, authenticated;
revoke all on public.giveaway_set_rows from anon, authenticated;
grant select, insert, update, delete on public.giveaway_sets to authenticated;
grant select, insert, update, delete on public.giveaway_set_rows to authenticated;

create or replace function public.giveaway_sets_touch() returns trigger language plpgsql as $$
begin
    new.updated_at := now();
    return new;
end $$;
drop trigger if exists giveaway_sets_touch_trg on public.giveaway_sets;
create trigger giveaway_sets_touch_trg before update on public.giveaway_sets for each row execute function public.giveaway_sets_touch();
drop trigger if exists giveaway_set_rows_touch_trg on public.giveaway_set_rows;
create trigger giveaway_set_rows_touch_trg before update on public.giveaway_set_rows for each row execute function public.giveaway_sets_touch();
