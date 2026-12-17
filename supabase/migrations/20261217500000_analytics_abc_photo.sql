-- ABC с фото артикула (владелец, 17 декабря 2026): к analytics_abc добавлен photo_url из rnp_articles.
drop function if exists public.analytics_abc(uuid, integer);
create or replace function public.analytics_abc(p_cabinet uuid, p_days integer default 28)
returns table (nm_id bigint, label text, photo_url text, revenue numeric, orders numeric)
language sql stable security definer set search_path = public as $$
    select d.nm_id, coalesce(nullif(a.name, ''), nullif(a.card_title, ''), d.nm_id::text), a.photo_url, sum(d.sales_sum), sum(d.orders_count)
    from public.rnp_daily_data d
    left join lateral (select name, card_title, photo_url from public.rnp_articles r where r.cabinet_id::text = p_cabinet::text and r.nm_id = d.nm_id limit 1) a on true
    where public.can_view_cabinet(p_cabinet::text) and d.cabinet_id::text = p_cabinet::text
      and d.date >= current_date - greatest(1, least(coalesce(p_days, 28), 90))
    group by d.nm_id, a.name, a.card_title, a.photo_url
$$;
revoke all on function public.analytics_abc(uuid, integer) from public, anon;
grant execute on function public.analytics_abc(uuid, integer) to authenticated, service_role;
