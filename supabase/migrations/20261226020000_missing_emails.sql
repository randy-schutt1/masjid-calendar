-- A speaker without an email gets no invitations or reminders. Admins hear
-- about it once such a speaker has a talk coming up, and can add the address
-- or pass on a private link where the speaker registers with their own sign-in.
--
-- Safe with the code already live: it only adds.

set search_path = masjid_calendar, extensions, public;

-- One private link per speaker. It works only while the profile has no email.
create table masjid_calendar.speaker_links (
  speaker_id uuid primary key references masjid_calendar.speakers (id) on delete cascade,
  token      text not null unique
             default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  told_at    timestamptz                   -- when admins were last told the email is missing
);
-- No policies: only the functions below touch it.
alter table masjid_calendar.speaker_links enable row level security;
grant all on masjid_calendar.speaker_links to service_role;

-- The speaker a link is for; null once they have an email.
create or replace function masjid_calendar.link_speaker(p_token text)
returns uuid language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
  select s.id from masjid_calendar.speaker_links l join masjid_calendar.speakers s on s.id = l.speaker_id
  where l.token = p_token and length(p_token) = 64 and s.active and trim(coalesce(s.email, '')) = '';
$$;

create or replace function masjid_calendar.register_page(p_token text)
returns text language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
  select concat_ws(' ', title, full_name) from masjid_calendar.speakers where id = masjid_calendar.link_speaker(p_token);
$$;

-- Puts the signed-in person's own address on the profile, so it is always one they can open.
create or replace function masjid_calendar.register_speaker(p_token text)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_id    uuid := masjid_calendar.link_speaker(p_token);
  v_email text;
begin
  select lower(trim(email)) into v_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_email is null then return 'sign_in'; end if;
  if v_id is null then return 'bad_link'; end if;
  if exists (select 1 from masjid_calendar.speakers where user_id = auth.uid() or lower(trim(email)) = v_email) then return 'has_profile'; end if;
  update masjid_calendar.speakers set email = v_email where id = v_id and trim(coalesce(email, '')) = '';
  if not found then return 'bad_link'; end if;
  -- Apart, because a new email clears the sign-in.
  update masjid_calendar.speakers set user_id = auth.uid() where id = v_id;
  return 'ok';
end;
$$;

-- Every few minutes, in the daytime: one email to the admins listing every
-- speaker with a talk coming up and no email. Sent when someone new is on the
-- list, and again after a week while anyone still is.
create or replace function masjid_calendar.queue_missing_emails(p_secret text)
returns integer language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  c         masjid_calendar.settings;
  v_ids     uuid[];
  v_payload jsonb;
begin
  perform masjid_calendar.check_notify_secret(p_secret);
  select * into c from masjid_calendar.settings;
  if extract(hour from now() at time zone c.time_zone) not between c.from_hour and c.until_hour - 1 then return 0; end if;

  select array_agg(s.id) into v_ids from masjid_calendar.speakers s
  where s.active and trim(coalesce(s.email, '')) = ''
    and exists (select 1 from masjid_calendar.events e where e.speaker_id = s.id and e.status in ('held', 'confirmed') and e.starts_at > now());
  -- Someone who got an email, or has no talks left, is news again if it ever comes back.
  update masjid_calendar.speaker_links set told_at = null where told_at is not null and not (speaker_id = any (coalesce(v_ids, '{}')));
  if v_ids is null then return 0; end if;
  insert into masjid_calendar.speaker_links (speaker_id) select unnest(v_ids) on conflict do nothing;
  if not exists (select 1 from masjid_calendar.speaker_links where speaker_id = any (v_ids) and (told_at is null or told_at < now() - interval '7 days')) then return 0; end if;

  select jsonb_build_object('title', 'Missing emails', 'starts_at', min(g.starts_at), 'ends_at', min(g.starts_at),
           'missing', jsonb_agg(to_jsonb(g) order by g.starts_at, g.speaker))
  into v_payload
  from (
    select s.id as speaker_id, concat_ws(' ', s.title, s.full_name) as speaker, l.token, t.talks, t.starts_at, t.masjid
    from masjid_calendar.speakers s
    join masjid_calendar.speaker_links l on l.speaker_id = s.id
    cross join lateral (
      select count(*) as talks, min(e.starts_at) as starts_at, (array_agg(m.name order by e.starts_at))[1] as masjid
      from masjid_calendar.events e left join masjid_calendar.masjids m on m.id = e.masjid_id
      where e.speaker_id = s.id and e.status in ('held', 'confirmed') and e.starts_at > now()) t
    where s.id = any (v_ids)
  ) g;
  perform masjid_calendar.tell_organizers('missing_email', null, v_payload);
  update masjid_calendar.speaker_links set told_at = now() where speaker_id = any (v_ids);
  return 1;
end;
$$;

revoke all on function masjid_calendar.link_speaker(text), masjid_calendar.register_page(text), masjid_calendar.register_speaker(text),
  masjid_calendar.queue_missing_emails(text) from public, anon, authenticated;
grant execute on function masjid_calendar.register_page(text) to anon, authenticated;
grant execute on function masjid_calendar.register_speaker(text) to authenticated;
-- The job checks its own secret.
grant execute on function masjid_calendar.queue_missing_emails(text) to anon, authenticated;
grant all on all functions in schema masjid_calendar to service_role;

notify pgrst, 'reload schema';
