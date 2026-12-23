-- Товары → Маркировка (владелец, 23 декабря 2026): короткий комментарий у каждого GTIN («Опубликован», «На модерации»). С сайта только чтение.
alter table public.gtin_codes add column if not exists note text not null default '';
