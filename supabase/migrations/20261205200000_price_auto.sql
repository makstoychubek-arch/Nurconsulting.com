-- Автоцена («Товары → Цена → ↓ Авто / ↑ Авто», владелец, 5 декабря 2026): правила по склейке и журнал планов.
-- Пока в тестовом режиме: функция price-auto-tick считает, что СДЕЛАЛА БЫ, и пишет в журнал (status 'planned'). В WB цены не отправляет,
-- пока в price_auto_config.live не включат (только по слову владельца).
create table if not exists public.price_auto_rules (
    cabinet_id uuid not null,
    group_key text not null,
    title text not null default '',
    nm_ids bigint[] not null default '{}',
    down jsonb not null default '{"on":false,"step":3,"every":7,"days":7,"stock":100,"floor":0}',
    up jsonb not null default '{"on":false,"step":2,"every":7,"stock":40,"ord":6,"ceil":0}',
    snapshot jsonb not null default '{}',   -- последние известные цены со скидкой по артикулам на момент сохранения
    updated_at timestamptz not null default now(),
    updated_by uuid,
    primary key (cabinet_id, group_key)
);
create table if not exists public.price_auto_log (
    id bigserial primary key,
    cabinet_id uuid not null,
    group_key text not null,
    nm_id bigint not null,
    kind text not null check (kind in ('down', 'up')),
    old_price integer not null,
    new_price integer not null,
    reason text not null default '',
    status text not null default 'planned' check (status in ('planned', 'applied', 'skipped')),
    created_at timestamptz not null default now()
);
create index if not exists price_auto_log_cab_idx on public.price_auto_log (cabinet_id, created_at desc);
create table if not exists public.price_auto_config (
    cabinet_id uuid primary key,
    live boolean not null default false,
    updated_at timestamptz not null default now()
);
alter table public.price_auto_rules enable row level security;
alter table public.price_auto_log enable row level security;
alter table public.price_auto_config enable row level security;
drop policy if exists price_auto_rules_all on public.price_auto_rules;
create policy price_auto_rules_all on public.price_auto_rules for all
    using (cabinet_id in (select public.current_user_cabinet_ids())) with check (cabinet_id in (select public.current_user_cabinet_ids()));
drop policy if exists price_auto_log_read on public.price_auto_log;
create policy price_auto_log_read on public.price_auto_log for select using (cabinet_id in (select public.current_user_cabinet_ids()));
drop policy if exists price_auto_config_read on public.price_auto_config;
create policy price_auto_config_read on public.price_auto_config for select using (cabinet_id in (select public.current_user_cabinet_ids()));
revoke all on public.price_auto_rules, public.price_auto_log, public.price_auto_config from anon;
revoke all on public.price_auto_log, public.price_auto_config from authenticated;
grant select on public.price_auto_log, public.price_auto_config to authenticated;
grant select, insert, update, delete on public.price_auto_rules to authenticated;
