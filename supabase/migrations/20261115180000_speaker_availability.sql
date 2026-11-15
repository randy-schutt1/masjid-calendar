-- Speakers sign in and tell organizers when and where they can speak, and
-- choose the topics of the talks they are booked for.
--
-- A speaker is linked to a sign-in by the email on their speaker profile
-- (an organizer sets it). The link is made when they sign in, and undone when
-- an organizer changes that email.

set search_path = masjid_calendar, extensions, public;

-- --------------------------------------------------------- speaker accounts
alter table masjid_calendar.speakers
  add column if not exists user_id uuid unique references auth.users (id) on delete set null;

-- The speaker profile belonging to the signed-in person, if any.
create or replace function masjid_calendar.my_speaker_id()
returns uuid
language sql
stable
security definer
set search_path = masjid_calendar, pg_temp
as $$
  select id from masjid_calendar.speakers where user_id = auth.uid() limit 1;
$$;

-- Links the signed-in person to the speaker profile carrying their email.
-- Returns their speaker id (null when no profile has that email).
create or replace function masjid_calendar.claim_speaker()
returns uuid
language plpgsql
security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_email text;
  v_id    uuid := masjid_calendar.my_speaker_id();
begin
  if v_id is not null or auth.uid() is null then return v_id; end if;
  select lower(email) into v_email from auth.users where id = auth.uid();
  if v_email is null then return null; end if;
  update masjid_calendar.speakers set user_id = auth.uid()
  where id = (
    select id from masjid_calendar.speakers
    where lower(trim(email)) = v_email and user_id is null and active
    order by created_at limit 1
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- A new email on a speaker profile ends the old person's access to it.
create or replace function masjid_calendar.unlink_speaker_on_email_change()
returns trigger language plpgsql as $$
begin
  if lower(coalesce(new.email, '')) is distinct from lower(coalesce(old.email, '')) then
    new.user_id := null;
  end if;
  return new;
end;
$$;

create trigger speakers_unlink_on_email_change
  before update of email on masjid_calendar.speakers
  for each row execute function masjid_calendar.unlink_speaker_on_email_change();

-- Speakers may read (not change) their own full profile.
create policy speakers_read_self on masjid_calendar.speakers for select to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------- availability
-- "I can speak on Fridays 1–3pm at Masjid An-Noor." masjid_id null = any masjid.
create table masjid_calendar.speaker_availability (
  id          uuid primary key default gen_random_uuid(),
  speaker_id  uuid not null references masjid_calendar.speakers (id) on delete cascade,
  masjid_id   uuid references masjid_calendar.masjids (id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6),   -- 0 = Sunday
  start_time  time not null,                                      -- local time
  end_time    time not null,
  preference  text not null default 'preferred' check (preference in ('preferred', 'available')),
  notes       text check (char_length(notes) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (end_time > start_time)
);

create index speaker_availability_speaker_idx on masjid_calendar.speaker_availability (speaker_id);
create index speaker_availability_weekday_idx on masjid_calendar.speaker_availability (weekday);

create trigger speaker_availability_touch before update on masjid_calendar.speaker_availability
  for each row execute function masjid_calendar.touch_updated_at();

alter table masjid_calendar.speaker_availability enable row level security;

-- Private: organizers see and edit everyone's; a speaker sees and edits their own.
create policy availability_organizers on masjid_calendar.speaker_availability for all to authenticated
  using (masjid_calendar.is_organizer()) with check (masjid_calendar.is_organizer());
create policy availability_self on masjid_calendar.speaker_availability for all to authenticated
  using (speaker_id = masjid_calendar.my_speaker_id())
  with check (speaker_id = masjid_calendar.my_speaker_id());

grant select, insert, update, delete on masjid_calendar.speaker_availability to authenticated;
grant all on masjid_calendar.speaker_availability to service_role;

-- ------------------------------------------------------ choosing a topic
-- A speaker picks the topic of one of their own talks: an existing topic, or a
-- new title, which joins the shared topic list (matched without regard to case
-- or spacing, so the list doesn't fill with near-copies). Organizers may do
-- the same for any talk. Returns the topic id (null clears the topic).
create or replace function masjid_calendar.choose_talk_topic(p_event uuid, p_topic uuid, p_title text default null)
returns uuid
language plpgsql
security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_speaker uuid;
  v_topic   uuid := p_topic;
  v_title   text := nullif(regexp_replace(trim(coalesce(p_title, '')), '\s+', ' ', 'g'), '');
begin
  select speaker_id into v_speaker from masjid_calendar.events where id = p_event;
  if not found then
    raise exception 'That talk no longer exists' using errcode = 'P0002';
  end if;
  if not masjid_calendar.is_organizer()
     and (v_speaker is null or v_speaker is distinct from masjid_calendar.my_speaker_id()) then
    raise exception 'You can only choose topics for your own talks' using errcode = '42501';
  end if;

  if v_title is not null then
    if char_length(v_title) > 200 then
      raise exception 'Keep the topic under 200 characters' using errcode = '22023';
    end if;
    select id into v_topic from masjid_calendar.topics
    where lower(regexp_replace(trim(title), '\s+', ' ', 'g')) = lower(v_title)
    order by created_at limit 1;
    if v_topic is null then
      insert into masjid_calendar.topics (title) values (v_title) returning id into v_topic;
    end if;
  elsif v_topic is not null and not exists (select 1 from masjid_calendar.topics where id = v_topic) then
    raise exception 'Unknown topic' using errcode = '22023';
  end if;

  update masjid_calendar.events set topic_id = v_topic where id = p_event;
  return v_topic;
end;
$$;

revoke all on function masjid_calendar.my_speaker_id() from public, anon;
revoke all on function masjid_calendar.claim_speaker() from public, anon;
revoke all on function masjid_calendar.choose_talk_topic(uuid, uuid, text) from public, anon;
grant execute on function masjid_calendar.my_speaker_id() to authenticated;
grant execute on function masjid_calendar.claim_speaker() to authenticated;
grant execute on function masjid_calendar.choose_talk_topic(uuid, uuid, text) to authenticated;
grant all on all functions in schema masjid_calendar to service_role;

notify pgrst, 'reload schema';
