-- Снимок цен WB (владелец, 17 декабря 2026, «делай снимок цен»): раз в сутки функция price-snapshot пишет цены артикулов,
-- а «Аналитика → Цены» видит и те смены, что сделаны в кабинете WB (цена со скидкой изменилась по сравнению с прошлым снимком).
create table if not exists public.price_snapshots (
    cabinet_id uuid not null, nm_id bigint not null, day date not null,
    price numeric not null, discount numeric not null default 0, discounted numeric not null,
    created_at timestamptz not null default now(),
    primary key (cabinet_id, nm_id, day)
);
alter table public.price_snapshots enable row level security;
revoke all on public.price_snapshots from anon, authenticated;
grant all on public.price_snapshots to service_role;

create or replace function public.analytics_prices(p_cabinet uuid, p_days integer default 90)
returns table (nm_id bigint, label text, photo_url text, changed_at timestamptz, old_price numeric, new_price numeric,
               before_per_day numeric, after_per_day numeric, after_days integer)
language sql stable security definer set search_path = public as $$
    with site as (
        select c.nm_id, c.created_at,
               round(c.old_price * (1 - coalesce(c.old_discount, 0) / 100.0)) op, round(c.new_price * (1 - coalesce(c.new_discount, 0) / 100.0)) np
        from public.price_changes c
        where public.can_view_cabinet(p_cabinet::text) and c.cabinet_id::text = p_cabinet::text
          and c.created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 90), 365)))
          and c.old_price is not null and c.new_price is not null and c.old_price <> c.new_price
    ),
    snap as (
        select s.nm_id, s.day, s.discounted, lag(s.discounted) over (partition by s.nm_id order by s.day) prev
        from public.price_snapshots s
        where public.can_view_cabinet(p_cabinet::text) and s.cabinet_id::text = p_cabinet::text
          and s.day >= current_date - greatest(1, least(coalesce(p_days, 90), 365)) - 1
    ),
    wbc as (   -- смены в кабинете WB: цена изменилась, а через сайт в эти сутки ничего не меняли
        select n.nm_id, n.day::timestamptz + interval '12 hours' created_at, n.prev op, n.discounted np
        from snap n
        where n.prev is not null and n.prev <> n.discounted
          and not exists (select 1 from site c where c.nm_id = n.nm_id and c.created_at::date between n.day - 1 and n.day)
    ),
    ch as (select * from site union all select * from wbc)
    select ch.nm_id, coalesce(nullif(a.name, ''), nullif(a.card_title, ''), ch.nm_id::text), a.photo_url, ch.created_at, ch.op, ch.np,
           b.s / nullif(b.n, 0), f.s / nullif(f.n, 0), f.n::int
    from ch
    left join lateral (select name, card_title, photo_url from public.rnp_articles r where r.cabinet_id::text = p_cabinet::text and r.nm_id = ch.nm_id limit 1) a on true
    left join lateral (select sum(orders_count)::numeric s, count(*)::numeric n from public.rnp_daily_data d
        where d.cabinet_id::text = p_cabinet::text and d.nm_id = ch.nm_id and d.date >= (ch.created_at::date - 7) and d.date < ch.created_at::date) b on true
    left join lateral (select sum(orders_count)::numeric s, count(*)::numeric n from public.rnp_daily_data d
        where d.cabinet_id::text = p_cabinet::text and d.nm_id = ch.nm_id and d.date > ch.created_at::date and d.date <= ch.created_at::date + 7 and d.date < current_date) f on true
    order by ch.created_at desc
    limit 200
$$;
revoke all on function public.analytics_prices(uuid, integer) from public, anon;
grant execute on function public.analytics_prices(uuid, integer) to authenticated, service_role;

select cron.unschedule('price-snapshot-daily') where exists (select 1 from cron.job where jobname = 'price-snapshot-daily');
select cron.schedule('price-snapshot-daily', '10 3 * * *', $cron$
    select net.http_post(url := 'https://fiukyfyhotctvfdidktx.supabase.co/functions/v1/price-snapshot',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key' limit 1)),
        body := '{}'::jsonb, timeout_milliseconds := 150000);
$cron$);
