-- Логистика → Возвраты (владелец, 17 декабря 2026, «делай возвраты»): по артикулам WB за p_days дней:
-- продаж и возвратов из финотчёта (raw_finance_report, по sale_dt), заказов и отказов из wb_orders, сумма возвращённого. Только чтение.
create or replace function public.analytics_returns(p_cabinet uuid, p_days integer default 28)
returns table (nm_id bigint, label text, orders integer, sales integer, returns integer, cancels integer, refunded numeric)
language sql stable security definer set search_path = public as $$
    with auth as (select public.can_view_cabinet(p_cabinet::text) ok),
    d as (select greatest(1, least(coalesce(p_days, 28), 90)) n),
    f as (
        select r.nm_id,
               sum(case when r.supplier_oper_name = 'Продажа' then r.quantity else 0 end)::int sales,
               sum(case when r.supplier_oper_name = 'Возврат' then r.quantity else 0 end)::int returns,
               sum(case when r.supplier_oper_name = 'Возврат' then r.retail_amount else 0 end) refunded
        from public.raw_finance_report r, d, auth
        where auth.ok and r.cabinet_id::text = p_cabinet::text and r.nm_id is not null
          and coalesce(r.sale_dt, r.rr_dt) >= current_date - d.n
          and r.supplier_oper_name in ('Продажа', 'Возврат')
        group by r.nm_id
    ),
    o as (
        select w.nm_id, count(*)::int orders, count(*) filter (where w.data->>'isCancel' = 'true')::int cancels
        from public.wb_orders w, d, auth
        where auth.ok and w.cabinet_id::text = p_cabinet::text and w.order_date >= current_date - d.n
        group by w.nm_id
    )
    select coalesce(f.nm_id, o.nm_id), coalesce(nullif(a.name, ''), nullif(a.card_title, ''), coalesce(f.nm_id, o.nm_id)::text),
           coalesce(o.orders, 0), coalesce(f.sales, 0), coalesce(f.returns, 0), coalesce(o.cancels, 0), coalesce(f.refunded, 0)
    from f full join o on o.nm_id = f.nm_id
    left join lateral (select name, card_title from public.rnp_articles r where r.cabinet_id::text = p_cabinet::text and r.nm_id = coalesce(f.nm_id, o.nm_id) limit 1) a on true
    where coalesce(f.sales, 0) + coalesce(f.returns, 0) + coalesce(o.orders, 0) > 0;
$$;
revoke all on function public.analytics_returns(uuid, integer) from public, anon;
grant execute on function public.analytics_returns(uuid, integer) to authenticated, service_role;
