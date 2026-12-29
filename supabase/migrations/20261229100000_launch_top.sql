-- Товары → «План запусков» и «Топ-50» (от владельца, 29 декабря 2026)
-- launch_plans: сезоны по месяцам и сроки производства (одна строка на владельца, у первого его кабинета).
create table if not exists public.launch_plans (
    cabinet_id uuid primary key references public.cabinets(id) on delete cascade,
    data jsonb not null default '{}'::jsonb,
    updated_at timestamptz not null default now()
);
alter table public.launch_plans enable row level security;
drop policy if exists launch_plans_access on public.launch_plans;
create policy launch_plans_access on public.launch_plans for all to authenticated
    using (public.can_access_cabinet(cabinet_id)) with check (public.can_access_cabinet(cabinet_id));
revoke all on public.launch_plans from anon, authenticated;
grant select, insert, update on public.launch_plans to authenticated;

-- Сколько штук продали на WB по месяцам: все кабинеты того же владельца, к которым есть доступ
create or replace function public.launch_sales(p_cabinet uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
    with cabs as materialized (
        select c.id from public.cabinets c
        where c.user_id = (select user_id from public.cabinets where id = p_cabinet)
          and public.can_view_cabinet(p_cabinet::text) and public.can_view_cabinet(c.id::text)
    ),
    m as (
        select d.nm_id, to_char(d.date, 'YYYY-MM') ym, sum(d.sales_count)::int n
        from public.rnp_daily_data d
        where d.cabinet_id in (select id::text from cabs) and d.date between p_from and p_to and d.sales_count > 0
        group by 1, 2
    ),
    a as (
        select distinct on (nm_id) nm_id, name, card_title, photo_url from public.rnp_articles
        where cabinet_id in (select id::text from cabs) order by nm_id, is_active desc nulls last
    )
    select jsonb_build_object(
        'home', (select min(id::text) from cabs),
        'rows', coalesce((select jsonb_agg(jsonb_build_object('nm_id', t.nm_id, 'name', a.name, 'card_title', a.card_title, 'photo_url', a.photo_url, 'm', t.m))
                          from (select nm_id, jsonb_object_agg(ym, n) m from m group by 1) t left join a using (nm_id)), '[]'::jsonb));
$$;

-- Продажи по артикулам за период и за такой же период до него (товары Ozon считаем без размера)
create or replace function public.top_sales(p_cabinet uuid, p_mp text, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
    with ok as materialized (select public.can_view_cabinet(p_cabinet::text) ok),
    prev as (select p_from - (p_to - p_from + 1) f),
    wb as (
        select d.nm_id,
               coalesce(sum(d.sales_count) filter (where d.date >= p_from), 0)::int n,
               coalesce(sum(d.returns_count) filter (where d.date >= p_from), 0)::int r,
               round(coalesce(sum(d.sales_sum) filter (where d.date >= p_from), 0)) s,
               coalesce(sum(d.sales_count) filter (where d.date < p_from), 0)::int p
        from public.rnp_daily_data d, ok, prev
        where ok.ok and p_mp = 'wb' and d.cabinet_id = p_cabinet::text and d.date between prev.f and p_to
        group by 1
    ),
    oz as (
        select public.ozon_base_offer(i.item->>'offer_id') base, o.created_at::date d, coalesce((i.item->>'quantity')::int, 1) q,
               coalesce(case when jsonb_typeof(i.item->'price') = 'object' then (i.item->'price'->>'amount')::numeric else (i.item->>'price')::numeric end, 0) price
        from public.ozon_postings o cross join ok cross join prev
        cross join lateral jsonb_array_elements(o.items) i(item)
        where ok.ok and p_mp = 'ozon' and o.cabinet_id = p_cabinet and o.status = 'delivered' and o.created_at::date between prev.f and p_to
    ),
    ozg as (
        select base, coalesce(sum(q) filter (where d >= p_from), 0)::int n, round(coalesce(sum(q * price) filter (where d >= p_from), 0)) s,
               coalesce(sum(q) filter (where d < p_from), 0)::int p
        from oz group by 1
    ),
    ozp as (
        select public.ozon_base_offer(offer_id) base, min(image_url) img from public.ozon_products, ok
        where ok.ok and p_mp = 'ozon' and cabinet_id = p_cabinet group by 1
    )
    select coalesce(jsonb_agg(x.j), '[]'::jsonb) from (
        select jsonb_build_object('nm_id', w.nm_id, 'name', a.name, 'card_title', a.card_title, 'photo_url', a.photo_url, 'n', w.n, 'r', w.r, 's', w.s, 'p', w.p) j
        from wb w left join lateral (select name, card_title, photo_url from public.rnp_articles ra
                                     where ra.cabinet_id = p_cabinet::text and ra.nm_id = w.nm_id limit 1) a on true
        where w.n > 0
        union all
        select jsonb_build_object('name', g.base, 'photo_url', z.img, 'n', g.n, 's', g.s, 'p', g.p) from ozg g left join ozp z using (base) where g.n > 0
    ) x;
$$;
revoke all on function public.launch_sales(uuid, date, date), public.top_sales(uuid, text, date, date) from public, anon;
grant execute on function public.launch_sales(uuid, date, date), public.top_sales(uuid, text, date, date) to authenticated, service_role;
