-- Ozon: основной снимок баланса теперь по окну вчера–сегодня (как в приложении), окно месяца пишется рядом для сверки.
alter table public.ozon_balance_log add column if not exists alt jsonb;
