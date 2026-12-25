-- A booking is on hold until the masjid's own contact confirms it.
--
-- Masjids book speakers by phone and in person too, so an open date here may
-- already be taken. Each masjid gets one private link where its contact, without
-- an account, confirms a held date, says it already has someone (which records
-- that booking), or marks other dates it has filled.
--
-- Safe with the code already live: that code never writes 'held', and nothing
-- is emailed until the app is given its email settings.

set search_path = masjid_calendar, extensions, public;

-- --------------------------------------------------------------- the talk
alter table masjid_calendar.events drop constraint events_status_check;
alter table masjid_calendar.events add constraint events_status_check
  check (status in ('draft', 'held', 'confirmed', 'cancelled'));

-- Someone the masjid booked itself, who has no speaker profile here.
alter table masjid_calendar.events
  add column outside_speaker text check (char_length(outside_speaker) between 1 and 100);

-- ------------------------------------------------- the masjid's contact link
-- Separate from masjids, which every speaker can read.
create table masjid_calendar.masjid_links (
  masjid_id  uuid primary key references masjid_calendar.masjids (id) on delete cascade,
  token      text not null unique
             default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  updated_at timestamptz not null default now()
);
insert into masjid_calendar.masjid_links (masjid_id) select id from masjid_calendar.masjids;

