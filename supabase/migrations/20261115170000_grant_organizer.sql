-- Invite someone or change their role, taking effect immediately.
-- Before this, an invite only reached people at their next sign-in, and
-- re-inviting an existing organizer as admin did not change their access.

create or replace function masjid_calendar.grant_organizer(p_email text, p_role text)
returns text  -- 'active' when they already have an account, 'invited' otherwise
language plpgsql
security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_email text := lower(trim(p_email));
  v_user  uuid;
begin
  if not exists (select 1 from masjid_calendar.organizers where user_id = auth.uid() and role = 'admin') then
    raise exception 'Only admins can invite organizers or change roles' using errcode = '42501';
  end if;
  if p_role not in ('organizer', 'admin') then
    raise exception 'Unknown role %', p_role using errcode = '22023';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;

  select id into v_user from auth.users where lower(email) = v_email limit 1;
  if v_user = auth.uid() and p_role <> 'admin' then
    raise exception 'You cannot remove your own admin access' using errcode = '42501';
  end if;

  insert into masjid_calendar.organizer_invites (email, role) values (v_email, p_role)
  on conflict (email) do update set role = excluded.role;

  if v_user is null then
    return 'invited';
  end if;
  insert into masjid_calendar.organizers (user_id, email, role) values (v_user, v_email, p_role)
  on conflict (user_id) do update set role = excluded.role, email = excluded.email;
  return 'active';
end;
$$;

revoke all on function masjid_calendar.grant_organizer(text, text) from public, anon;
grant execute on function masjid_calendar.grant_organizer(text, text) to authenticated;
