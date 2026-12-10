-- РНП → Логистика для Ozon: те же числа, что у WB (rnp_logistics_by_art), по артикулам Ozon (pseudo nm), в сомах.
-- Заказы периода по дате создания отправления; выкуп = delivered, отказ = cancelled.
-- Доставка: Logistic (32) + LastMileCourier (29); «назад»: ReturnFlowLogistic (59) + PickUpPointReturnAcceptance (45).
create or replace function public.ozon_logistics_by_art(p_cabinet uuid, p_from date, p_to date)
returns table (nm_id bigint, sold integer, cancels integer, returns integer, d_sale numeric, d_cancel numeric, d_back numeric)
language sql stable security definer set search_path = public as $$
    with auth as (select public.can_view_cabinet(p_cabinet::text) ok),
    po as (
        select o.posting_number, o.status, i.item
        from public.ozon_postings o, auth
        cross join lateral jsonb_array_elements(o.items) i(item)
        where auth.ok and o.cabinet_id::text = p_cabinet::text
          and o.created_at::date between p_from and p_to and o.status in ('delivered', 'cancelled')
    ),
    sk as (
        select distinct on (po.posting_number, (po.item->>'sku'))
               po.posting_number, po.status, (po.item->>'sku')::bigint sku,
               public.ozon_pseudo_nm(public.ozon_base_offer(po.item->>'offer_id')) nm
        from po
    ),
    q as (
        select public.ozon_pseudo_nm(public.ozon_base_offer(item->>'offer_id')) nm, status,
               coalesce((item->>'quantity')::int, 1) q
        from po
    ),
    cnt as (
        select nm, coalesce(sum(q) filter (where status = 'delivered'), 0)::int sold,
                   coalesce(sum(q) filter (where status = 'cancelled'), 0)::int cancels
        from q group by nm
    ),
    mon as (
        select sk.nm,
               coalesce(sum(-a.amount * public.ozon_rub_kgs(a.accrual_date)) filter (where a.type_id in (32, 29) and sk.status = 'delivered'), 0) d_sale,
               coalesce(sum(-a.amount * public.ozon_rub_kgs(a.accrual_date)) filter (where a.type_id in (32, 29) and sk.status = 'cancelled'), 0) d_cancel,
               coalesce(sum(-a.amount * public.ozon_rub_kgs(a.accrual_date)) filter (where a.type_id in (59, 45)), 0) d_back,
               coalesce(sum(a.quantity::int) filter (where a.type_id = 59 and sk.status = 'delivered'), 0)::int ret
        from public.ozon_accruals a
        join sk on sk.posting_number = a.posting_number and sk.sku = a.sku
        where a.cabinet_id::text = p_cabinet::text
        group by sk.nm
    )
    select cnt.nm::bigint, cnt.sold, cnt.cancels, coalesce(mon.ret, 0), coalesce(mon.d_sale, 0), coalesce(mon.d_cancel, 0), coalesce(mon.d_back, 0)
    from cnt left join mon on mon.nm = cnt.nm
$$;
revoke all on function public.ozon_logistics_by_art(uuid, date, date) from public, anon;
grant execute on function public.ozon_logistics_by_art(uuid, date, date) to authenticated, service_role;