create or replace function masjid_calendar.make_masjid_link()
returns trigger language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  insert into masjid_calendar.masjid_links (masjid_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
create trigger masjids_make_link after insert on masjid_calendar.masjids
  for each row execute function masjid_calendar.make_masjid_link();

-- Who hears about a masjid's bookings. Those who confirm also get the question,
-- with the masjid's link; any one of them can answer it.
create table masjid_calendar.masjid_people (
  id         uuid primary key default gen_random_uuid(),
  masjid_id  uuid not null references masjid_calendar.masjids (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 100),
  email      text not null check (char_length(email) between 3 and 200 and email = lower(trim(email))),
  confirms   boolean not null default false,
  created_at timestamptz not null default now(),
  unique (masjid_id, email)
);

-- ------------------------------------------------------- asking the masjid
create table masjid_calendar.booking_requests (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references masjid_calendar.events (id) on delete cascade,
  speaker_id    uuid references masjid_calendar.speakers (id) on delete set null,
  created_at    timestamptz not null default now(),
  last_asked_at timestamptz,               -- null: nobody there to ask by email yet
  reminders     smallint not null default 0,
  escalated_at  timestamptz,               -- organizers were told nobody answered
  answered_at   timestamptz,
  answer        text check (answer in ('confirmed', 'taken', 'organizer', 'withdrawn')),
  check ((answer is null) = (answered_at is null))
);
create unique index booking_requests_one_open on masjid_calendar.booking_requests (event_id) where answer is null;

-- ---------------------------------------------------------- emails to send
-- Rows are complete in themselves: the talk may be gone by the time one is sent.
create table masjid_calendar.outbox (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null,
  audience   text not null check (audience in ('contact', 'person', 'organizer', 'speaker')),
  to_email   text not null,
  masjid_id  uuid,                         -- no foreign key: deleting a masjid deletes its talks, which queues mail
  payload    jsonb not null,
  invite     jsonb,                        -- a calendar invitation to attach: method, sequence, and the talk as it stood
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  attempts   smallint not null default 0,
  sent_at    timestamptz,
  error      text
);
create index outbox_unsent_idx on masjid_calendar.outbox (created_at) where sent_at is null;

-- Whose calendar holds which talk, as last sent. A calendar only accepts a change
-- that carries a higher sequence, and a cancellation has to describe what it
-- cancels, so this outlives the talk (no foreign key).
create table masjid_calendar.invites (
  event_id  uuid not null,
  email     text not null,
  audience  text not null check (audience in ('person', 'speaker')),
  masjid_id uuid,
  sequence  integer not null default 0,
  active    boolean not null default true,
  talk      jsonb not null,
  primary key (event_id, email)
);

-- Reminders already queued. A talk that moves gets new ones for its new time.
create table masjid_calendar.talk_reminders (
  event_id  uuid not null references masjid_calendar.events (id) on delete cascade,
  starts_at timestamptz not null,
  kind      text not null check (kind in ('tomorrow', 'soon')),
  primary key (event_id, starts_at, kind)
);

-- SHA-256 (hex) of the secret the app shows to read the outbox (CRON_SECRET).
create table masjid_calendar.notify_config (
  id            boolean primary key default true check (id),
  secret_sha256 text not null
);

alter table masjid_calendar.masjid_links     enable row level security;
alter table masjid_calendar.masjid_people    enable row level security;
alter table masjid_calendar.booking_requests enable row level security;
alter table masjid_calendar.outbox           enable row level security;
alter table masjid_calendar.invites          enable row level security;
alter table masjid_calendar.talk_reminders   enable row level security;
alter table masjid_calendar.notify_config    enable row level security;

create policy masjid_links_read  on masjid_calendar.masjid_links for select to authenticated using (masjid_calendar.is_organizer());
create policy masjid_links_write on masjid_calendar.masjid_links for update to authenticated
  using (masjid_calendar.is_organizer()) with check (masjid_calendar.is_organizer());
create policy masjid_people_all on masjid_calendar.masjid_people for all to authenticated
  using (masjid_calendar.is_organizer()) with check (masjid_calendar.is_organizer());
create policy booking_requests_read on masjid_calendar.booking_requests for select to authenticated using (masjid_calendar.is_organizer());
-- outbox, invites, talk_reminders and notify_config: no policies, only the functions below touch them.
grant select, update on masjid_calendar.masjid_links to authenticated;
grant select, insert, update, delete on masjid_calendar.masjid_people to authenticated;
grant select on masjid_calendar.booking_requests to authenticated;
grant all on masjid_calendar.masjid_links, masjid_calendar.masjid_people, masjid_calendar.booking_requests, masjid_calendar.outbox, masjid_calendar.invites,
  masjid_calendar.talk_reminders, masjid_calendar.notify_config to service_role;

-- ------------------------------------------------------------ queueing mail
create or replace function masjid_calendar.talk_payload(e masjid_calendar.events)
returns jsonb language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
  select jsonb_build_object(
    'title', e.title, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'event_id', e.id,
    'masjid', (select name from masjid_calendar.masjids where id = e.masjid_id),
    'speaker', coalesce((select concat_ws(' ', title, full_name) from masjid_calendar.speakers where id = e.speaker_id), e.outside_speaker));
$$;

-- Those who confirm for the masjid. True when there is someone to ask.
create or replace function masjid_calendar.tell_contact(p_kind text, p_masjid uuid, p_payload jsonb)
returns boolean language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  insert into masjid_calendar.outbox (kind, audience, to_email, masjid_id, payload)
  select p_kind, case when confirms then 'contact' else 'person' end, email, masjid_id, p_payload
  from masjid_calendar.masjid_people
  -- A date that is free again is news for everyone there, not a question.
  where masjid_id = p_masjid and (confirms or p_kind = 'withdrawn');
  return found;
end;
$$;

-- The masjid's people, the admins, and the speaker the news is about; each
-- address once. A masjid with nobody listed falls back to every organizer.
-- 'asked' and 'no_answer' skip those who confirm: they get the question itself.
create or replace function masjid_calendar.tell_people(p_kind text, p_masjid uuid, p_speaker uuid, p_payload jsonb)
returns void language sql security definer
set search_path = masjid_calendar, pg_temp
as $$
  insert into masjid_calendar.outbox (kind, audience, to_email, masjid_id, payload)
  select distinct on (r.email) p_kind, r.audience, r.email, p_masjid, p_payload
  from (
    select 'organizer' as audience, lower(o.email) as email, 1 as rank from masjid_calendar.organizers o
    where o.role = 'admin'
       or exists (select 1 from masjid_calendar.masjid_people p where p.masjid_id = p_masjid and p.email = lower(o.email))
       or not exists (select 1 from masjid_calendar.masjid_people p where p.masjid_id = p_masjid)
       or not exists (select 1 from masjid_calendar.organizers a where a.role = 'admin')
    union all
    select 'speaker', lower(trim(s.email)), 2 from masjid_calendar.speakers s
    where s.id = p_speaker and trim(coalesce(s.email, '')) <> ''
    union all
    select 'person', p.email, 3 from masjid_calendar.masjid_people p where p.masjid_id = p_masjid
  ) r
  where p_kind not in ('asked', 'no_answer')
     or not exists (select 1 from masjid_calendar.masjid_people p where p.masjid_id = p_masjid and p.confirms and p.email = r.email)
  order by r.email, r.rank;
$$;

-- -------------------------------------------- what happens when a talk changes
create or replace function masjid_calendar.clear_outside_speaker()
returns trigger language plpgsql as $$
begin
  if new.speaker_id is not null then new.outside_speaker := null; end if;
  return new;
end;
$$;
create trigger events_clear_outside before insert or update on masjid_calendar.events
  for each row execute function masjid_calendar.clear_outside_speaker();

create or replace function masjid_calendar.on_talk_change()
returns trigger language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_open  masjid_calendar.booking_requests;
  v_asked boolean;
  v_moved boolean;
begin
  if tg_op = 'DELETE' then
    if old.status in ('held', 'confirmed') and old.starts_at > now() and old.outside_speaker is null then
      perform masjid_calendar.tell_contact('withdrawn', old.masjid_id, masjid_calendar.talk_payload(old));
    end if;
    return old;
  end if;

  if new.starts_at <= now() then return new; end if;
  select * into v_open from masjid_calendar.booking_requests where event_id = new.id and answer is null;

  if new.status = 'held' then
    if v_open.id is null then
      v_asked := masjid_calendar.tell_contact('ask', new.masjid_id, masjid_calendar.talk_payload(new)
        || case when tg_op = 'UPDATE' and old.status = 'confirmed' and old.starts_at <> new.starts_at
                then jsonb_build_object('was', old.starts_at) else '{}' end);
      insert into masjid_calendar.booking_requests (event_id, speaker_id, last_asked_at)
      values (new.id, new.speaker_id, case when v_asked then now() end);
      perform masjid_calendar.tell_people('asked', new.masjid_id, new.speaker_id, masjid_calendar.talk_payload(new));
      -- Moved to another masjid: the first one is free again.
      if tg_op = 'UPDATE' and old.status = 'confirmed' and old.masjid_id <> new.masjid_id then
        perform masjid_calendar.tell_contact('withdrawn', old.masjid_id, masjid_calendar.talk_payload(old));
      end if;
    elsif tg_op = 'UPDATE' then
      v_moved := old.masjid_id <> new.masjid_id or old.starts_at <> new.starts_at or old.ends_at <> new.ends_at;
      if v_moved or old.speaker_id is distinct from new.speaker_id then
        if old.masjid_id <> new.masjid_id then
          perform masjid_calendar.tell_contact('withdrawn', old.masjid_id, masjid_calendar.talk_payload(old));
        end if;
        v_asked := masjid_calendar.tell_contact('ask', new.masjid_id, masjid_calendar.talk_payload(new)
          || case when old.starts_at <> new.starts_at and old.masjid_id = new.masjid_id
                  then jsonb_build_object('was', old.starts_at) else '{}' end);
        update masjid_calendar.booking_requests
        set speaker_id = new.speaker_id, last_asked_at = case when v_asked then now() end, reminders = 0, escalated_at = null
        where id = v_open.id;
        perform masjid_calendar.tell_people('asked', new.masjid_id, new.speaker_id, masjid_calendar.talk_payload(new));
      end if;
    end if;
    return new;
  end if;

  -- An organizer settled a held talk by hand (the reply functions close the request first).
  if v_open.id is not null then
    update masjid_calendar.booking_requests
    set answered_at = now(), answer = case when new.status = 'confirmed' then 'organizer' else 'withdrawn' end
    where id = v_open.id;
    if new.status = 'confirmed' then
      perform masjid_calendar.tell_people('confirmed', new.masjid_id, new.speaker_id, masjid_calendar.talk_payload(new));
    else
      perform masjid_calendar.tell_contact('withdrawn', old.masjid_id, masjid_calendar.talk_payload(old));
    end if;
    return new;
  end if;

  if new.outside_speaker is not null then return new; end if;
  if new.status = 'confirmed' then
    if tg_op = 'INSERT' or old.status in ('draft', 'cancelled') then
      if new.speaker_id is null then return new; end if;
      perform masjid_calendar.tell_people('booked', new.masjid_id, new.speaker_id, masjid_calendar.talk_payload(new));
    elsif old.status = 'confirmed' and old.speaker_id is distinct from new.speaker_id then
      if new.speaker_id is not null then
        perform masjid_calendar.tell_people('booked', new.masjid_id, new.speaker_id, masjid_calendar.talk_payload(new));
      end if;
      perform masjid_calendar.tell_contact('speaker_changed', new.masjid_id, masjid_calendar.talk_payload(new));
    end if;
  elsif new.status = 'cancelled' and tg_op = 'UPDATE' and old.status = 'confirmed' then
    perform masjid_calendar.tell_contact('withdrawn', new.masjid_id, masjid_calendar.talk_payload(new));
  end if;
  return new;
end;
$$;
create trigger events_ask_masjid after insert or update on masjid_calendar.events
  for each row execute function masjid_calendar.on_talk_change();
create trigger events_tell_masjid_deleted before delete on masjid_calendar.events
  for each row execute function masjid_calendar.on_talk_change();

-- Someone new confirms for the masjid: ask them about everything already waiting.
create or replace function masjid_calendar.ask_new_contact()
returns trigger language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare e masjid_calendar.events;
begin
  if not new.confirms or (tg_op = 'UPDATE' and old.confirms and old.email = new.email) then return new; end if;
  for e in select ev.* from masjid_calendar.events ev join masjid_calendar.booking_requests r on r.event_id = ev.id
           where r.answer is null and ev.masjid_id = new.masjid_id and ev.starts_at > now()
  loop
    insert into masjid_calendar.outbox (kind, audience, to_email, masjid_id, payload)
    values ('ask', 'contact', new.email, new.masjid_id, masjid_calendar.talk_payload(e));
    update masjid_calendar.booking_requests set last_asked_at = now()
    where event_id = e.id and answer is null and last_asked_at is null;
  end loop;
  return new;
end;
$$;
create trigger masjid_people_ask after insert or update on masjid_calendar.masjid_people
  for each row execute function masjid_calendar.ask_new_contact();

-- ------------------------------------------------------ calendar invitations
-- Who should have a talk on their calendar: its speaker and the masjid's people.
create or replace function masjid_calendar.talk_guests(e masjid_calendar.events)
returns table (audience text, email text) language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
  select distinct on (g.email) g.audience, g.email
  from (
    select 'speaker' as audience, lower(trim(s.email)) as email, 1 as rank from masjid_calendar.speakers s
    where s.id = e.speaker_id and trim(coalesce(s.email, '')) <> ''
    union all
    select 'person', p.email, 2 from masjid_calendar.masjid_people p where p.masjid_id = e.masjid_id
  ) g
  order by g.email, g.rank;
$$;

-- Queues one invitation. It rides along with the news this same change already
-- sends to that address, when there is some, so nobody gets two emails.
create or replace function masjid_calendar.queue_invite(i masjid_calendar.invites, p_kind text)
returns void language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_invite jsonb := jsonb_build_object('method', case when p_kind = 'uninvite' then 'CANCEL' else 'REQUEST' end, 'sequence', i.sequence, 'talk', i.talk);
begin
  update masjid_calendar.outbox set invite = v_invite
  where id = (select o.id from masjid_calendar.outbox o
              where o.created_at = now() and o.to_email = i.email and o.payload ->> 'event_id' = i.event_id::text and o.invite is null
                and o.kind = any (case when p_kind = 'uninvite' then array['withdrawn'] else array['confirmed', 'booked', 'masjid_booked', 'speaker_changed'] end)
              limit 1);
  if not found then
    insert into masjid_calendar.outbox (kind, audience, to_email, masjid_id, payload, invite)
    values (p_kind, i.audience, i.email, i.masjid_id, i.talk, v_invite);
  end if;
end;
$$;

-- Brings people's calendars in line with a talk as it is now: invites, updates
-- or cancels whatever differs from what each person was last sent. Only
-- confirmed talks go on calendars. Does nothing until email is set up.
create or replace function masjid_calendar.sync_invites(p_event uuid, p_only text default null)
returns void language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  e      masjid_calendar.events;
  i      masjid_calendar.invites;
  g      record;
  v_talk jsonb;
  v_on   boolean;
begin
  if not exists (select 1 from masjid_calendar.notify_config) then return; end if;
  select * into e from masjid_calendar.events where id = p_event;
  v_on := found and e.status = 'confirmed' and e.starts_at > now() and (e.speaker_id is not null or e.outside_speaker is not null);

  for i in select * from masjid_calendar.invites n
           where n.event_id = p_event and n.active and (p_only is null or n.email = p_only)
             and (n.talk ->> 'starts_at')::timestamptz > now()
             and not (v_on and n.email in (select t.email from masjid_calendar.talk_guests(e) t))
  loop
    update masjid_calendar.invites n set active = false, sequence = n.sequence + 1
    where n.event_id = i.event_id and n.email = i.email returning * into i;
    perform masjid_calendar.queue_invite(i, 'uninvite');
  end loop;
  if not v_on then return; end if;

  v_talk := masjid_calendar.talk_payload(e) || jsonb_build_object('location',
    (select concat_ws(', ', nullif(trim(name), ''), nullif(trim(address), ''), nullif(trim(city), '')) from masjid_calendar.masjids where id = e.masjid_id));
  for g in select * from masjid_calendar.talk_guests(e) t where p_only is null or t.email = p_only loop
    select * into i from masjid_calendar.invites n where n.event_id = p_event and n.email = g.email;
    if found and i.active and i.talk = v_talk then continue; end if;
    v_on := found and i.active; -- already on their calendar, with something different
    insert into masjid_calendar.invites (event_id, email, audience, masjid_id, talk)
    values (p_event, g.email, g.audience, e.masjid_id, v_talk)
    on conflict (event_id, email) do update
      set audience = excluded.audience, masjid_id = excluded.masjid_id, talk = excluded.talk, active = true, sequence = invites.sequence + 1
    returning * into i;
    perform masjid_calendar.queue_invite(i, case when v_on then 'invite_changed' else 'invite' end);
  end loop;
end;
$$;

-- Deferred to the end of the change, when all its other mail is queued.
create or replace function masjid_calendar.on_talk_invites()
returns trigger language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  perform masjid_calendar.sync_invites(coalesce(new.id, old.id));
  return null;
end;
$$;
create constraint trigger events_sync_invites after insert or update or delete on masjid_calendar.events
  deferrable initially deferred for each row execute function masjid_calendar.on_talk_invites();

-- Someone joins or leaves a masjid's list, or a speaker's address changes.
create or replace function masjid_calendar.on_guest_change()
returns trigger language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare v_event uuid; v_email text;
begin
  if tg_op = 'UPDATE' and new.email is not distinct from old.email then return null; end if;
  foreach v_email in array array_remove(array[lower(trim(old.email)), lower(trim(new.email))], null) loop
    for v_event in select e.id from masjid_calendar.events e
                   where e.starts_at > now() and e.status = 'confirmed'
                     and case tg_table_name when 'speakers' then e.speaker_id = coalesce(new.id, old.id)
                         else e.masjid_id = (coalesce(to_jsonb(new), to_jsonb(old)) ->> 'masjid_id')::uuid end
                   order by e.starts_at
    loop
      perform masjid_calendar.sync_invites(v_event, v_email);
    end loop;
  end loop;
  return null;
end;
$$;
create trigger masjid_people_invites after insert or update or delete on masjid_calendar.masjid_people
  for each row execute function masjid_calendar.on_guest_change();
create trigger speakers_invites after update of email on masjid_calendar.speakers
  for each row execute function masjid_calendar.on_guest_change();

-- --------------------------------------------- the masjid's page (no sign-in)
create or replace function masjid_calendar.link_masjid(p_token text)
returns uuid language plpgsql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
declare v uuid;
begin
  if p_token is null or length(p_token) <> 64 then return null; end if;
  select masjid_id into v from masjid_calendar.masjid_links where token = p_token;
  return v;
end;
$$;

-- Only this masjid's own schedule. Null for a link that does not work.
create or replace function masjid_calendar.reply_page(p_token text)
returns jsonb language plpgsql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
declare v uuid := masjid_calendar.link_masjid(p_token);
begin
  if v is null then return null; end if;
  return jsonb_build_object(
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
end;
$$;

-- p_starts_at is the time the contact was looking at: if an organizer moved the
-- talk meanwhile, the answer was about another date and does not count.
create or replace function masjid_calendar.reply_to_booking(p_token text, p_event uuid, p_starts_at timestamptz, p_taken_by text default null)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_masjid uuid := masjid_calendar.link_masjid(p_token);
  v_name   text := nullif(regexp_replace(trim(coalesce(p_taken_by, '')), '\s+', ' ', 'g'), '');
  e        masjid_calendar.events;
  v_before jsonb;
begin
  if v_masjid is null then return 'bad_link'; end if;
  if char_length(v_name) > 100 then return 'bad_name'; end if;
  select * into e from masjid_calendar.events where id = p_event and masjid_id = v_masjid for update;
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

-- A date the masjid filled itself, before anyone here asked for it.
create or replace function masjid_calendar.reply_add_booking(
  p_token text, p_name text, p_starts_at timestamptz, p_ends_at timestamptz, p_slot uuid default null, p_slot_date date default null)
returns text language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_masjid uuid := masjid_calendar.link_masjid(p_token);
  v_name   text := nullif(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
  v_slot   masjid_calendar.recurring_slots;
  e        masjid_calendar.events;
begin
  if v_masjid is null then return 'bad_link'; end if;
  if v_name is null or char_length(v_name) > 100 then return 'bad_name'; end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at or p_ends_at > p_starts_at + interval '12 hours'
     or p_starts_at <= now() or p_starts_at > now() + interval '1 year' then return 'bad_time'; end if;
  if p_slot is not null then
    select * into v_slot from masjid_calendar.recurring_slots where id = p_slot and masjid_id = v_masjid and active;
    if not found or p_slot_date is null or extract(dow from p_slot_date) <> v_slot.weekday then return 'bad_time'; end if;
  end if;
  -- One answer at a time per masjid, so two taps cannot both pass the check below.
  perform 1 from masjid_calendar.masjid_links where masjid_id = v_masjid for update;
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

-- ------------------------------------------------- the app's mail deliverer
create or replace function masjid_calendar.check_notify_secret(p_secret text)
returns void language plpgsql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  if p_secret is null or not exists (
    select 1 from masjid_calendar.notify_config where secret_sha256 = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex')
  ) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end;
$$;

-- Hands out unsent mail, once: a claim lasts ten minutes. Mail older than two
-- days is never sent, so turning email on does not release old news.
create or replace function masjid_calendar.claim_outbox(p_secret text)
returns table (id uuid, kind text, audience text, to_email text, payload jsonb, token text, invite jsonb)
language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  perform masjid_calendar.check_notify_secret(p_secret);
  return query
  with mine as (
    select o.id from masjid_calendar.outbox o
    where o.sent_at is null and o.attempts < 5 and o.created_at > now() - interval '2 days'
      and (o.claimed_at is null or o.claimed_at < now() - interval '10 minutes')
      -- A reminder is no use once the talk has begun.
      and (o.kind not in ('tomorrow', 'soon') or (o.payload ->> 'starts_at')::timestamptz > now())
    order by o.created_at limit 40 for update skip locked
  ), taken as (
    update masjid_calendar.outbox o set claimed_at = now(), attempts = o.attempts + 1
    from mine where o.id = mine.id returning o.*
  )
  select t.id, t.kind, t.audience, t.to_email, t.payload, case when t.audience = 'contact' then l.token end, t.invite
  from taken t left join masjid_calendar.masjid_links l on l.masjid_id = t.masjid_id
  order by t.created_at;
end;
$$;

create or replace function masjid_calendar.finish_outbox(p_secret text, p_id uuid, p_error text default null)
returns void language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  perform masjid_calendar.check_notify_secret(p_secret);
  update masjid_calendar.outbox
  set sent_at = case when p_error is null then now() end, error = left(p_error, 500)
  where id = p_id;
end;
$$;

-- Once a day: remind the contact every two days, twice; then tell the
-- organizers to call. Sooner when the talk is within three days, or when the
-- masjid has nobody to ask by email.
create or replace function masjid_calendar.queue_reminders(p_secret text)
returns integer language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  r record;
  e masjid_calendar.events;
  n integer := 0;
begin
  perform masjid_calendar.check_notify_secret(p_secret);
  for r in select q.* from masjid_calendar.booking_requests q join masjid_calendar.events ev on ev.id = q.event_id
           where q.answer is null and ev.starts_at > now() for update of q
  loop
    select * into e from masjid_calendar.events where id = r.event_id;
    if r.last_asked_at is not null and r.reminders < 2 and r.last_asked_at < now() - interval '44 hours'
       and masjid_calendar.tell_contact('remind', e.masjid_id, masjid_calendar.talk_payload(e)) then
      update masjid_calendar.booking_requests set reminders = reminders + 1, last_asked_at = now() where id = r.id;
      n := n + 1;
    end if;
    if r.escalated_at is null and (
         (r.reminders >= 2 and r.last_asked_at < now() - interval '44 hours')
         or (r.created_at < now() - interval '20 hours' and (e.starts_at < now() + interval '3 days' or r.last_asked_at is null))) then
      perform masjid_calendar.tell_people('no_answer', e.masjid_id, null, masjid_calendar.talk_payload(e)
        || jsonb_build_object('contact', (select concat_ws(', ', nullif(contact_name, ''), nullif(contact_phone, '')) from masjid_calendar.masjids where id = e.masjid_id)));
      update masjid_calendar.booking_requests set escalated_at = now() where id = r.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;

-- Every few minutes: a reminder a day before and an hour before each confirmed
-- talk. A talk confirmed later than that gets only the reminders still ahead.
create or replace function masjid_calendar.queue_talk_reminders(p_secret text)
returns integer language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  r record;
  n integer := 0;
begin
  perform masjid_calendar.check_notify_secret(p_secret);
  for r in
    with due as (
      insert into masjid_calendar.talk_reminders (event_id, starts_at, kind)
      select e.id, e.starts_at, case when e.starts_at > now() + interval '20 hours' then 'tomorrow' else 'soon' end
      from masjid_calendar.events e
      where e.status = 'confirmed' and (e.speaker_id is not null or e.outside_speaker is not null)
        and (e.starts_at between now() + interval '20 hours' and now() + interval '24 hours'
             or e.starts_at between now() + interval '10 minutes' and now() + interval '1 hour')
      on conflict do nothing
      returning event_id, kind
    )
    select d.kind, e as talk from due d join masjid_calendar.events e on e.id = d.event_id
  loop
    insert into masjid_calendar.outbox (kind, audience, to_email, masjid_id, payload)
    select r.kind, g.audience, g.email, (r.talk).masjid_id, masjid_calendar.talk_payload(r.talk)
    from masjid_calendar.talk_guests(r.talk) g;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- --------------------------------------------------------------- who may call
revoke all on function masjid_calendar.make_masjid_link(), masjid_calendar.on_talk_change(), 
  masjid_calendar.ask_new_contact(), masjid_calendar.clear_outside_speaker(),
  masjid_calendar.talk_guests(masjid_calendar.events), masjid_calendar.queue_invite(masjid_calendar.invites, text),
  masjid_calendar.sync_invites(uuid, text), masjid_calendar.on_talk_invites(), masjid_calendar.on_guest_change(),
  masjid_calendar.talk_payload(masjid_calendar.events), masjid_calendar.tell_contact(text, uuid, jsonb),
  masjid_calendar.tell_people(text, uuid, uuid, jsonb), masjid_calendar.link_masjid(text), masjid_calendar.check_notify_secret(text),
  masjid_calendar.reply_page(text), masjid_calendar.reply_to_booking(text, uuid, timestamptz, text),
  masjid_calendar.reply_add_booking(text, text, timestamptz, timestamptz, uuid, date),
  masjid_calendar.claim_outbox(text), masjid_calendar.finish_outbox(text, uuid, text), masjid_calendar.queue_reminders(text),
  masjid_calendar.queue_talk_reminders(text)
  from public, anon, authenticated;
grant execute on function masjid_calendar.reply_page(text), masjid_calendar.reply_to_booking(text, uuid, timestamptz, text),
  masjid_calendar.reply_add_booking(text, text, timestamptz, timestamptz, uuid, date),
  masjid_calendar.claim_outbox(text), masjid_calendar.finish_outbox(text, uuid, text), masjid_calendar.queue_reminders(text),
  masjid_calendar.queue_talk_reminders(text)
  to anon, authenticated;
grant all on all functions in schema masjid_calendar to service_role;

notify pgrst, 'reload schema';
