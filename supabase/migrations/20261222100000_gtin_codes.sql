-- Товары → GTIN (владелец, 22 декабря 2026): коды GTIN по артикулам и размерам, перенос из таблицы «Логистика ZEVINA» (листы «GTINкоды» и «GTIN ИП КОС-ПИД»).
create table if not exists public.gtin_codes (
    id          uuid primary key default gen_random_uuid(),
    cabinet_id  uuid not null references public.cabinets(id) on delete cascade,
    gtin        text not null,
    brand       text not null default '',
    name        text not null default '',
    variant     text not null default '',
    created_at  timestamptz not null default now(),
    unique (cabinet_id, gtin)
);
create index if not exists gtin_codes_cab_idx on public.gtin_codes (cabinet_id, name);
alter table public.gtin_codes enable row level security;
drop policy if exists gtin_codes_access on public.gtin_codes;
create policy gtin_codes_access on public.gtin_codes for all to authenticated using (public.can_access_cabinet(cabinet_id)) with check (public.can_access_cabinet(cabinet_id));
