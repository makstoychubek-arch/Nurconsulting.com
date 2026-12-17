-- Аналитика → Цены (владелец, 17 декабря 2026, «делай историю цен»): смены цены, сделанные через сайт (price_changes), и заказы в день
-- за 7 дней до и после (rnp_daily_data). Цена со скидкой = price × (1 − скидка). Только чтение.
create or replace function public.analytics_prices(p_cabinet uuid, p_days integer default 90)
returns table (nm_id bigint, label text, photo_url text, changed_at timestamptz, old_price numeric, new_price numeric,
               before_per_day numeric, after_per_day numeric, after_days integer)
language sql stable security definer set search_path = public as $$
    with ch as (
        select c.nm_id, c.created_at,
               round(c.old_price * (1 - coalesce(c.old_discount, 0) / 100.0)) op, round(c.new_price * (1 - coalesce(c.new_discount, 0) / 100.0)) np
        from public.price_changes c
        where public.can_view_cabinet(p_cabinet::text) and c.cabinet_id::text = p_cabinet::text
          and c.created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 90), 365)))
          and c.old_price is not null and c.new_price is not null and c.old_price <> c.new_price
    )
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
