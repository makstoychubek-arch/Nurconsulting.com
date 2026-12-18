-- «Задачи» как доска в стиле Trello (владелец, 18 декабря 2026, ТЗ «раздел Задачи как в Trello», «делай»).
-- Колонки и карточки доски; авто-задачи по утечкам (leak_tasks) приходят карточками в первую колонку («Новые»).
-- Метки (6 фиксированных, id 1..6), участники (почты), чек-листы лежат в самой карточке (jsonb), комментарии отдельной таблицей.
create table if not exists public.task_columns (
    id          uuid primary key default gen_random_uuid(),
    cabinet_id  uuid not null references public.cabinets(id) on delete cascade,
    title       text not null default 'Колонка',
    pos         double precision not null default 0,
    is_done     boolean not null default false,       -- карточка, перенесённая сюда, закрывает авто-задачу
    created_at  timestamptz not null default now()
);
create index if not exists task_columns_cab_idx on public.task_columns (cabinet_id, pos);

create table if not exists public.task_cards (
    id            uuid primary key default gen_random_uuid(),
    cabinet_id    uuid not null references public.cabinets(id) on delete cascade,
    column_id     uuid not null references public.task_columns(id),
    title         text not null,
    description   text not null default '',
    pos           double precision not null default 0,
    due           date,
    label_ids     integer[] not null default '{}',
    member_ids    text[] not null default '{}',          -- почты участников в нижнем регистре
    checklists    jsonb not null default '[]'::jsonb,    -- [{id,title,items:[{id,t,d}]}]
    platform      text,                                  -- wb | ozon | null
    source        text not null default 'manual',        -- manual | auto
    auto_type     text,                                  -- buyout | drr | stock | penalty
    auto_nm       bigint,
    leak_task_id  uuid,
    art           text not null default '',
    detail        text not null default '',
    loss_amount   numeric not null default 0,
    resolved_at   timestamptz,                           -- «Проблема устранена»
    created_by    uuid default auth.uid(),
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now()
);
create index if not exists task_cards_cab_idx on public.task_cards (cabinet_id, column_id, pos);
create unique index if not exists task_cards_leak_uq on public.task_cards (cabinet_id, leak_task_id) where leak_task_id is not null;

create table if not exists public.task_comments (
    id          uuid primary key default gen_random_uuid(),
    card_id     uuid not null references public.task_cards(id) on delete cascade,
    cabinet_id  uuid not null references public.cabinets(id) on delete cascade,
    author      text not null default '',
    body        text not null,
    created_at  timestamptz not null default now()
);
create index if not exists task_comments_card_idx on public.task_comments (card_id, created_at);

alter table public.task_columns enable row level security;
alter table public.task_cards enable row level security;
alter table public.task_comments enable row level security;
drop policy if exists task_columns_access on public.task_columns;
create policy task_columns_access on public.task_columns for all to authenticated using (public.can_access_cabinet(cabinet_id)) with check (public.can_access_cabinet(cabinet_id));
drop policy if exists task_cards_access on public.task_cards;
create policy task_cards_access on public.task_cards for all to authenticated using (public.can_access_cabinet(cabinet_id)) with check (public.can_access_cabinet(cabinet_id));
drop policy if exists task_comments_access on public.task_comments;
create policy task_comments_access on public.task_comments for all to authenticated using (public.can_access_cabinet(cabinet_id)) with check (public.can_access_cabinet(cabinet_id));
revoke all on public.task_columns, public.task_cards, public.task_comments from anon, authenticated;
grant select, insert, update, delete on public.task_columns, public.task_cards, public.task_comments to authenticated;

create or replace function public.task_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists task_cards_touch_trg on public.task_cards;
create trigger task_cards_touch_trg before update on public.task_cards for each row execute function public.task_touch();

-- Перенос авто-карточки между колонками меняет статус задачи-утечки: в «готовую» колонку = done, в первую = new, в остальные = work.
create or replace function public.task_card_status_sync() returns trigger language plpgsql security definer set search_path = public as $$
declare done_col boolean; first_col uuid;
begin
    if new.leak_task_id is null or new.column_id is not distinct from old.column_id then return new; end if;
    select is_done into done_col from task_columns where id = new.column_id;
    select id into first_col from task_columns where cabinet_id = new.cabinet_id order by pos, created_at limit 1;
    begin
        update leak_tasks set status = case when coalesce(done_col, false) then 'done' when new.column_id = first_col then 'new' else 'work' end,
               done_at = case when coalesce(done_col, false) then coalesce(done_at, now()) else null end
         where id = new.leak_task_id;
    exception when unique_violation then null;   -- уже есть другая открытая задача по этому артикулу
    end;
    return new;
end $$;
drop trigger if exists task_cards_status_trg on public.task_cards;
create trigger task_cards_status_trg after update of column_id on public.task_cards for each row execute function public.task_card_status_sync();

