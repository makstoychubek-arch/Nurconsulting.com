-- Заказы WB в РНП и на дашборде: один источник. Статистика WB (wb_orders) занижает число заказов на ~10% и добавляет
-- опоздавшие заказы днями позже, из-за этого цифры «плыли» при обновлении и не сходились с кабинетом.
-- Теперь за день берём число заказов и сумму из воронки WB (rnp_daily_data.funnel_orders / funnel_orders_sum), как в кабинете
-- и в «Динамике продаж»; там, где воронки за день ещё нет (сегодня, свежие дни), остаётся статистика. Остальные поля без изменений.
create or replace function public.rnp_orders_daily_raw(p_cabinet_id uuid, p_from date, p_to date)
 returns jsonb
 language sql
 stable
as $function$
    with st as (
        select
            nm_id,
            order_date,
            count(*) filter (where not is_return) as orders_count,
            coalesce(sum(price) filter (where not is_return), 0) as orders_sum,
            count(*) filter (where is_return) as returns_count,
            coalesce(avg(
                case
                    when not is_return
                         and coalesce(nullif(data->>'spp', '')::numeric, nullif(data->>'Spp', '')::numeric, 0) > 0
                    then coalesce(nullif(data->>'spp', '')::numeric, nullif(data->>'Spp', '')::numeric)
                end
            ), 0) as spp_pct,
            coalesce(avg(nullif(data->>'totalPrice', '')::numeric) filter (where not is_return and coalesce(nullif(data->>'totalPrice', '')::numeric, 0) > 0), 0) as price_base,
            coalesce(avg(nullif(data->>'priceWithDisc', '')::numeric) filter (where not is_return and coalesce(nullif(data->>'priceWithDisc', '')::numeric, 0) > 0), 0) as price_disc,
            coalesce(avg(nullif(data->>'finishedPrice', '')::numeric) filter (where not is_return and coalesce(nullif(data->>'finishedPrice', '')::numeric, 0) > 0), 0) as price_spp,
            coalesce(avg(nullif(data->>'discountPercent', '')::numeric) filter (where not is_return and coalesce(nullif(data->>'discountPercent', '')::numeric, 0) > 0), 0) as disc_pct
        from public.wb_orders
        where cabinet_id = p_cabinet_id
          and order_date >= p_from
          and order_date <= p_to
          and nm_id is not null
        group by nm_id, order_date
    ),
    fn as (
        select nm_id, date as order_date, funnel_orders, funnel_orders_sum
        from public.rnp_daily_data
        where cabinet_id::text = p_cabinet_id::text and date >= p_from and date <= p_to and coalesce(funnel_orders, 0) > 0
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'nm_id', coalesce(st.nm_id, fn.nm_id),
        'order_date', coalesce(st.order_date, fn.order_date),
        'orders_count', coalesce(fn.funnel_orders, st.orders_count, 0),
        'orders_sum', case
            when fn.funnel_orders is null then coalesce(st.orders_sum, 0)
            -- сумма воронки за свежий день бывает неполной (в 2 раза ниже): тогда берём средний чек статистики × число заказов воронки
            when coalesce(st.orders_count, 0) > 0 and coalesce(fn.funnel_orders_sum, 0) < 0.7 * st.orders_sum / st.orders_count * fn.funnel_orders
                then st.orders_sum / st.orders_count * fn.funnel_orders
            when coalesce(fn.funnel_orders_sum, 0) > 0 then fn.funnel_orders_sum
            else coalesce(st.orders_sum, 0) end,
        'returns_count', coalesce(st.returns_count, 0),
        'spp_pct', coalesce(st.spp_pct, 0),
        'price_base', coalesce(st.price_base, 0),
        'price_disc', coalesce(st.price_disc, 0),
        'price_spp', coalesce(st.price_spp, 0),
        'disc_pct', coalesce(st.disc_pct, 0)
    ) order by coalesce(st.order_date, fn.order_date), coalesce(st.nm_id, fn.nm_id)), '[]'::jsonb)
    from st full join fn on fn.nm_id = st.nm_id and fn.order_date = st.order_date;
$function$;
