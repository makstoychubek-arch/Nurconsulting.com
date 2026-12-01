-- Роль «А/Б-менеджер» (владелец, 1 декабря 2026): человек приглашён в кабинет, видит ТОЛЬКО раздел «А/Б тесты» и может запускать,
-- менять и останавливать А/Б тесты этого кабинета (создавать тесты, грузить фото вариантов, менять фото карточки на WB).
-- Больше ничего: ни реклама, ни РНП, ни токены, ни настройки. Работает через cabinet_viewers.role = 'ab' и sections = ['ab'].

-- 1. Роль допустима в доступе и в приглашении
do $$ begin
    if exists (select 1 from pg_constraint where conname = 'cabinet_viewers_role_chk') then
        alter table public.cabinet_viewers drop constraint cabinet_viewers_role_chk;
    end if;
    alter table public.cabinet_viewers add constraint cabinet_viewers_role_chk check (role in ('viewer', 'owner', 'ab'));
    if exists (select 1 from pg_constraint where conname = 'cabinet_invites_role_check') then
        alter table public.cabinet_invites drop constraint cabinet_invites_role_check;
    end if;
exception when others then raise notice 'role constraint: %', sqlerrm;
end $$;
do $$ begin
    alter table public.cabinet_invites add constraint cabinet_invites_role_check check (role in ('viewer', 'owner', 'ab'));
exception when others then raise notice 'invite constraint: %', sqlerrm;
end $$;

-- 2. Кабинеты, где пользователь А/Б-менеджер
create or replace function public.ab_manager_cabinet_ids()
returns setof uuid
language sql stable security definer set search_path = public
as $$
    select v.cabinet_id from public.cabinet_viewers v where v.user_id = auth.uid() and v.role = 'ab'
$$;
revoke all on function public.ab_manager_cabinet_ids() from public, anon;
grant execute on function public.ab_manager_cabinet_ids() to authenticated, service_role;

-- 3. viewer_cabinets отдаёт и роль (сайт по ней включает права А/Б)
drop function if exists public.viewer_cabinets();
create or replace function public.viewer_cabinets()
returns table (id uuid, name text, sections text[], role text)
language sql stable security definer set search_path = public
as $$
    select c.id, c.name, v.sections, v.role
    from public.cabinet_viewers v join public.cabinets c on c.id = v.cabinet_id
    where v.user_id = auth.uid()
    order by c.name
$$;
revoke all on function public.viewer_cabinets() from public, anon;
grant execute on function public.viewer_cabinets() to authenticated, service_role;

-- 4. Таблицы А/Б тестов: полный доступ только к тестам своих кабинетов
drop policy if exists "ab_manager_access" on public.ab_tests;
create policy "ab_manager_access" on public.ab_tests
    for all to authenticated
    using (cabinet_id in (select public.ab_manager_cabinet_ids()))
    with check (cabinet_id in (select public.ab_manager_cabinet_ids()));

do $$
declare t text;
begin
    foreach t in array array['ab_test_variants', 'ab_test_rotation_log', 'ab_test_rotations', 'ab_test_variant_stats'] loop
        execute format('drop policy if exists "ab_manager_access" on public.%I', t);
        execute format($p$
            create policy "ab_manager_access" on public.%I
                for all to authenticated
                using (test_id in (select id from public.ab_tests where cabinet_id in (select public.ab_manager_cabinet_ids())))
                with check (test_id in (select id from public.ab_tests where cabinet_id in (select public.ab_manager_cabinet_ids())))
        $p$, t);
    end loop;
end $$;

-- 5. Хранилище фото вариантов: папка = id теста своего кабинета
drop policy if exists ab_manager_photos_insert on storage.objects;
create policy ab_manager_photos_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'abtest-photos' and (storage.foldername(name))[1] in (
        select id::text from public.ab_tests where cabinet_id in (select public.ab_manager_cabinet_ids())));
drop policy if exists ab_manager_photos_update on storage.objects;
create policy ab_manager_photos_update on storage.objects for update to authenticated
    using (bucket_id = 'abtest-photos' and (storage.foldername(name))[1] in (
        select id::text from public.ab_tests where cabinet_id in (select public.ab_manager_cabinet_ids())))
    with check (bucket_id = 'abtest-photos' and (storage.foldername(name))[1] in (
        select id::text from public.ab_tests where cabinet_id in (select public.ab_manager_cabinet_ids())));
drop policy if exists ab_manager_photos_delete on storage.objects;
create policy ab_manager_photos_delete on storage.objects for delete to authenticated
    using (bucket_id = 'abtest-photos' and (storage.foldername(name))[1] in (
        select id::text from public.ab_tests where cabinet_id in (select public.ab_manager_cabinet_ids())));
