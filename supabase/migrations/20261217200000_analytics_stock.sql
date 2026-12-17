-- Аналитика → Запас (владелец, 17 декабря 2026, «делай запас»): по каждому артикулу и размеру остаток, продажи в день
-- за p_days дней и (в браузере) дни запаса. WB: wb_stocks (последний снимок) и wb_orders по штрихкоду (без возвратов);
-- Ozon: ozon_stocks (present) и отправления ozon_postings без отменённых, по offer_id. Только чтение.
create or replace function public.analytics_stock(p_cabinet uuid, p_days integer default 14)
returns table (mp text, nm_id bigint, label text, size text, qty integer, in_way integer, per_day numeric, cost numeric)
language sql stable security definer set search_path = public as $$
    with auth as (select public.can_view_cabinet(p_cabinet::text) ok),
    d as (select greatest(1, least(coalesce(p_days, 14), 90)) n),
    last_sync as (select max(synced_at) m from public.wb_stocks s, auth where auth.ok and s.cabinet_id::text = p_cabinet::text),
    wbs as (
        select s.nm_id, s.tech_size, s.barcode, sum(s.quantity)::int qty, sum(coalesce(s.in_way_to_client, 0))::int in_way
        from public.wb_stocks s, last_sync l
        where s.cabinet_id::text = p_cabinet::text and s.synced_at = l.m and s.barcode is not null
        group by s.nm_id, s.tech_size, s.barcode
    ),
    wbo as (
        select o.barcode, count(*)::numeric c
        from public.wb_orders o, d, auth
        where auth.ok and o.cabinet_id::text = p_cabinet::text and o.order_date >= current_date - d.n
          and not o.is_return and o.barcode is not null
        group by o.barcode
    ),
    wb as (
        select 'wb'::text mp, w.nm_id, coalesce(nullif(a.name, ''), nullif(a.card_title, ''), w.nm_id::text) label,
               coalesce(nullif(w.tech_size, ''), '—') size, w.qty, w.in_way,
               round(coalesce(o.c, 0) / (select n from d), 3) per_day, a.cost_price cost
        from wbs w
        left join wbo o on o.barcode = w.barcode
        left join lateral (select name, card_title, cost_price from public.rnp_articles r where r.cabinet_id::text = p_cabinet::text and r.nm_id = w.nm_id limit 1) a on true
    ),
    ozs as (
        select z.offer_id, sum(z.present)::int qty, sum(coalesce(z.reserved, 0))::int in_way
        from public.ozon_stocks z, auth
        where auth.ok and z.cabinet_id::text = p_cabinet::text and z.offer_id is not null
        group by z.offer_id
    ),
    ozo as (
        select i.item->>'offer_id' offer_id, sum(coalesce((i.item->>'quantity')::int, 1))::numeric c
        from public.ozon_postings o, d, auth
        cross join lateral jsonb_array_elements(o.items) i(item)
        where auth.ok and o.cabinet_id::text = p_cabinet::text and o.created_at >= now() - (d.n || ' days')::interval
          and not coalesce(o.cancelled, false)
        group by 1
    ),
    oz as (
        select 'ozon'::text mp, public.ozon_pseudo_nm(public.ozon_base_offer(s.offer_id))::bigint nm_id,
               public.ozon_base_offer(s.offer_id) label,
               coalesce(nullif(regexp_replace(s.offer_id, '^.*_', ''), s.offer_id), '—') size,
               s.qty, s.in_way, round(coalesce(o.c, 0) / (select n from d), 3) per_day, null::numeric cost
        from ozs s left join ozo o on o.offer_id = s.offer_id
    )
    select * from wb union all select * from oz
$$;
revoke all on function public.analytics_stock(uuid, integer) from public, anon;
grant execute on function public.analytics_stock(uuid, integer) to authenticated, service_role;
