-- The calendar is private: only invited organizers and active speakers linked
-- to a sign-in may read anything. Calendar apps can't sign in, so each person
-- gets a private feed link; the feed sends its token in the x-feed-token
-- header and it grants read access only while its owner still may view.

set search_path = masjid_calendar, extensions, public;

-- An inactive speaker profile no longer counts as that person's.
create or replace function masjid_calendar.my_speaker_id()
returns uuid
language sql
stable
security definer
set search_path = masjid_calendar, pg_temp
as $$
  select id from masjid_calendar.speakers where user_id = auth.uid() and active limit 1;
$$;

-- Whether this sign-in may see the calendar.
create or replace function masjid_calendar.is_viewer(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = masjid_calendar, pg_temp
as $$
  select p_user is not null and (
    exists (select 1 from masjid_calendar.organizers where user_id = p_user)
    or exists (select 1 from masjid_calendar.speakers where user_id = p_user and active)
  );
$$;

-- ------------------------------------------------------------ feed links
create table masjid_calendar.feed_tokens (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  token      text not null unique
             default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);
-- No policies: only the functions below touch it.
alter table masjid_calendar.feed_tokens enable row level security;
grant all on masjid_calendar.feed_tokens to service_role;

-- The signed-in person's private feed token (made on first use).
create or replace function masjid_calendar.my_feed_token()
returns text
language plpgsql
security definer
set search_path = masjid_calendar, pg_temp
as $$
declare v_token text;
begin
  if not masjid_calendar.is_viewer(auth.uid()) then
    raise exception 'Only organizers and speakers have a calendar link' using errcode = '42501';
  end if;
  insert into masjid_calendar.feed_tokens (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  select token into v_token from masjid_calendar.feed_tokens where user_id = auth.uid();
  return v_token;
end;
$$;

-- A new token; links made with the old one stop working.
create or replace function masjid_calendar.reset_feed_token()
returns text
language plpgsql
security definer
set search_path = masjid_calendar, pg_temp
as $$
declare v_token text;
begin
  if not masjid_calendar.is_viewer(auth.uid()) then
    raise exception 'Only organizers and speakers have a calendar link' using errcode = '42501';
  end if;
  insert into masjid_calendar.feed_tokens (user_id) values (auth.uid())
  on conflict (user_id) do update
    set token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), created_at = now()
  returning token into v_token;
  return v_token;
end;
$$;

-- ------------------------------------------------------- who may read
create or replace function masjid_calendar.can_view()
returns boolean
language plpgsql
stable
security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_token text;
  v_user  uuid;
begin
  if masjid_calendar.is_viewer(auth.uid()) then return true; end if;
  begin
    v_token := nullif(current_setting('request.headers', true), '')::json ->> 'x-feed-token';
  exception when others then
    return false;
  end;
  if v_token is null or length(v_token) <> 64 then return false; end if;
  select user_id into v_user from masjid_calendar.feed_tokens where token = v_token;
  return masjid_calendar.is_viewer(v_user);
end;
$$;

-- Replace "anyone may read" with "viewers may read". (select ...) makes
-- Postgres check once per query instead of once per row.
do $$
declare t text;
begin
  foreach t in array array['masjids','topics','series','recurring_slots','events',
                           'islamic_observances','observance_adjustments']
  loop
    execute format('drop policy if exists %1$s_read on masjid_calendar.%1$s', t);
    execute format('create policy %1$s_read on masjid_calendar.%1$s for select to anon, authenticated using ((select masjid_calendar.can_view()))', t);
  end loop;
end $$;

-- The public speaker view runs as its owner (it bypasses RLS), so it filters itself.
create or replace view masjid_calendar.speakers_public
with (security_invoker = false)
as
  select id, full_name, title, bio, languages, photo_url, active
  from masjid_calendar.speakers
  where masjid_calendar.can_view();

revoke all on function masjid_calendar.is_viewer(uuid) from public, anon;
revoke all on function masjid_calendar.my_feed_token() from public, anon;
revoke all on function masjid_calendar.reset_feed_token() from public, anon;
revoke all on function masjid_calendar.event_conflicts(timestamptz, timestamptz, uuid, uuid, uuid) from public, anon;
grant execute on function masjid_calendar.can_view() to anon, authenticated;
grant execute on function masjid_calendar.is_viewer(uuid) to authenticated;
grant execute on function masjid_calendar.my_feed_token() to authenticated;
grant execute on function masjid_calendar.reset_feed_token() to authenticated;
grant all on all functions in schema masjid_calendar to service_role;

notify pgrst, 'reload schema';
