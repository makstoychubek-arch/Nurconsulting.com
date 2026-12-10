-- РНП → Логистика (владелец, 10 декабря 2026): по каждому артикулу сколько заказов выкупили, отказались и вернули,
-- и сколько WB взял за доставку (к клиенту при продаже), за отказы (к клиенту при отмене) и за дорогу назад
-- (от клиента при отмене и при возврате). Источник: финотчёт WB (raw_finance_report), только чтение.
create or replace function public.rnp_logistics_by_art(p_cabinet uuid, p_from date, p_to date, p_nm_ids bigint[] default null)
returns table (nm_id bigint, sold integer, cancels integer, returns integer, d_sale numeric, d_cancel numeric, d_back numeric)
language sql stable security invoker set search_path = public
as $$
    select f.nm_id,
           (count(*) filter (where f.bonus_type_name = 'К клиенту при продаже'))::int,
           (count(*) filter (where f.bonus_type_name = 'К клиенту при отмене'))::int,
           (count(*) filter (where f.bonus_type_name = 'От клиента при возврате'))::int,
           round(coalesce(sum(f.delivery_rub) filter (where f.bonus_type_name = 'К клиенту при продаже'), 0), 2),
           round(coalesce(sum(f.delivery_rub) filter (where f.bonus_type_name = 'К клиенту при отмене'), 0), 2),
           round(coalesce(sum(f.delivery_rub) filter (where f.bonus_type_name in ('От клиента при отмене', 'От клиента при возврате')), 0), 2)
    from raw_finance_report f
    where f.cabinet_id = p_cabinet and f.rr_dt between p_from and p_to
      and f.supplier_oper_name = 'Логистика' and f.nm_id is not null
      and (p_nm_ids is null or f.nm_id = any(p_nm_ids))
    group by f.nm_id
$$;
revoke all on function public.rnp_logistics_by_art(uuid, date, date, bigint[]) from public, anon;
grant execute on function public.rnp_logistics_by_art(uuid, date, date, bigint[]) to authenticated, service_role;
