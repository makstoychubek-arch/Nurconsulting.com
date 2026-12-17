-- «Задачи» (доска как в Trello, 17 декабря 2026, владелец: «задачи кабинета… слева в меню, для меня и для команды»).
-- Карточка = задача кабинета: заголовок, площадка, артикул, ответственный, чек-лист (jsonb), статус «выполнено», порядок в колонке.
-- Видят и меняют только сотрудники (is_staff): страница только для команды.
create table if not exists public.board_tasks (
    id uuid primary key default gen_random_uuid(),
    cabinet_id uuid not null,
    mp text not null default 'wb' check (mp in ('wb', 'oz')),
    title text not null,
    article text not null default '',
    assignee text not null default '',
    items jsonb not null default '[]'::jsonb,   -- [{"t":"текст","d":true|false}]
    done boolean not null default false,
    pos double precision not null default 0,     -- порядок карточки в колонке (по возрастанию)
    created_at timestamptz not null default now(),
    done_at timestamptz,
    created_by uuid default auth.uid()
);
create index if not exists board_tasks_cab on public.board_tasks (cabinet_id, done, pos);
alter table public.board_tasks enable row level security;
drop policy if exists board_tasks_staff on public.board_tasks;
create policy board_tasks_staff on public.board_tasks for all
    using (public.is_staff())
    with check (public.is_staff());
grant select, insert, update, delete on public.board_tasks to authenticated;
grant all on public.board_tasks to service_role;