-- Участники доски: владелец кабинета и команда (allowed_users). Для выбора ответственных на карточке.
create or replace function public.task_members(p_cabinet uuid)
returns table (email text, name text) language sql stable security definer set search_path = public as $$
    select lower(u.email), coalesce(nullif(u.name, ''), split_part(u.email, '@', 1)) from allowed_users u where public.can_access_cabinet(p_cabinet)
    union
    select lower(s.email), coalesce(nullif(s.full_name, ''), split_part(s.email, '@', 1)) from cabinets c join spaces s on s.user_id = c.user_id where c.id = p_cabinet and public.can_access_cabinet(p_cabinet);
$$;
revoke all on function public.task_members(uuid) from public, anon;
grant execute on function public.task_members(uuid) to authenticated, service_role;

-- Создаёт четыре колонки, переносит авто-задачи в карточки (без дублей), помечает «проблема устранена» там, где её больше не находят правила.
create or replace function public.task_board_sync(p_cabinet uuid) returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; c_new uuid; c_work uuid; c_done uuid;
begin
    if auth.uid() is not null and not public.can_access_cabinet(p_cabinet) then raise exception 'no access'; end if;
    if not exists (select 1 from task_columns where cabinet_id = p_cabinet) then
        insert into task_columns (cabinet_id, title, pos, is_done) values
            (p_cabinet, 'Новые', 1024, false), (p_cabinet, 'В работе', 2048, false), (p_cabinet, 'На проверке', 3072, false), (p_cabinet, 'Готово', 4096, true);
    end if;
    select id into c_new from task_columns where cabinet_id = p_cabinet order by pos, created_at limit 1;
    select id into c_work from task_columns where cabinet_id = p_cabinet and not is_done and id <> c_new order by pos, created_at limit 1;
    select id into c_done from task_columns where cabinet_id = p_cabinet and is_done order by pos, created_at limit 1;
    insert into task_cards (cabinet_id, column_id, title, pos, due, platform, source, auto_type, auto_nm, leak_task_id, art, detail, loss_amount, created_at)
    select p_cabinet,
           case when l.status = 'done' and c_done is not null then c_done when l.status = 'work' and c_work is not null then c_work else c_new end,
           l.title,
           coalesce((select max(pos) from task_cards x where x.column_id = case when l.status = 'done' and c_done is not null then c_done when l.status = 'work' and c_work is not null then c_work else c_new end), 0)
             + 1024 * row_number() over (partition by l.status order by l.loss desc, l.created_at),
           l.due, 'wb', 'auto', l.kind, l.nm_id, l.id, coalesce(nullif(split_part(l.title, ': ', 2), ''), l.title), l.detail, l.loss, l.created_at
      from leak_tasks l
     where l.cabinet_id = p_cabinet and not exists (select 1 from task_cards k where k.cabinet_id = p_cabinet and k.leak_task_id = l.id)
    on conflict do nothing;
    get diagnostics n = row_count;
    -- «Проблема устранена»: правило больше не находит артикул; вернулась проблема, пометка снимается.
    update task_cards k set resolved_at = now()
     where k.cabinet_id = p_cabinet and k.source = 'auto' and k.resolved_at is null
       and k.column_id <> coalesce(c_done, '00000000-0000-0000-0000-000000000000'::uuid)
       and not exists (select 1 from leak_findings(p_cabinet) f where f.kind = k.auto_type and f.nm_id = k.auto_nm);
    update task_cards k set resolved_at = null
     where k.cabinet_id = p_cabinet and k.source = 'auto' and k.resolved_at is not null
       and exists (select 1 from leak_findings(p_cabinet) f where f.kind = k.auto_type and f.nm_id = k.auto_nm);
    return n;
end $$;
revoke all on function public.task_board_sync(uuid) from public, anon;
grant execute on function public.task_board_sync(uuid) to authenticated, service_role;

-- Проверка правил (как была) и сразу карточки на доску.
create or replace function public.leak_scan(p_cabinet uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare k integer;
begin
    if auth.uid() is not null and p_cabinet not in (select public.current_user_view_cabinet_ids()) then raise exception 'no access'; end if;
    insert into leak_tasks (cabinet_id, kind, nm_id, title, detail, loss, metric)
    select p_cabinet, f.kind, f.nm_id, f.title, f.detail, greatest(coalesce(f.loss, 0), 0), f.metric from leak_findings(p_cabinet) f
    on conflict (cabinet_id, kind, nm_id) where status <> 'done' do update set detail = excluded.detail, loss = excluded.loss, metric = excluded.metric;
    get diagnostics k = row_count;
    perform public.task_board_sync(p_cabinet);
    return k;
end $$;
revoke all on function public.leak_scan(uuid) from public, anon;
grant execute on function public.leak_scan(uuid) to authenticated, service_role;
