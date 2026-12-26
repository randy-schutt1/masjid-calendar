-- Speakers fill open dates themselves: they choose their masjids, hear when one
-- needs a speaker, and the first to accept gets the date (the masjid still
-- confirms it). They ask for other dates, give a talk back, say when they are
-- away, keep their own profile, and store speeches others can reuse.
--
-- Safe with the code already live: it only adds. That code never calls the new
-- functions, so no new kind of email is queued until the new code is running.

set search_path = masjid_calendar, extensions, public;

-- ---------------------------------------------------------------- settings
create table masjid_calendar.settings (
  id                 boolean primary key default true check (id),
  time_zone          text not null default 'America/New_York',  -- same as NEXT_PUBLIC_TIME_ZONE
  tell_speakers      boolean not null default true,             -- email speakers about open dates
  tell_speakers_days smallint not null default 28 check (tell_speakers_days between 1 and 90),
  tell_leaders       boolean not null default true,             -- email masjids about dates still open
  tell_leaders_days  smallint not null default 7 check (tell_leaders_days between 1 and 30),
  from_hour          smallint not null default 8 check (from_hour between 0 and 23),   -- local; no open-date
  until_hour         smallint not null default 21 check (until_hour between 1 and 24)  -- mail outside these
);
insert into masjid_calendar.settings default values;

-- --------------------------------------------------- what a speaker decides
create table masjid_calendar.speaker_masjids (
  speaker_id uuid not null references masjid_calendar.speakers (id) on delete cascade,
  masjid_id  uuid not null references masjid_calendar.masjids (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (speaker_id, masjid_id)
);

create table masjid_calendar.speaker_time_off (
  id         uuid primary key default gen_random_uuid(),
  speaker_id uuid not null references masjid_calendar.speakers (id) on delete cascade,
  starts_on  date not null,
  ends_on    date not null,                -- inclusive
  note       text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on <= starts_on + 366)
);
create index speaker_time_off_idx on masjid_calendar.speaker_time_off (speaker_id, starts_on);

alter table masjid_calendar.speakers add column email_open_dates boolean not null default true;

-- A date a speaker would like that is not already open.
create table masjid_calendar.date_requests (
  id          uuid primary key default gen_random_uuid(),
  speaker_id  uuid not null references masjid_calendar.speakers (id) on delete cascade,
  masjid_id   uuid not null references masjid_calendar.masjids (id) on delete cascade,
  starts_at   timestamptz not null,        -- what is on the table now: the speaker's wish, or the organizer's suggestion
  ends_at     timestamptz not null check (ends_at > starts_at),
  asked_at    timestamptz not null,        -- the start the speaker first asked for
  topic       text check (char_length(topic) between 1 and 200),
  note        text check (char_length(note) <= 500),
  status      text not null default 'pending' check (status in ('pending', 'countered', 'approved', 'declined', 'withdrawn')),
  answer_note text check (char_length(answer_note) <= 500),
  event_id    uuid references masjid_calendar.events (id) on delete set null,
  created_at  timestamptz not null default now(),
  answered_at timestamptz
);
create index date_requests_open_idx on masjid_calendar.date_requests (status, starts_at);
create index date_requests_speaker_idx on masjid_calendar.date_requests (speaker_id);

-- ---------------------------------------------------------------- speeches
create table masjid_calendar.speeches (
  id         uuid primary key default gen_random_uuid(),
  speaker_id uuid not null references masjid_calendar.speakers (id) on delete cascade,
  topic_id   uuid references masjid_calendar.topics (id) on delete set null,
  title      text not null check (char_length(title) between 1 and 200),
  shared     boolean not null default true,   -- false: only the speaker and organizers
  file_name  text not null check (char_length(file_name) between 1 and 200),
  file_type  text not null check (file_type in ('pdf', 'doc', 'docx', 'txt')),
  file_size  integer not null,
  created_at timestamptz not null default now()
);
create index speeches_speaker_idx on masjid_calendar.speeches (speaker_id);

-- The files themselves, apart so that lists never load them. In the database
-- rather than Storage: this project is shared, and everything of ours stays in this schema.
create table masjid_calendar.speech_files (
  speech_id uuid primary key references masjid_calendar.speeches (id) on delete cascade,
  content   bytea not null check (octet_length(content) between 1 and 4000000)
);
alter table masjid_calendar.speech_files alter column content set storage external; -- already compressed formats

alter table masjid_calendar.events
  add column speech_id uuid references masjid_calendar.speeches (id) on delete set null,
  add column speaker_confirmed_at timestamptz;  -- "I'll be there"
create index events_speech_idx on masjid_calendar.events (speech_id) where speech_id is not null;

