-- Замеры склада WB по артикулам (владелец, 16 декабря 2026, «Замер актив» в РНП → Логистика).
-- Строка = один замер (dim_id из API analytics/v1/warehouse-measurements). Действующий замер = самый свежий по артикулу.
-- Пишет edge-функция/скрипт сервисной ролью, читают те, у кого есть доступ к данным кабинета.
create table if not exists public.wb_warehouse_measures (
    cabinet_id uuid not null,
    nm_id bigint not null,
    dim_id bigint not null,
    length_cm numeric,
    width_cm numeric,
    height_cm numeric,
    volume_l numeric,
    measured_at timestamptz not null,
    photo_urls jsonb,
    updated_at timestamptz not null default now(),
    primary key (cabinet_id, dim_id)
);
create index if not exists wb_warehouse_measures_nm on public.wb_warehouse_measures (cabinet_id, nm_id, measured_at desc);
alter table public.wb_warehouse_measures enable row level security;
drop policy if exists wb_warehouse_measures_read on public.wb_warehouse_measures;
create policy wb_warehouse_measures_read on public.wb_warehouse_measures for select using (cabinet_id in (select public.current_user_view_cabinet_ids()));
revoke all on public.wb_warehouse_measures from anon, authenticated;
grant select on public.wb_warehouse_measures to authenticated;
comment on table public.wb_warehouse_measures is 'Замеры склада WB (отчёт «Замеры склада»): размеры и объём упаковки по артикулам, по ним WB берёт тариф логистики';
