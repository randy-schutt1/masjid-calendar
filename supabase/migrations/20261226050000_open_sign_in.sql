-- Anyone who signs in gets in: they give their name once and get a speaker
-- profile of their own, which is what lets them see the calendar. Who confirms
-- for a masjid and who organizes is still decided by the organizers.
--
-- A newcomer never picks an existing profile, because nothing proves it is
-- theirs. Organizers see who joined and can join the two profiles.
--
-- Safe with the code already live: it only adds.

set search_path = masjid_calendar, extensions, public;

alter table masjid_calendar.settings add column open_sign_in boolean not null default true;
-- Set when someone made the profile by signing in; cleared once an organizer has looked.
alter table masjid_calendar.speakers add column joined_at timestamptz;

-- What a signed-in person without access can do: open (join), closed (an
-- organizer has to add them), or paused (an organizer took their access away).
create or replace function masjid_calendar.my_join_state()
returns text language plpgsql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
declare v_email text := masjid_calendar.my_email();
begin
  if v_email is null then return 'closed'; end if;
  -- An active profile with this address is linked by claim_speaker() before this is asked.
  if exists (select 1 from masjid_calendar.speakers where user_id = auth.uid() or lower(trim(email)) = v_email) then return 'paused'; end if;
  return case when (select open_sign_in from masjid_calendar.settings) then 'open' else 'closed' end;
end;
$$;

create or replace function masjid_calendar.join_calendar(p_name text)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_name  text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_email text := masjid_calendar.my_email();
  v_state text;
  v_id    uuid;
begin
  -- One at a time: two taps must not make two profiles.
  perform pg_advisory_xact_lock(hashtext('masjid_calendar.join_calendar'));
  if masjid_calendar.is_viewer(auth.uid()) then return 'ok'; end if;
  if masjid_calendar.claim_speaker() is not null then return 'ok'; end if;
  v_state := masjid_calendar.my_join_state();
  if v_state <> 'open' then return v_state; end if;
  -- The name goes into emails, so it must not carry a link.
  if char_length(v_name) not between 2 and 100 or v_name ~ '[/@<>:]' or v_name ~* 'www\.' then return 'bad_name'; end if;
  if (select count(*) from masjid_calendar.speakers where created_at > now() - interval '1 day' and user_id is not null) >= 50 then return 'busy'; end if;
  insert into masjid_calendar.speakers (full_name, email, user_id, joined_at) values (v_name, v_email, auth.uid(), now()) returning id into v_id;
  perform masjid_calendar.tell_organizers('joined', null, jsonb_build_object('speaker', v_name, 'by', v_email, 'speaker_id', v_id));
  return 'ok';
end;
$$;

-- An organizer says a newcomer is someone already on the calendar. The older
-- profile stays, with its talks, and gets the newcomer's address, sign-in and
-- anything they did meanwhile.
create or replace function masjid_calendar.join_profiles(p_from uuid, p_into uuid)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  a masjid_calendar.speakers;
  b masjid_calendar.speakers;
  e masjid_calendar.events;
begin
  if not masjid_calendar.is_organizer() then raise exception 'Only organizers can do this' using errcode = '42501'; end if;
  perform 1 from masjid_calendar.speakers where id in (p_from, p_into) order by id for update;
  select * into a from masjid_calendar.speakers where id = p_from;
  select * into b from masjid_calendar.speakers where id = p_into;
  if a.id is null or b.id is null or a.id = b.id or a.user_id is null or a.joined_at is null
     or not b.active or b.user_id is not null or trim(coalesce(b.email, '')) <> '' then return 'changed'; end if;

  update masjid_calendar.speeches set speaker_id = b.id where speaker_id = a.id;
  for e in select * from masjid_calendar.events where speaker_id = a.id loop
    update masjid_calendar.events set speaker_id = b.id where id = e.id;
    -- Apart, because a new speaker clears both.
    update masjid_calendar.events set speech_id = e.speech_id, speaker_confirmed_at = e.speaker_confirmed_at where id = e.id;
  end loop;
  -- It is the same person, so "a new speaker" is not news. now() is this change's own time.
  delete from masjid_calendar.outbox where created_at = now() and kind in ('ask', 'asked', 'booked', 'speaker_changed');
  update masjid_calendar.booking_requests set speaker_id = b.id where speaker_id = a.id;
  update masjid_calendar.series set speaker_id = b.id where speaker_id = a.id;
  update masjid_calendar.date_requests set speaker_id = b.id where speaker_id = a.id;
  update masjid_calendar.speaker_availability set speaker_id = b.id where speaker_id = a.id;
  update masjid_calendar.speaker_time_off set speaker_id = b.id where speaker_id = a.id;
  insert into masjid_calendar.open_date_notices (key, speaker_id) select key, b.id from masjid_calendar.open_date_notices where speaker_id = a.id on conflict do nothing;
  insert into masjid_calendar.speaker_masjids (speaker_id, masjid_id) select b.id, masjid_id from masjid_calendar.speaker_masjids where speaker_id = a.id on conflict do nothing;
  delete from masjid_calendar.speakers where id = a.id;
  update masjid_calendar.speakers set email = a.email, email_open_dates = a.email_open_dates,
    phone = coalesce(nullif(phone, ''), a.phone), bio = coalesce(nullif(bio, ''), a.bio) where id = b.id;
  -- Apart, because a new email clears the sign-in.
  update masjid_calendar.speakers set user_id = a.user_id where id = b.id;
  return 'ok';
end;
$$;

revoke all on function masjid_calendar.my_join_state(), masjid_calendar.join_calendar(text), masjid_calendar.join_profiles(uuid, uuid) from public, anon, authenticated;
grant execute on function masjid_calendar.my_join_state(), masjid_calendar.join_calendar(text), masjid_calendar.join_profiles(uuid, uuid) to authenticated;
grant all on all functions in schema masjid_calendar to service_role;

notify pgrst, 'reload schema';
