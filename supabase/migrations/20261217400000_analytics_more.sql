-- Аналитика (владелец, 17 декабря 2026, «далее аналитика… сам реши и все сделай»): реклама по кампаниям, ABC по выручке артикулов,
-- сезонность по дням. Только чтение, доступ по can_view_cabinet.
create or replace function public.analytics_ads(p_cabinet uuid, p_days integer default 14)
returns table (campaign text, wb_id bigint, nm_id bigint, ctype text, status text, spend numeric, orders numeric, revenue numeric, clicks numeric)
language sql stable security definer set search_path = public as $$
    select coalesce(nullif(c.name, ''), c.wb_campaign_id::text), c.wb_campaign_id, c.nm_id, c.campaign_type, c.status,
           sum(s.spend), sum(s.orders), sum(s.revenue), sum(s.clicks)
    from public.adv_daily_stats s
    join public.adv_campaigns c on c.id::text = s.campaign_id::text
    where public.can_view_cabinet(p_cabinet::text) and c.cabinet_id::text = p_cabinet::text
      and s.date >= current_date - greatest(1, least(coalesce(p_days, 14), 90))
    group by c.name, c.wb_campaign_id, c.nm_id, c.campaign_type, c.status
$$;
create or replace function public.analytics_abc(p_cabinet uuid, p_days integer default 28)
returns table (nm_id bigint, label text, revenue numeric, orders numeric)
language sql stable security definer set search_path = public as $$
    select d.nm_id, coalesce(nullif(a.name, ''), nullif(a.card_title, ''), d.nm_id::text), sum(d.sales_sum), sum(d.orders_count)
    from public.rnp_daily_data d
    left join lateral (select name, card_title from public.rnp_articles r where r.cabinet_id::text = p_cabinet::text and r.nm_id = d.nm_id limit 1) a on true
    where public.can_view_cabinet(p_cabinet::text) and d.cabinet_id::text = p_cabinet::text
      and d.date >= current_date - greatest(1, least(coalesce(p_days, 28), 90))
    group by d.nm_id, a.name, a.card_title
$$;
create or replace function public.analytics_season(p_cabinet uuid, p_days integer default 84)
returns table (day date, orders numeric, revenue numeric)
language sql stable security definer set search_path = public as $$
    select d.date, sum(d.orders_count), sum(d.orders_sum)
    from public.rnp_daily_data d
    where public.can_view_cabinet(p_cabinet::text) and d.cabinet_id::text = p_cabinet::text
      and d.date >= current_date - greatest(7, least(coalesce(p_days, 84), 180)) and d.date < current_date
    group by d.date
$$;
revoke all on function public.analytics_ads(uuid, integer), public.analytics_abc(uuid, integer), public.analytics_season(uuid, integer) from public, anon;
grant execute on function public.analytics_ads(uuid, integer), public.analytics_abc(uuid, integer), public.analytics_season(uuid, integer) to authenticated, service_role;
