-- «WB vs Ozon» (ТЗ владельца, 16 декабря 2026, функция 5 из 6): цена, заказы и реклама одного товара на двух площадках за 7 дней.
-- Связь WB↔Ozon: mp_article_map (по штрихкоду, method=barcode) плюс ручная (method=manual) через wbvsoz_link.
create or replace function public.wb_vs_ozon(p_cabinet uuid)
returns table (nm_id bigint, name text, wb_orders numeric, wb_sum numeric, wb_ad numeric, wb_comm numeric, wb_log numeric, cost numeric,
               oz_offers integer, oz_orders numeric, oz_sum numeric, oz_comm numeric, oz_deliv numeric, oz_list numeric, oz_ad_total numeric, rate numeric)
language plpgsql stable security definer set search_path = public as $$
begin
    if auth.uid() is not null and p_cabinet not in (select public.current_user_view_cabinet_ids()) then raise exception 'no access'; end if;
    return query
    with t as (select (now() at time zone 'Asia/Bishkek')::date as d),
    m as (select x.nm_id, array_agg(distinct x.offer_id) offers from mp_article_map x where x.cabinet_id = p_cabinet group by 1),
    w as (select r.nm_id, sum(r.orders_count) o, sum(r.orders_sum) s, sum(r.ad_spend) ad, avg(nullif(r.commission_pct, 0)) cm, avg(nullif(r.logistics_per_unit, 0)) lg
          from rnp_daily_data r, t where r.cabinet_id = p_cabinet::text and r.date > t.d - 7 group by r.nm_id),
    oz as (select m.nm_id, sum((i->>'quantity')::numeric) q, sum((i->>'quantity')::numeric * (i->>'price')::numeric) s
           from m join ozon_postings p on p.cabinet_id = p_cabinet and p.created_at > now() - interval '7 days' and not coalesce(p.cancelled, false)
           cross join lateral jsonb_array_elements(p.items) i
           where i->>'offer_id' = any(m.offers) group by m.nm_id),
    op as (select m.nm_id, avg(pr.price::numeric) lst, avg(pr.commission_fbo_pct::numeric) cm, avg(pr.deliv_to_customer::numeric) dv
           from m join ozon_products pr on pr.cabinet_id = p_cabinet and pr.offer_id = any(m.offers) group by m.nm_id)
    select m.nm_id, coalesce(a.name, m.nm_id::text), coalesce(w.o, 0)::numeric, coalesce(w.s, 0)::numeric, coalesce(w.ad, 0)::numeric, w.cm::numeric, w.lg::numeric, nullif(a.cost_price::numeric, 0),
           cardinality(m.offers), coalesce(oz.q, 0)::numeric, coalesce(oz.s, 0)::numeric, op.cm::numeric, op.dv::numeric, op.lst::numeric,
           (select coalesce(sum(spend), 0)::numeric from ozon_ads_daily d where d.cabinet_id = p_cabinet and d.d > (select t.d from t) - 7),
           (select e.rate::numeric from exchange_rates e where e.pair = 'RUB_KGS' order by e.date desc limit 1)
    from m left join w on w.nm_id = m.nm_id left join oz on oz.nm_id = m.nm_id left join op on op.nm_id = m.nm_id
    left join rnp_articles a on a.cabinet_id = p_cabinet::text and a.nm_id = m.nm_id;
end $$;
revoke all on function public.wb_vs_ozon(uuid) from public, anon;
grant execute on function public.wb_vs_ozon(uuid) to authenticated, service_role;

-- Ручная связь: артикул WB ↔ артикул Ozon (offer_id) своего кабинета.
create or replace function public.wbvsoz_link(p_cabinet uuid, p_nm bigint, p_offer text)
returns integer language plpgsql security definer set search_path = public as $$
declare pid bigint;
begin
    if p_cabinet not in (select public.current_user_view_cabinet_ids()) then raise exception 'no access'; end if;
    select product_id into pid from ozon_products where cabinet_id = p_cabinet and offer_id = p_offer limit 1;
    if pid is null then raise exception 'offer not found'; end if;
    insert into mp_article_map (cabinet_id, nm_id, offer_id, ozon_product_id, method) values (p_cabinet, p_nm, p_offer, pid, 'manual')
    on conflict do nothing;
    return 1;
end $$;
revoke all on function public.wbvsoz_link(uuid, bigint, text) from public, anon;
grant execute on function public.wbvsoz_link(uuid, bigint, text) to authenticated;
