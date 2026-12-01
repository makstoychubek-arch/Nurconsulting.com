-- Обмен раздачи с листом Google «Раздачи Пижам»: связь строк по ID листа (колонка X), метка прошлого обмена, метка удаления.
alter table public.giveaway_set_rows
    add column if not exists row_id text,
    add column if not exists sheet_hash text,
    add column if not exists synced_at timestamptz,
    add column if not exists deleted_at timestamptz;
create unique index if not exists giveaway_set_rows_set_row_id on public.giveaway_set_rows (set_id, row_id) where row_id is not null;
create index if not exists giveaway_set_rows_live on public.giveaway_set_rows (set_id, pos) where deleted_at is null;

do $$
declare
    template text;
begin
    select command into strict template
    from cron.job where jobname = 'orders-rescan-10m' and active;
    if template not like '%/functions/v1/orders-rescan%' or template like '%REPLACE_ME%' then
        raise exception 'giveaway-set-sync cron authorization template is unavailable';
    end if;
    perform cron.schedule('giveaway-set-sync-1m', '* * * * *',
        replace(template, '/functions/v1/orders-rescan', '/functions/v1/giveaway-set-sync'));
end;
$$;
