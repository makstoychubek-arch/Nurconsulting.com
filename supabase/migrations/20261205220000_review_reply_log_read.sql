-- Телефон, страница «Отзывы» (5 декабря 2026): человек читает последние ответы Акылай по своему кабинету.
-- Таблица была под RLS без политик (читала только функция). Добавляем только чтение, запись остаётся у сервиса.
alter table public.review_reply_log enable row level security;
drop policy if exists cabinet_access_read on public.review_reply_log;
create policy cabinet_access_read on public.review_reply_log for select to authenticated
  using (cabinet_id in (select current_user_cabinet_ids()) or cabinet_id in (select current_user_view_cabinet_ids()));
