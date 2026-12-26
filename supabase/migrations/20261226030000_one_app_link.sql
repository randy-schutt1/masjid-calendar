-- One app link for everyone. The people who confirm for a masjid sign in like
-- organizers and speakers do, with the address on the masjid's list, and see
-- only their own masjid. They are not viewers: can_view() stays as it was, and
-- everything here goes through functions that check the list on every call, so
-- taking someone off it ends their access at once.
--
-- Safe before the code that uses it is live: the private links keep working
-- until 20261226040000_retire_masjid_links.sql.

alter table masjid_calendar.masjid_people add column signed_in_at timestamptz;

-- The signed-in person's address, once they have proved it is theirs.
create or replace function masjid_calendar.my_email()
returns text language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
  select lower(email) from auth.users where id = auth.uid() and email_confirmed_at is not null;
$$;

create or replace function masjid_calendar.my_masjids()
returns table (id uuid, name text, confirms boolean) language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
  select m.id, m.name, p.confirms
  from masjid_calendar.masjid_people p join masjid_calendar.masjids m on m.id = p.masjid_id
  where p.email = masjid_calendar.my_email()
  order by m.name;
$$;

-- On signing in: lets organizers see who has got in. True for a masjid's person.
create or replace function masjid_calendar.claim_masjids()
returns boolean language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  update masjid_calendar.masjid_people set signed_in_at = now() where email = masjid_calendar.my_email();
  return found;
end;
$$;

-- The masjid, if the signed-in person may confirm for it.
create or replace function masjid_calendar.may_confirm(p_masjid uuid)
returns boolean language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
  select exists (select 1 from masjid_calendar.my_masjids() m where m.id = p_masjid and m.confirms);
$$;

-- One booking at a time per masjid. Locks the masjid itself, not its old link.
create or replace function masjid_calendar.lock_for_booking(p_masjid uuid, p_speaker uuid)
returns void language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  perform 1 from masjid_calendar.masjids where id = p_masjid for no key update;
  perform 1 from masjid_calendar.speakers where id = p_speaker for no key update;
end;
$$;

-- ------------------------------------------ what a masjid can see and do
-- The bodies of reply_page(), reply_to_booking() and reply_add_booking(), which
-- now only turn a link into its masjid.
create or replace function masjid_calendar.masjid_dates(v uuid)
returns jsonb language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
  select jsonb_build_object(
    'masjid', (select name from masjid_calendar.masjids where id = v),
    'talks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'status', e.status,
        'speaker', masjid_calendar.talk_payload(e) ->> 'speaker', 'outside', e.outside_speaker is not null) order by e.starts_at)
      from masjid_calendar.events e
      where e.masjid_id = v and e.status in ('held', 'confirmed') and e.starts_at > now() and e.starts_at < now() + interval '1 year'), '[]'),
    'slots', coalesce((select jsonb_agg(to_jsonb(s)) from masjid_calendar.recurring_slots s where s.masjid_id = v and s.active), '[]'),
    'reserved', coalesce((
      select jsonb_agg(jsonb_build_object('slot_id', e.slot_id, 'slot_date', e.slot_date))
      from masjid_calendar.events e where e.masjid_id = v and e.slot_id is not null and e.slot_date >= current_date - 1), '[]'));
$$;

create or replace function masjid_calendar.answer_for_masjid(v_masjid uuid, p_event uuid, p_starts_at timestamptz, p_taken_by text)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_name   text := nullif(regexp_replace(trim(coalesce(p_taken_by, '')), '\s+', ' ', 'g'), '');
  e        masjid_calendar.events;
  v_before jsonb;
begin
  if char_length(v_name) > 100 then return 'bad_name'; end if;
  select * into e from masjid_calendar.events where id = p_event and masjid_id = v_masjid for update;
  -- An answer about a date an organizer has moved since does not count.
  if not found or e.starts_at <> p_starts_at then return 'changed'; end if;
  if e.status <> 'held' then return 'answered'; end if;
  v_before := masjid_calendar.talk_payload(e);

  update masjid_calendar.booking_requests
  set answered_at = now(), answer = case when v_name is null then 'confirmed' else 'taken' end
  where event_id = e.id and answer is null;

  if v_name is null then
    update masjid_calendar.events set status = 'confirmed' where id = e.id;
    perform masjid_calendar.tell_people('confirmed', v_masjid, e.speaker_id, v_before);
  else
    -- The same entry becomes the masjid's own booking, so the date stays closed.
    update masjid_calendar.events
    set status = 'confirmed', speaker_id = null, outside_speaker = v_name, topic_id = null, series_id = null, notes = null, language = null,
        title = coalesce((select label from masjid_calendar.recurring_slots where id = e.slot_id), 'Booked by the masjid')
    where id = e.id;
    perform masjid_calendar.tell_people('taken', v_masjid, e.speaker_id, v_before || jsonb_build_object('taken_by', v_name));
  end if;
  return 'ok';
