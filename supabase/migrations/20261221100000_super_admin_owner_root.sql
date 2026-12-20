-- Корневой супер-админ теперь makstoychubek@gmail.com (владелец, 21 декабря 2026: «только он супер-админ, global отобрать»).
-- Аккаунт global.pro.1004@gmail.com больше не прописан в функции: он обычный гость, права только по флагу spaces.is_super_admin (у него снят).
-- Порядок важен: сначала ставим флаг владельцу, потом заменяем функцию, потом снимаем права с global. Safe to re-run.

-- 1) Владелец получает флаг (чтобы не остаться без доступа, если почта в токене окажется иной).
update public.spaces set is_super_admin = true, status = 'active', updated_at = now()
 where lower(email) = 'makstoychubek@gmail.com';

-- 2) Функция: корень = почта владельца, плюс флаг у активного space. Идентификатор старого владельца из функции убран.
create or replace function public.is_super_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
    select coalesce(
        lower(coalesce(auth.jwt() ->> 'email', '')) = 'makstoychubek@gmail.com'
        or exists (select 1 from public.spaces s where s.user_id = auth.uid() and s.is_super_admin = true and s.status = 'active'),
        false);
$$;

-- 3) Снять права с global: флаг и запись «суперадмин» в команде.
update public.spaces set is_super_admin = false, updated_at = now() where lower(email) = 'global.pro.1004@gmail.com';
-- из команды (team_staff даёт доступ ко всем кабинетам) global убираем целиком, владельцу запись гарантируем
insert into public.team_staff (email, note) values ('makstoychubek@gmail.com', 'владелец') on conflict (email) do nothing;
delete from public.team_staff where lower(email) = 'global.pro.1004@gmail.com';

-- 4) Назначение и снятие супер-админов: корневой владелец теперь makstoychubek, снять его нельзя.
create or replace function public.admin_set_super_admin(p_email text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare mail text := lower(trim(coalesce(p_email, ''))); sp record; me uuid := auth.uid();
begin
    if not public.is_super_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
    if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email' using errcode = '22023'; end if;
    select s.user_id, s.email into sp from public.spaces s where lower(s.email) = mail limit 1;
    if sp.user_id is null then raise exception 'no_user' using errcode = '22023'; end if;
    if not p_on then
        if mail = 'makstoychubek@gmail.com' then raise exception 'root' using errcode = '22023'; end if;
        if sp.user_id = me then raise exception 'self' using errcode = '22023'; end if;
    end if;
    update public.spaces set is_super_admin = p_on, status = case when p_on then 'active' else status end, updated_at = now() where user_id = sp.user_id;
    if p_on then
        insert into public.team_staff (email, note) values (mail, 'суперадмин') on conflict (email) do nothing;
    end if;
    insert into public.admin_audit (actor, actor_email, action, target, detail)
    values (me, (select email from auth.users where id = me), case when p_on then 'super_admin_on' else 'super_admin_off' end, mail, null);
    return jsonb_build_object('status', case when p_on then 'granted' else 'revoked' end);
end $$;
revoke all on function public.admin_set_super_admin(text, boolean) from public, anon;
grant execute on function public.admin_set_super_admin(text, boolean) to authenticated;
