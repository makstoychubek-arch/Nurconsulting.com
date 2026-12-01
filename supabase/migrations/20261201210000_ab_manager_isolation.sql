-- А/Б-менеджер (role='ab') не читает данные кабинета через общие гостевые политики: только таблицы А/Б (политика ab_manager_access).
create or replace function public.current_user_view_cabinet_ids()
returns setof uuid
language sql stable security definer set search_path = public
as $$
    select id from public.current_user_cabinet_ids() id
    union
    select v.cabinet_id from public.cabinet_viewers v where v.user_id = auth.uid() and v.role is distinct from 'ab'
$$;