end;
$$;

create or replace function masjid_calendar.book_for_masjid(
  v_masjid uuid, p_name text, p_starts_at timestamptz, p_ends_at timestamptz, p_slot uuid, p_slot_date date)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_name text := nullif(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
  v_slot masjid_calendar.recurring_slots;
  e      masjid_calendar.events;
begin
  if v_name is null or char_length(v_name) > 100 then return 'bad_name'; end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at or p_ends_at > p_starts_at + interval '12 hours'
     or p_starts_at <= now() or p_starts_at > now() + interval '1 year' then return 'bad_time'; end if;
  if p_slot is not null then
    select * into v_slot from masjid_calendar.recurring_slots where id = p_slot and masjid_id = v_masjid and active;
    if not found or p_slot_date is null or extract(dow from p_slot_date) <> v_slot.weekday then return 'bad_time'; end if;
  end if;
  -- So two taps cannot both pass the check below.
  perform masjid_calendar.lock_for_booking(v_masjid, null);
  if exists (select 1 from masjid_calendar.events x where x.masjid_id = v_masjid and x.status in ('held', 'confirmed')
             and tstzrange(x.starts_at, x.ends_at) && tstzrange(p_starts_at, p_ends_at)) then return 'overlap'; end if;
  insert into masjid_calendar.events (masjid_id, outside_speaker, title, kind, starts_at, ends_at, status, slot_id, slot_date)
  values (v_masjid, v_name, coalesce(v_slot.label, 'Booked by the masjid'), coalesce(v_slot.kind, 'lecture'),
          p_starts_at, p_ends_at, 'confirmed', v_slot.id, case when v_slot.id is not null then p_slot_date end)
  returning * into e;
  perform masjid_calendar.tell_people('masjid_booked', v_masjid, null, masjid_calendar.talk_payload(e));
  return 'ok';
exception when unique_violation then return 'overlap';
end;
$$;

-- The old links, until they are retired.
create or replace function masjid_calendar.reply_page(p_token text)
returns jsonb language plpgsql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
declare v uuid := masjid_calendar.link_masjid(p_token);
begin
  return case when v is not null then masjid_calendar.masjid_dates(v) end;
end;
$$;
create or replace function masjid_calendar.reply_to_booking(p_token text, p_event uuid, p_starts_at timestamptz, p_taken_by text default null)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare v uuid := masjid_calendar.link_masjid(p_token);
begin
  if v is null then return 'bad_link'; end if;
  return masjid_calendar.answer_for_masjid(v, p_event, p_starts_at, p_taken_by);
end;
$$;
create or replace function masjid_calendar.reply_add_booking(
  p_token text, p_name text, p_starts_at timestamptz, p_ends_at timestamptz, p_slot uuid default null, p_slot_date date default null)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare v uuid := masjid_calendar.link_masjid(p_token);
begin
  if v is null then return 'bad_link'; end if;
  return masjid_calendar.book_for_masjid(v, p_name, p_starts_at, p_ends_at, p_slot, p_slot_date);
end;
$$;

-- The same, signed in. Everyone on the list may look; only those who confirm may answer.
create or replace function masjid_calendar.masjid_page(p_masjid uuid)
returns jsonb language plpgsql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  if not exists (select 1 from masjid_calendar.my_masjids() m where m.id = p_masjid) then return null; end if;
  return masjid_calendar.masjid_dates(p_masjid);
end;
$$;
create or replace function masjid_calendar.masjid_answer(p_masjid uuid, p_event uuid, p_starts_at timestamptz, p_taken_by text default null)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  if not masjid_calendar.may_confirm(p_masjid) then return 'not_yours'; end if;
  return masjid_calendar.answer_for_masjid(p_masjid, p_event, p_starts_at, p_taken_by);
end;
$$;
create or replace function masjid_calendar.masjid_add_booking(
  p_masjid uuid, p_name text, p_starts_at timestamptz, p_ends_at timestamptz, p_slot uuid default null, p_slot_date date default null)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  if not masjid_calendar.may_confirm(p_masjid) then return 'not_yours'; end if;
  return masjid_calendar.book_for_masjid(p_masjid, p_name, p_starts_at, p_ends_at, p_slot, p_slot_date);
end;
$$;

-- ------------------------------------------------------ sending the app link
-- The email says what this address can do here. 'none' when it can do nothing,
-- 'recent' when it was sent a moment ago.
create or replace function masjid_calendar.queue_app_link(p_email text, p_by text, p_every interval)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_email text := lower(trim(p_email));
  v_role  text;
  v_place text;
begin
  if exists (select 1 from masjid_calendar.organizers o where lower(o.email) = v_email)
     or exists (select 1 from masjid_calendar.organizer_invites i where lower(i.email) = v_email) then v_role := 'organizer';
  elsif exists (select 1 from masjid_calendar.speakers s where lower(trim(s.email)) = v_email and s.active) then v_role := 'speaker';
  else
    select 'person', string_agg(m.name, ' and ' order by m.name) into v_role, v_place
    from masjid_calendar.masjid_people p join masjid_calendar.masjids m on m.id = p.masjid_id where p.email = v_email;
    if v_place is null then return 'none'; end if;
  end if;
  if exists (select 1 from masjid_calendar.outbox where kind = 'app_link' and to_email = v_email and created_at > now() - p_every) then return 'recent'; end if;
  insert into masjid_calendar.outbox (kind, audience, to_email, payload)
  values ('app_link', v_role, v_email, jsonb_build_object('masjid', v_place, 'by', p_by));
  return 'ok';
end;
$$;

create or replace function masjid_calendar.send_app_link(p_email text)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  if not masjid_calendar.is_organizer() then raise exception 'Only organizers can do this' using errcode = '42501'; end if;
  return masjid_calendar.queue_app_link(p_email, null, interval '10 minutes');
end;
$$;

-- Someone who confirms for a masjid brings in a speaker. A new speaker starts
-- with that masjid chosen; one who is already here only gets the link again.
create or replace function masjid_calendar.masjid_invite_speaker(p_masjid uuid, p_name text, p_email text)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_me    text := masjid_calendar.my_email();
  v_name  text := nullif(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
  v_email text := lower(trim(coalesce(p_email, '')));
  v_place text;
  s       masjid_calendar.speakers;
  v_sent  text;
begin
  if not masjid_calendar.may_confirm(p_masjid) then return 'not_yours'; end if;
  if v_name is null or char_length(v_name) > 100 then return 'bad_name'; end if;
  if char_length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return 'bad_email'; end if;
  perform masjid_calendar.lock_for_booking(p_masjid, null); -- one at a time, so the limit below holds
  if (select count(*) from masjid_calendar.outbox where kind = 'app_link' and payload ->> 'by' = v_me and created_at > now() - interval '1 day') >= 20 then
    return 'too_many';
  end if;
  select * into s from masjid_calendar.speakers where lower(trim(email)) = v_email order by active desc, created_at limit 1;
  if s.id is not null and not s.active then return 'paused'; end if;
  if s.id is null then
    insert into masjid_calendar.speakers (full_name, email) values (v_name, v_email) returning * into s;
    insert into masjid_calendar.speaker_masjids (speaker_id, masjid_id) values (s.id, p_masjid);
    select name into v_place from masjid_calendar.masjids where id = p_masjid;
    perform masjid_calendar.tell_organizers('speaker_invited', p_masjid, jsonb_build_object('speaker', v_name, 'masjid', v_place, 'by', v_me));
  end if;
  v_sent := masjid_calendar.queue_app_link(v_email, v_me, interval '1 day');
  return case v_sent when 'recent' then 'recent' else 'ok' end;
end;
$$;

-- --------------------------------------------------------------- who may call
revoke all on function masjid_calendar.my_email(), masjid_calendar.my_masjids(), masjid_calendar.claim_masjids(), masjid_calendar.may_confirm(uuid),
  masjid_calendar.masjid_dates(uuid), masjid_calendar.answer_for_masjid(uuid, uuid, timestamptz, text),
  masjid_calendar.book_for_masjid(uuid, text, timestamptz, timestamptz, uuid, date), masjid_calendar.masjid_page(uuid),
  masjid_calendar.masjid_answer(uuid, uuid, timestamptz, text), masjid_calendar.masjid_add_booking(uuid, text, timestamptz, timestamptz, uuid, date),
  masjid_calendar.queue_app_link(text, text, interval), masjid_calendar.send_app_link(text), masjid_calendar.masjid_invite_speaker(uuid, text, text)
  from public, anon, authenticated;
grant execute on function masjid_calendar.my_masjids(), masjid_calendar.claim_masjids(), masjid_calendar.masjid_page(uuid),
  masjid_calendar.masjid_answer(uuid, uuid, timestamptz, text), masjid_calendar.masjid_add_booking(uuid, text, timestamptz, timestamptz, uuid, date),
  masjid_calendar.send_app_link(text), masjid_calendar.masjid_invite_speaker(uuid, text, text)
  to authenticated;
grant all on all functions in schema masjid_calendar to service_role;

notify pgrst, 'reload schema';