-- A yes was to that date and place, by that speaker.
create or replace function masjid_calendar.clear_speaker_yes()
returns trigger language plpgsql as $$
begin
  if (new.speaker_id is distinct from old.speaker_id or new.starts_at <> old.starts_at or new.masjid_id <> old.masjid_id)
     and new.speaker_confirmed_at is not distinct from old.speaker_confirmed_at then
    new.speaker_confirmed_at := null;
  end if;
  -- The speech belongs to the speaker who was going to give it.
  if new.speaker_id is distinct from old.speaker_id and new.speech_id is not distinct from old.speech_id then
    new.speech_id := null;
  end if;
  return new;
end;
$$;
create trigger events_clear_speaker_yes before update on masjid_calendar.events
  for each row execute function masjid_calendar.clear_speaker_yes();

-- --------------------------------------------------- who was told about what
-- key: an occurrence of a weekly time ("<slot>|<date>") or a talk without a speaker (its id).
create table masjid_calendar.open_date_notices (
  key        text not null,
  speaker_id uuid not null references masjid_calendar.speakers (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (key, speaker_id)
);
create table masjid_calendar.masjid_open_notices (
  key        text primary key,
  created_at timestamptz not null default now()
);

-- --------------------------------------------------------------------- RLS
alter table masjid_calendar.settings            enable row level security;
alter table masjid_calendar.speaker_masjids     enable row level security;
alter table masjid_calendar.speaker_time_off    enable row level security;
alter table masjid_calendar.date_requests       enable row level security;
alter table masjid_calendar.speeches            enable row level security;
alter table masjid_calendar.speech_files        enable row level security;
alter table masjid_calendar.open_date_notices   enable row level security;
alter table masjid_calendar.masjid_open_notices enable row level security;

create policy settings_read  on masjid_calendar.settings for select to authenticated using ((select masjid_calendar.can_view()));
create policy settings_write on masjid_calendar.settings for update to authenticated
  using (masjid_calendar.is_organizer()) with check (masjid_calendar.is_organizer());

do $$
declare t text;
begin
  foreach t in array array['speaker_masjids', 'speaker_time_off'] loop
    execute format('create policy %1$s_organizers on masjid_calendar.%1$s for all to authenticated using ((select masjid_calendar.is_organizer())) with check ((select masjid_calendar.is_organizer()))', t);
    execute format('create policy %1$s_own on masjid_calendar.%1$s for all to authenticated using (speaker_id = (select masjid_calendar.my_speaker_id())) with check (speaker_id = (select masjid_calendar.my_speaker_id()))', t);
  end loop;
end $$;

-- Requests change only through the functions below.
create policy date_requests_read on masjid_calendar.date_requests for select to authenticated
  using ((select masjid_calendar.is_organizer()) or speaker_id = (select masjid_calendar.my_speaker_id()));

create policy speeches_read on masjid_calendar.speeches for select to authenticated
  using ((shared and (select masjid_calendar.can_view())) or speaker_id = (select masjid_calendar.my_speaker_id()) or (select masjid_calendar.is_organizer()));
create policy speeches_update on masjid_calendar.speeches for update to authenticated
  using (speaker_id = (select masjid_calendar.my_speaker_id()) or (select masjid_calendar.is_organizer()))
  with check (speaker_id = (select masjid_calendar.my_speaker_id()) or (select masjid_calendar.is_organizer()));
create policy speeches_delete on masjid_calendar.speeches for delete to authenticated
  using (speaker_id = (select masjid_calendar.my_speaker_id()) or (select masjid_calendar.is_organizer()));
-- A file is as readable as its speech (the subquery runs under speeches' own rules).
create policy speech_files_read on masjid_calendar.speech_files for select to authenticated
  using (exists (select 1 from masjid_calendar.speeches s where s.id = speech_id));
-- open_date_notices and masjid_open_notices: no policies, only the functions below touch them.

grant select, update on masjid_calendar.settings to authenticated;
grant select, insert, delete on masjid_calendar.speaker_masjids, masjid_calendar.speaker_time_off to authenticated;
grant select on masjid_calendar.date_requests, masjid_calendar.speeches, masjid_calendar.speech_files to authenticated;
grant update (title, topic_id, shared) on masjid_calendar.speeches to authenticated;
grant delete on masjid_calendar.speeches to authenticated;
grant all on masjid_calendar.settings, masjid_calendar.speaker_masjids, masjid_calendar.speaker_time_off, masjid_calendar.date_requests,
  masjid_calendar.speeches, masjid_calendar.speech_files, masjid_calendar.open_date_notices, masjid_calendar.masjid_open_notices to service_role;

-- -------------------------------------------------------------- open dates
create or replace function masjid_calendar.local_today()
returns date language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$ select (now() at time zone (select time_zone from masjid_calendar.settings))::date $$;

-- Whether a weekly time falls on a date. Same rules as slotMatches() in src/lib/recurrence.ts.
create or replace function masjid_calendar.slot_on(s masjid_calendar.recurring_slots, d date)
returns boolean language sql immutable
as $$
  select s.active and d >= s.starts_on and (s.ends_on is null or d <= s.ends_on) and extract(dow from d) = s.weekday
    and case s.frequency
      when 'biweekly' then ((d - (s.starts_on + ((s.weekday - extract(dow from s.starts_on)::int + 7) % 7))) / 7) % 2 = 0
      when 'monthly' then case when coalesce(s.week_of_month, 1) = 5
        then extract(month from d + 7) <> extract(month from d)
        else ceil(extract(day from d) / 7.0) = coalesce(s.week_of_month, 1) end
      else true end;
$$;

-- Dates that need a speaker: weekly times nobody has, and talks without a speaker.
create or replace function masjid_calendar.open_dates(p_from date, p_to date)
returns table (key text, masjid_id uuid, slot_id uuid, slot_date date, event_id uuid, starts_at timestamptz, ends_at timestamptz, label text, kind text)
language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
  with o as (
    select s.id || '|' || d::date as key, s.masjid_id, s.id as slot_id, d::date as slot_date, null::uuid as event_id,
           (d::date + s.start_time) at time zone c.time_zone as starts_at,
           (d::date + s.start_time) at time zone c.time_zone + make_interval(mins => s.duration_min) as ends_at,
           s.label, s.kind
    from masjid_calendar.settings c, masjid_calendar.recurring_slots s
    join masjid_calendar.masjids m on m.id = s.masjid_id and m.active,
    generate_series(p_from::timestamp, p_to::timestamp, '1 day') d
    where masjid_calendar.slot_on(s, d::date)
      -- Any entry for that date reserves it, drafts and cancellations too.
      and not exists (select 1 from masjid_calendar.events e where e.slot_id = s.id and e.slot_date = d::date)
  )
  select o.* from o
  where o.starts_at > now()
    and not exists (select 1 from masjid_calendar.events e where e.masjid_id = o.masjid_id and e.status in ('held', 'confirmed')
                    and tstzrange(e.starts_at, e.ends_at) && tstzrange(o.starts_at, o.ends_at))
  union all
  select e.id::text, e.masjid_id, e.slot_id, e.slot_date, e.id, e.starts_at, e.ends_at, e.title, e.kind
  from masjid_calendar.events e, masjid_calendar.settings c
  where e.status in ('held', 'confirmed') and e.speaker_id is null and e.outside_speaker is null and e.starts_at > now()
    and (e.starts_at at time zone c.time_zone)::date between p_from and p_to;
$$;

-- The same, for the pages (up to half a year ahead).
create or replace function masjid_calendar.list_open_dates(p_days integer default 56)
returns table (key text, masjid_id uuid, slot_id uuid, slot_date date, event_id uuid, starts_at timestamptz, ends_at timestamptz, label text, kind text)
language plpgsql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  if not masjid_calendar.can_view() then return; end if;
  return query select o.* from masjid_calendar.open_dates(masjid_calendar.local_today(), masjid_calendar.local_today() + least(greatest(p_days, 0), 182)) o
    order by o.starts_at, o.key;
end;
$$;

-- ---------------------------------------------------------------- who hears
-- The admins and any organizer on that masjid's list; everyone when that leaves nobody.
create or replace function masjid_calendar.tell_organizers(p_kind text, p_masjid uuid, p_payload jsonb)
returns void language sql security definer
set search_path = masjid_calendar, pg_temp
as $$
  insert into masjid_calendar.outbox (kind, audience, to_email, masjid_id, payload)
  select distinct p_kind, 'organizer', lower(o.email), p_masjid, p_payload
  from masjid_calendar.organizers o
  where o.role = 'admin'
     or exists (select 1 from masjid_calendar.masjid_people p where p.masjid_id = p_masjid and p.email = lower(o.email))
     or not exists (select 1 from masjid_calendar.organizers a where a.role = 'admin');
$$;

create or replace function masjid_calendar.tell_speaker(p_kind text, p_speaker uuid, p_masjid uuid, p_payload jsonb)
returns void language sql security definer
set search_path = masjid_calendar, pg_temp
as $$
  insert into masjid_calendar.outbox (kind, audience, to_email, masjid_id, payload)
  select p_kind, 'speaker', lower(trim(email)), p_masjid, p_payload
  from masjid_calendar.speakers where id = p_speaker and active and trim(coalesce(email, '')) <> '';
$$;

create or replace function masjid_calendar.request_payload(r masjid_calendar.date_requests)
returns jsonb language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
  select jsonb_build_object('title', coalesce(r.topic, 'Talk'), 'starts_at', r.starts_at, 'ends_at', r.ends_at,
    'masjid', (select name from masjid_calendar.masjids where id = r.masjid_id),
    'speaker', (select concat_ws(' ', title, full_name) from masjid_calendar.speakers where id = r.speaker_id),
    'was', r.asked_at, 'note', r.note, 'reason', r.answer_note);
$$;

-- Held for the length of a booking, so two people cannot take the same time.
create or replace function masjid_calendar.lock_for_booking(p_masjid uuid, p_speaker uuid)
returns void language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  perform 1 from masjid_calendar.masjid_links where masjid_id = p_masjid for update;
  perform 1 from masjid_calendar.speakers where id = p_speaker for no key update;
end;
$$;

create or replace function masjid_calendar.speaker_busy(p_speaker uuid, p_from timestamptz, p_to timestamptz, p_except uuid default null)
returns boolean language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
  select exists (select 1 from masjid_calendar.events e where e.speaker_id = p_speaker and e.status in ('held', 'confirmed')
                 and e.id is distinct from p_except and tstzrange(e.starts_at, e.ends_at) && tstzrange(p_from, p_to));
$$;

create or replace function masjid_calendar.speaker_away(p_speaker uuid, p_at timestamptz)
returns boolean language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
  select exists (select 1 from masjid_calendar.speaker_time_off t, masjid_calendar.settings c
                 where t.speaker_id = p_speaker and (p_at at time zone c.time_zone)::date between t.starts_on and t.ends_on);
$$;

-- ---------------------------------------------------- what a speaker can do
-- The signed-in speaker, or an error.
create or replace function masjid_calendar.speaker_or_fail()
returns uuid language plpgsql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
declare v uuid := masjid_calendar.my_speaker_id();
begin
  if v is null then raise exception 'Only speakers can do this' using errcode = '42501'; end if;
  return v;
end;
$$;

-- "I'll take it": first come, first served. A weekly time becomes a booking the
-- masjid is asked about; a talk that lost its speaker keeps the masjid's yes.
create or replace function masjid_calendar.take_open_date(p_key text)
returns jsonb language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_me uuid := masjid_calendar.speaker_or_fail();
  v_last date := masjid_calendar.local_today() + 182;
  o record;
  v_id uuid;
begin
  select * into o from masjid_calendar.open_dates(masjid_calendar.local_today(), v_last) d where d.key = p_key;
  if not found then return jsonb_build_object('result', 'taken'); end if;
  perform masjid_calendar.lock_for_booking(o.masjid_id, v_me);
  -- Look again: someone may have taken it while we waited.
  select * into o from masjid_calendar.open_dates(masjid_calendar.local_today(), v_last) d where d.key = p_key;
  if not found then return jsonb_build_object('result', 'taken'); end if;
  if masjid_calendar.speaker_away(v_me, o.starts_at) then return jsonb_build_object('result', 'away'); end if;
  if masjid_calendar.speaker_busy(v_me, o.starts_at, o.ends_at) then return jsonb_build_object('result', 'busy'); end if;

  if o.event_id is not null then
    update masjid_calendar.events set speaker_id = v_me, speaker_confirmed_at = now()
    where id = o.event_id and speaker_id is null and outside_speaker is null returning id into v_id;
    if v_id is null then return jsonb_build_object('result', 'taken'); end if;
  else
    insert into masjid_calendar.events (masjid_id, speaker_id, slot_id, slot_date, title, kind, starts_at, ends_at, status, speaker_confirmed_at)
    values (o.masjid_id, v_me, o.slot_id, o.slot_date, o.label, o.kind, o.starts_at, o.ends_at, 'held', now())
    returning id into v_id;
  end if;
  return jsonb_build_object('result', 'ok', 'event_id', v_id);
exception when unique_violation then return jsonb_build_object('result', 'taken');
end;
$$;

create or replace function masjid_calendar.confirm_attendance(p_event uuid)
returns boolean language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  update masjid_calendar.events set speaker_confirmed_at = now()
  where id = p_event and speaker_id = masjid_calendar.speaker_or_fail() and status in ('held', 'confirmed') and starts_at > now();
  return found;
end;
$$;

-- "I can't make it": the date opens again and the organizers hear why.
create or replace function masjid_calendar.release_talk(p_event uuid, p_reason text default null)
returns boolean language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_me  uuid := masjid_calendar.speaker_or_fail();
  e     masjid_calendar.events;
  v_key text;
begin
  select * into e from masjid_calendar.events
  where id = p_event and speaker_id = v_me and status in ('held', 'confirmed') and starts_at > now() for update;
  if not found then return false; end if;
  perform masjid_calendar.tell_organizers('gave_back', e.masjid_id,
    masjid_calendar.talk_payload(e) || jsonb_build_object('reason', left(nullif(trim(coalesce(p_reason, '')), ''), 500)));

  if e.status = 'confirmed' then
    -- The masjid said yes to the date, so it stays and only needs a new speaker.
    update masjid_calendar.events set speaker_id = null, topic_id = null where id = e.id;
    v_key := e.id::text;
  elsif e.slot_id is not null then
    delete from masjid_calendar.events where id = e.id;
    v_key := e.slot_id || '|' || e.slot_date;
  else
    update masjid_calendar.events set status = 'cancelled' where id = e.id;
    return true;
  end if;
  -- Everyone else is told it is open again.
  delete from masjid_calendar.open_date_notices where key = v_key;
  insert into masjid_calendar.open_date_notices (key, speaker_id) values (v_key, v_me);
  return true;
end;
$$;

-- What just became visible on a speaker's own page is not news to them.
create or replace function masjid_calendar.on_masjid_chosen()
returns trigger language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  insert into masjid_calendar.open_date_notices (key, speaker_id)
  select o.key, new.speaker_id
  from masjid_calendar.settings c, masjid_calendar.open_dates(masjid_calendar.local_today(), masjid_calendar.local_today() + c.tell_speakers_days) o
  where o.masjid_id = new.masjid_id
  on conflict do nothing;
  return null;
end;
$$;
create trigger speaker_masjids_seen after insert on masjid_calendar.speaker_masjids
  for each row execute function masjid_calendar.on_masjid_chosen();

create or replace function masjid_calendar.update_my_profile(
  p_full_name text, p_title text, p_bio text, p_languages text[], p_phone text, p_email_open_dates boolean)
returns void language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  if char_length(trim(coalesce(p_full_name, ''))) not between 1 and 100 then raise exception 'Enter your name' using errcode = '22023'; end if;
  if char_length(p_title) > 50 or char_length(p_bio) > 2000 or char_length(p_phone) > 50 or cardinality(p_languages) > 20 then
    raise exception 'That is too long' using errcode = '22023';
  end if;
  update masjid_calendar.speakers
  set full_name = trim(p_full_name), title = nullif(trim(p_title), ''), bio = nullif(trim(p_bio), ''),
      languages = coalesce(p_languages, '{}'), phone = nullif(trim(p_phone), ''), email_open_dates = coalesce(p_email_open_dates, true)
  where id = masjid_calendar.speaker_or_fail();
end;
$$;

-- ------------------------------------------------- asking for another date
create or replace function masjid_calendar.request_date(p_masjid uuid, p_starts_at timestamptz, p_ends_at timestamptz, p_topic text default null, p_note text default null)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_me uuid := masjid_calendar.speaker_or_fail();
  r    masjid_calendar.date_requests;
begin
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at or p_ends_at > p_starts_at + interval '12 hours'
     or p_starts_at <= now() or p_starts_at > now() + interval '1 year' then return 'bad_time'; end if;
  if not exists (select 1 from masjid_calendar.masjids where id = p_masjid and active) then return 'bad_masjid'; end if;
  perform 1 from masjid_calendar.speakers where id = v_me for no key update;
  if masjid_calendar.speaker_busy(v_me, p_starts_at, p_ends_at) then return 'busy'; end if;
  if exists (select 1 from masjid_calendar.events e where e.masjid_id = p_masjid and e.status in ('held', 'confirmed')
             and tstzrange(e.starts_at, e.ends_at) && tstzrange(p_starts_at, p_ends_at)) then return 'overlap'; end if;
  if exists (select 1 from masjid_calendar.date_requests q where q.speaker_id = v_me and q.masjid_id = p_masjid
             and q.status in ('pending', 'countered') and q.starts_at = p_starts_at) then return 'duplicate'; end if;
  if (select count(*) from masjid_calendar.date_requests q where q.speaker_id = v_me and q.status = 'pending') >= 20 then return 'too_many'; end if;
  insert into masjid_calendar.date_requests (speaker_id, masjid_id, starts_at, ends_at, asked_at, topic, note)
  values (v_me, p_masjid, p_starts_at, p_ends_at, p_starts_at,
          nullif(regexp_replace(trim(coalesce(p_topic, '')), '\s+', ' ', 'g'), ''), nullif(trim(coalesce(p_note, '')), ''))
  returning * into r;
  perform masjid_calendar.tell_organizers('date_request', p_masjid, masjid_calendar.request_payload(r));
  return 'ok';
end;
$$;

-- Turns an agreed request into a booking the masjid is asked about.
create or replace function masjid_calendar.book_request(r masjid_calendar.date_requests)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  o    record;
  v_id uuid;
begin
  if r.starts_at <= now() then return 'past'; end if;
  perform masjid_calendar.lock_for_booking(r.masjid_id, r.speaker_id);
  if masjid_calendar.speaker_busy(r.speaker_id, r.starts_at, r.ends_at) then return 'busy'; end if;
  if exists (select 1 from masjid_calendar.events e where e.masjid_id = r.masjid_id and e.status in ('held', 'confirmed')
             and tstzrange(e.starts_at, e.ends_at) && tstzrange(r.starts_at, r.ends_at)) then return 'overlap'; end if;
  -- An open weekly time then is filled by this talk, or it would still look open.
  select d.* into o from masjid_calendar.settings c,
    masjid_calendar.open_dates((r.starts_at at time zone c.time_zone)::date, (r.starts_at at time zone c.time_zone)::date) d
  where d.slot_id is not null and d.event_id is null and d.masjid_id = r.masjid_id
    and tstzrange(d.starts_at, d.ends_at) && tstzrange(r.starts_at, r.ends_at)
  order by d.starts_at limit 1;
  insert into masjid_calendar.events (masjid_id, speaker_id, slot_id, slot_date, title, kind, starts_at, ends_at, status, speaker_confirmed_at)
  values (r.masjid_id, r.speaker_id, o.slot_id, o.slot_date, coalesce(r.topic, o.label, 'Talk'), coalesce(o.kind, 'lecture'), r.starts_at, r.ends_at, 'held', now())
  returning id into v_id;
  if r.topic is not null then perform masjid_calendar.choose_talk_topic(v_id, null, r.topic); end if;
  update masjid_calendar.date_requests set status = 'approved', event_id = v_id, answered_at = now() where id = r.id;
  return 'ok';
exception when unique_violation then return 'overlap';
end;
$$;

-- An organizer says yes, says no, or suggests another time (and masjid).
create or replace function masjid_calendar.answer_date_request(
  p_id uuid, p_answer text, p_note text default null, p_masjid uuid default null, p_starts_at timestamptz default null, p_ends_at timestamptz default null)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare r masjid_calendar.date_requests;
begin
  if not masjid_calendar.is_organizer() then raise exception 'Only organizers can do this' using errcode = '42501'; end if;
  select * into r from masjid_calendar.date_requests where id = p_id for update;
  if not found or r.status not in ('pending', 'countered') then return 'answered'; end if;
  if p_answer = 'approve' then
    if r.status <> 'pending' then return 'answered'; end if; -- the speaker has our suggestion to answer
    return masjid_calendar.book_request(r);
  elsif p_answer = 'decline' then
    update masjid_calendar.date_requests set status = 'declined', answer_note = nullif(trim(p_note), ''), answered_at = now() where id = p_id returning * into r;
    perform masjid_calendar.tell_speaker('request_declined', r.speaker_id, r.masjid_id, masjid_calendar.request_payload(r));
  elsif p_answer = 'counter' then
    if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at or p_ends_at > p_starts_at + interval '12 hours'
       or p_starts_at <= now() or p_starts_at > now() + interval '1 year' then return 'bad_time'; end if;
    if masjid_calendar.speaker_busy(r.speaker_id, p_starts_at, p_ends_at) then return 'busy'; end if;
    if exists (select 1 from masjid_calendar.events e where e.masjid_id = coalesce(p_masjid, r.masjid_id) and e.status in ('held', 'confirmed')
               and tstzrange(e.starts_at, e.ends_at) && tstzrange(p_starts_at, p_ends_at)) then return 'overlap'; end if;
    update masjid_calendar.date_requests
    set status = 'countered', masjid_id = coalesce(p_masjid, masjid_id), starts_at = p_starts_at, ends_at = p_ends_at, answer_note = nullif(trim(p_note), ''), answered_at = now()
    where id = p_id returning * into r;
    perform masjid_calendar.tell_speaker('request_countered', r.speaker_id, r.masjid_id, masjid_calendar.request_payload(r));
  else return 'bad_answer';
  end if;
  return 'ok';
end;
$$;

-- The speaker accepts the suggested date, or drops the request.
create or replace function masjid_calendar.settle_date_request(p_id uuid, p_accept boolean)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_me uuid := masjid_calendar.speaker_or_fail();
  r    masjid_calendar.date_requests;
begin
  select * into r from masjid_calendar.date_requests where id = p_id and speaker_id = v_me for update;
  if not found or r.status not in ('pending', 'countered') then return 'answered'; end if;
  if p_accept then
    if r.status <> 'countered' then return 'answered'; end if;
    return masjid_calendar.book_request(r);
  end if;
  update masjid_calendar.date_requests set status = 'withdrawn', answered_at = now() where id = p_id;
  if r.status = 'countered' then
    perform masjid_calendar.tell_organizers('suggestion_declined', r.masjid_id, masjid_calendar.request_payload(r));
  end if;
  return 'ok';
end;
$$;

-- ---------------------------------------------------------------- speeches
-- Stores a speech for the signed-in speaker, and puts it on their talk when one is named.
create or replace function masjid_calendar.save_speech(
  p_title text, p_file_name text, p_file_type text, p_content text, p_shared boolean default true, p_topic uuid default null, p_event uuid default null)
returns uuid language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_me    uuid := masjid_calendar.speaker_or_fail();
  v_topic uuid := p_topic;
  v_bytes bytea := decode(p_content, 'base64');
  v_id    uuid;
begin
  if (select count(*) from masjid_calendar.speeches where speaker_id = v_me) >= 200 then
    raise exception 'You have 200 speeches saved. Remove one first.' using errcode = '22023';
  end if;
  if p_event is not null then
    select coalesce(v_topic, topic_id) into v_topic from masjid_calendar.events where id = p_event and speaker_id = v_me;
    if not found then raise exception 'You can only add a speech to your own talks' using errcode = '42501'; end if;
  end if;
  insert into masjid_calendar.speeches (speaker_id, topic_id, title, shared, file_name, file_type, file_size)
  values (v_me, v_topic, trim(p_title), coalesce(p_shared, true), p_file_name, p_file_type, octet_length(v_bytes)) returning id into v_id;
  insert into masjid_calendar.speech_files (speech_id, content) values (v_id, v_bytes);
  if p_event is not null then update masjid_calendar.events set speech_id = v_id where id = p_event; end if;
  return v_id;
end;
$$;

-- Puts a stored speech (their own, or one another speaker shares) on a talk; null takes it off.
create or replace function masjid_calendar.use_speech(p_event uuid, p_speech uuid)
returns void language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_me uuid := masjid_calendar.my_speaker_id();
  v_topic uuid;
begin
  if not masjid_calendar.is_organizer() and not exists (select 1 from masjid_calendar.events where id = p_event and speaker_id = v_me) then
    raise exception 'You can only choose speeches for your own talks' using errcode = '42501';
  end if;
  if p_speech is not null then
    select topic_id into v_topic from masjid_calendar.speeches
    where id = p_speech and (shared or speaker_id = v_me or masjid_calendar.is_organizer());
    if not found then raise exception 'That speech is no longer available' using errcode = '22023'; end if;
  end if;
  update masjid_calendar.events set speech_id = p_speech, topic_id = coalesce(topic_id, v_topic) where id = p_event;
end;
$$;

-- The file, for whoever may read its speech (runs as the caller).
create or replace function masjid_calendar.speech_content(p_speech uuid)
returns text language sql stable
set search_path = masjid_calendar, pg_temp
as $$ select encode(content, 'base64') from masjid_calendar.speech_files where speech_id = p_speech $$;

-- ------------------------------------------------------------ the app's jobs
-- Every few minutes, in the daytime: one email to each speaker with the dates
-- that newly need someone at the masjids they chose.
create or replace function masjid_calendar.queue_open_dates(p_secret text)
returns integer language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  c       masjid_calendar.settings;
  v_today date := masjid_calendar.local_today();
  n       integer;
begin
  perform masjid_calendar.check_notify_secret(p_secret);
  select * into c from masjid_calendar.settings;
  -- A date that was filled and opens again is news again.
  delete from masjid_calendar.open_date_notices x
  where x.key not in (select o.key from masjid_calendar.open_dates(v_today, v_today + greatest(c.tell_speakers_days, 90)) o);
  if not c.tell_speakers or extract(hour from now() at time zone c.time_zone) not between c.from_hour and c.until_hour - 1 then return 0; end if;

  with fresh as (
    insert into masjid_calendar.open_date_notices (key, speaker_id)
    select o.key, s.id
    from masjid_calendar.open_dates(v_today, v_today + c.tell_speakers_days) o
    join masjid_calendar.speaker_masjids sm on sm.masjid_id = o.masjid_id
    join masjid_calendar.speakers s on s.id = sm.speaker_id and s.active and s.email_open_dates and trim(coalesce(s.email, '')) <> ''
    where not masjid_calendar.speaker_away(s.id, o.starts_at)
      -- Not to someone already speaking that day.
      and not exists (select 1 from masjid_calendar.events e where e.speaker_id = s.id and e.status in ('held', 'confirmed')
                      and (e.starts_at at time zone c.time_zone)::date = (o.starts_at at time zone c.time_zone)::date)
    on conflict do nothing
    returning key, speaker_id
  ), mail as (
    insert into masjid_calendar.outbox (kind, audience, to_email, payload)
    select 'open_dates', 'speaker', lower(trim(s.email)),
      jsonb_build_object('title', min(o.label), 'starts_at', min(o.starts_at), 'ends_at', min(o.ends_at), 'speaker', concat_ws(' ', s.title, s.full_name),
        'dates', jsonb_agg(jsonb_build_object('starts_at', o.starts_at, 'ends_at', o.ends_at, 'label', o.label, 'masjid', m.name) order by o.starts_at, m.name))
    from fresh f
    join masjid_calendar.open_dates(v_today, v_today + c.tell_speakers_days) o on o.key = f.key
    join masjid_calendar.masjids m on m.id = o.masjid_id
    join masjid_calendar.speakers s on s.id = f.speaker_id
    group by s.id, s.email, s.title, s.full_name
    returning 1
  )
  select count(*) into n from mail;
  return n;
end;
$$;

-- Once a day: one email to each masjid's own people about dates that are close
-- and still open. From their link they can say they already have someone.
create or replace function masjid_calendar.queue_open_week(p_secret text)
returns integer language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  c       masjid_calendar.settings;
  v_today date := masjid_calendar.local_today();
  r       record;
  n       integer := 0;
begin
  perform masjid_calendar.check_notify_secret(p_secret);
  select * into c from masjid_calendar.settings;
  delete from masjid_calendar.masjid_open_notices x
  where x.key not in (select o.key from masjid_calendar.open_dates(v_today, v_today + 31) o);
  if not c.tell_leaders then return 0; end if;
  for r in
    with fresh as (
      insert into masjid_calendar.masjid_open_notices (key)
      select o.key from masjid_calendar.open_dates(v_today, v_today + c.tell_leaders_days) o
      where exists (select 1 from masjid_calendar.masjid_people p where p.masjid_id = o.masjid_id and p.confirms)
      on conflict do nothing returning key
    )
    select o.masjid_id, jsonb_build_object('title', min(o.label), 'starts_at', min(o.starts_at), 'ends_at', min(o.ends_at), 'masjid', m.name,
      'dates', jsonb_agg(jsonb_build_object('starts_at', o.starts_at, 'ends_at', o.ends_at, 'label', o.label, 'masjid', m.name) order by o.starts_at)) as payload
    from fresh f
    join masjid_calendar.open_dates(v_today, v_today + c.tell_leaders_days) o on o.key = f.key
    join masjid_calendar.masjids m on m.id = o.masjid_id
    group by o.masjid_id, m.name
  loop
    perform masjid_calendar.tell_contact('open_week', r.masjid_id, r.payload);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- --------------------------------------------------------------- who may call
revoke all on function masjid_calendar.clear_speaker_yes(), masjid_calendar.local_today(),
  masjid_calendar.slot_on(masjid_calendar.recurring_slots, date), masjid_calendar.open_dates(date, date), masjid_calendar.list_open_dates(integer),
  masjid_calendar.tell_organizers(text, uuid, jsonb), masjid_calendar.tell_speaker(text, uuid, uuid, jsonb),
  masjid_calendar.request_payload(masjid_calendar.date_requests), masjid_calendar.lock_for_booking(uuid, uuid),
  masjid_calendar.speaker_busy(uuid, timestamptz, timestamptz, uuid), masjid_calendar.speaker_away(uuid, timestamptz),
  masjid_calendar.speaker_or_fail(), masjid_calendar.take_open_date(text), masjid_calendar.confirm_attendance(uuid),
  masjid_calendar.release_talk(uuid, text), masjid_calendar.on_masjid_chosen(),
  masjid_calendar.update_my_profile(text, text, text, text[], text, boolean),
  masjid_calendar.request_date(uuid, timestamptz, timestamptz, text, text), masjid_calendar.book_request(masjid_calendar.date_requests),
  masjid_calendar.answer_date_request(uuid, text, text, uuid, timestamptz, timestamptz), masjid_calendar.settle_date_request(uuid, boolean),
  masjid_calendar.save_speech(text, text, text, text, boolean, uuid, uuid), masjid_calendar.use_speech(uuid, uuid),
  masjid_calendar.speech_content(uuid), masjid_calendar.queue_open_dates(text), masjid_calendar.queue_open_week(text)
  from public, anon, authenticated;
grant execute on function masjid_calendar.list_open_dates(integer), masjid_calendar.take_open_date(text), masjid_calendar.confirm_attendance(uuid),
  masjid_calendar.release_talk(uuid, text), masjid_calendar.update_my_profile(text, text, text, text[], text, boolean),
  masjid_calendar.request_date(uuid, timestamptz, timestamptz, text, text),
  masjid_calendar.answer_date_request(uuid, text, text, uuid, timestamptz, timestamptz), masjid_calendar.settle_date_request(uuid, boolean),
  masjid_calendar.save_speech(text, text, text, text, boolean, uuid, uuid), masjid_calendar.use_speech(uuid, uuid), masjid_calendar.speech_content(uuid)
  to authenticated;
-- The jobs check their own secret.
grant execute on function masjid_calendar.queue_open_dates(text), masjid_calendar.queue_open_week(text) to anon, authenticated;
grant all on all functions in schema masjid_calendar to service_role;

notify pgrst, 'reload schema';
