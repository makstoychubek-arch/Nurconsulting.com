-- Товары → Маркировка (владелец, 23 декабря 2026): один цвет одной строкой, размеры внутри. Менеджер меняет только две отметки
-- («Текшер» и «ВБаркод»), всё остальное с сайта не правится: на таблицу только чтение, отметки ставит функция marking_set.
alter table public.gtin_codes
    alter column gtin drop not null,                                   -- размер есть, GTIN ещё не заведён
    add column if not exists grp         text not null default '',     -- группа: «Костюм укороченный»
    add column if not exists sort        integer not null default 0,   -- порядок строк как в «Логистике ZEVINA»
    add column if not exists nm_id       bigint,                       -- артикул WB (номер карточки)
    add column if not exists wb_article  text not null default '',     -- артикул продавца на WB
    add column if not exists composition text not null default '',
    add column if not exists tnved       text not null default '',
    add column if not exists teksher     boolean not null default false,
    add column if not exists vbarkod     boolean not null default false;

drop policy if exists gtin_codes_access on public.gtin_codes;
drop policy if exists gtin_codes_read on public.gtin_codes;
create policy gtin_codes_read on public.gtin_codes for select to authenticated using (public.can_access_cabinet(cabinet_id));

create or replace function public.marking_set(p_ids uuid[], p_field text, p_value boolean)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
    if p_field not in ('teksher', 'vbarkod') then raise exception 'unknown field'; end if;
    update public.gtin_codes g
       set teksher = case when p_field = 'teksher' then p_value else g.teksher end,
           vbarkod = case when p_field = 'vbarkod' then p_value else g.vbarkod end
     where g.id = any(p_ids) and g.gtin is not null and public.can_access_cabinet(g.cabinet_id);
    get diagnostics n = row_count;
    if n <> coalesce(array_length(p_ids, 1), 0) then raise exception 'marking: not allowed'; end if;
    return n;
end $$;
revoke all on function public.marking_set(uuid[], text, boolean) from public, anon;
grant execute on function public.marking_set(uuid[], text, boolean) to authenticated;
