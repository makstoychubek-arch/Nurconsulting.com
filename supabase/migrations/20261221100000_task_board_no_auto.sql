-- «Задачи» только для самого владельца (21 декабря 2026): сайт больше не заводит на доске карточки сам.
-- Правила утечек остаются (leak_tasks, «Проверить сейчас»), но в колонки доски они больше не попадают.
-- Функция только создаёт четыре стандартные колонки, если их ещё нет, и ничего не вставляет в task_cards.
create or replace function public.task_board_sync(p_cabinet uuid)
returns integer language plpgsql security definer set search_path to 'public' as $$
begin
    if auth.uid() is not null and not public.can_access_cabinet(p_cabinet) then raise exception 'no access'; end if;
    if not exists (select 1 from task_columns where cabinet_id = p_cabinet) then
        insert into task_columns (cabinet_id, title, pos, is_done) values
            (p_cabinet, 'Новые', 1024, false), (p_cabinet, 'В работе', 2048, false), (p_cabinet, 'На проверке', 3072, false), (p_cabinet, 'Готово', 4096, true);
    end if;
    return 0;
end $$;
