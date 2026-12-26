-- «Логистика → Расходы» (владелец, 26 декабря 2026): те же графы, что в листе «Расходы» таблицы «Логистика ZEVINA».
-- amount остаётся итогом в сомах: по нему считают РНП, «Финансовый отчёт» и дашборд. rub и rate заполнены, если платили в рублях.
alter table public.fin_expenses
    add column if not exists item text not null default '',
    add column if not exists who  text not null default '',
    add column if not exists rub  numeric,
    add column if not exists rate numeric;
