-- «Сезонность»: в январе сравниваем два прошлых года, поэтому нужны три года данных
create or replace function public.analytics_season_months(p_cabinet uuid)
returns table(ym text, sales bigint)
language sql stable security definer set search_path = public as $$
    select to_char(date_trunc('month', d.date), 'YYYY-MM'), sum(d.sales_count)::bigint
    from public.rnp_daily_data d
    where (select public.can_view_cabinet(p_cabinet::text)) and d.cabinet_id = p_cabinet::text
      and d.date >= (date_trunc('year', current_date) - interval '2 years')::date
    group by 1 order by 1;
$$;
revoke all on function public.analytics_season_months(uuid) from public, anon;
grant execute on function public.analytics_season_months(uuid) to authenticated, service_role;
