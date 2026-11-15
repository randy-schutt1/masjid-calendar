-- Masjid Calendar: initial schema.
-- Public visitors read everything except speakers' private contact details.
-- Only signed-in organizers (rows in public.organizers) may write.

create extension if not exists btree_gist;

-- ---------------------------------------------------------------- organizers
create table public.organizers (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  email        text not null unique,
  display_name text,
  role         text not null default 'organizer' check (role in ('organizer', 'admin')),
  created_at   timestamptz not null default now()
);

create or replace function public.is_organizer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.organizers where user_id = auth.uid());
$$;

-- Organizers are invited by email. When an invited person signs in for the
-- first time, link their auth user to the invitation.
create table public.organizer_invites (
  email      text primary key,
  role       text not null default 'organizer' check (role in ('organizer', 'admin')),
  created_at timestamptz not null default now()
);

create or replace function public.claim_organizer_invite()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.organizers (user_id, email, role)
  select new.id, lower(new.email), i.role
  from public.organizer_invites i
  where i.email = lower(new.email)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.claim_organizer_invite();

-- ------------------------------------------------------------------ masjids
create table public.masjids (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  address       text,
  city          text,
  lat           double precision,
  lng           double precision,
  contact_name  text,
  contact_phone text,
  website       text,
  notes         text,
  color         text not null default '#0f766e',
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ----------------------------------------------------------------- speakers
create table public.speakers (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null,
  title      text,                       -- Imam, Shaykh, Ustadh, Ustadha, Dr.
  bio        text,
  phone      text,                       -- private: organizers only
  email      text,                       -- private: organizers only
  languages  text[] not null default '{}',
  photo_url  text,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- What the public may see of a speaker.
create view public.speakers_public
with (security_invoker = false)
as
  select id, full_name, title, bio, languages, photo_url, active
  from public.speakers;

-- ------------------------------------------------------------------- topics
create table public.topics (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  category    text,                      -- Tafsir, Seerah, Fiqh, Aqeedah, Youth, Family...
  description text,
  created_at  timestamptz not null default now()
);

-- ------------------------------------------------------------------- series
create table public.series (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text,
  speaker_id  uuid references public.speakers (id) on delete set null,
  masjid_id   uuid references public.masjids (id) on delete set null,
  topic_id    uuid references public.topics (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------- recurring slots
-- A repeating time a masjid needs a speaker for, e.g. "Jumu'ah khutbah, every
-- Friday 1:15pm". Occurrences are computed, never stored; filling one creates
-- an event with slot_id + slot_date.
create table public.recurring_slots (
  id           uuid primary key default gen_random_uuid(),
  masjid_id    uuid not null references public.masjids (id) on delete cascade,
  label        text not null,
  kind         text not null default 'khutbah'
               check (kind in ('khutbah', 'halaqa', 'lecture', 'class', 'special')),
  weekday      smallint not null check (weekday between 0 and 6),   -- 0 = Sunday
  start_time   time not null,                                      -- local time
  duration_min integer not null default 60 check (duration_min > 0),
  frequency    text not null default 'weekly'
               check (frequency in ('weekly', 'biweekly', 'monthly')),
  week_of_month smallint check (week_of_month between 1 and 5),    -- monthly only; 5 = last
  starts_on    date not null default current_date,
  ends_on      date,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

-- ------------------------------------------------------------------- events
create table public.events (
  id         uuid primary key default gen_random_uuid(),
  masjid_id  uuid not null references public.masjids (id) on delete cascade,
  speaker_id uuid references public.speakers (id) on delete set null,
  topic_id   uuid references public.topics (id) on delete set null,
  series_id  uuid references public.series (id) on delete set null,
  slot_id    uuid references public.recurring_slots (id) on delete set null,
  slot_date  date,
  title      text not null,
  kind       text not null default 'lecture'
             check (kind in ('khutbah', 'halaqa', 'lecture', 'class', 'special')),
  language   text,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  status     text not null default 'confirmed'
             check (status in ('draft', 'confirmed', 'cancelled')),
  notes      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (slot_id, slot_date)
);

create index events_starts_at_idx on public.events (starts_at);
create index events_speaker_idx on public.events using gist (speaker_id, tstzrange(starts_at, ends_at));
create index events_masjid_idx on public.events using gist (masjid_id, tstzrange(starts_at, ends_at));

-- Talks that overlap a proposed one: same speaker anywhere, or same masjid.
-- Soft warning only; organizers may still save.
create or replace function public.event_conflicts(
  p_starts_at  timestamptz,
  p_ends_at    timestamptz,
  p_speaker_id uuid,
  p_masjid_id  uuid,
  p_exclude_id uuid default null
)
returns table (
  id uuid, title text, starts_at timestamptz, ends_at timestamptz,
  masjid_id uuid, speaker_id uuid, reason text
)
language sql
stable
set search_path = public
as $$
  select e.id, e.title, e.starts_at, e.ends_at, e.masjid_id, e.speaker_id,
         case when p_speaker_id is not null and e.speaker_id = p_speaker_id
              then 'speaker' else 'masjid' end as reason
  from public.events e
  where e.status <> 'cancelled'
    and (p_exclude_id is null or e.id <> p_exclude_id)
    and tstzrange(e.starts_at, e.ends_at) && tstzrange(p_starts_at, p_ends_at)
    and ((p_speaker_id is not null and e.speaker_id = p_speaker_id) or e.masjid_id = p_masjid_id)
  order by e.starts_at;
$$;

-- ------------------------------------------------------ islamic observances
create table public.islamic_observances (
  key           text primary key,         -- ramadan_start, ashura, eid_al_fitr...
  name          text not null,
  arabic_name   text,
  hijri_month   smallint not null check (hijri_month between 1 and 12),
  hijri_day     smallint not null check (hijri_day between 1 and 30),
  duration_days smallint not null default 1 check (duration_days >= 1),
  description   text,
  major         boolean not null default false,
  sort_order    smallint not null default 0
);

-- Moon-sighting corrections: shift a computed date for one Hijri year.
create table public.observance_adjustments (
  observance_key text not null references public.islamic_observances (key) on delete cascade,
  hijri_year     integer not null,
  offset_days    smallint not null check (offset_days between -2 and 2),
  confirmed      boolean not null default true,
  note           text,
  updated_by     uuid references auth.users (id) on delete set null,
  updated_at     timestamptz not null default now(),
  primary key (observance_key, hijri_year)
);

-- --------------------------------------------------------- updated_at stamps
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;

create trigger masjids_touch  before update on public.masjids  for each row execute function public.touch_updated_at();
create trigger speakers_touch before update on public.speakers for each row execute function public.touch_updated_at();
create trigger events_touch   before update on public.events   for each row execute function public.touch_updated_at();

-- ----------------------------------------------------------------------- RLS
alter table public.organizers            enable row level security;
alter table public.organizer_invites     enable row level security;
alter table public.masjids               enable row level security;
alter table public.speakers              enable row level security;
alter table public.topics                enable row level security;
alter table public.series                enable row level security;
alter table public.recurring_slots       enable row level security;
alter table public.events                enable row level security;
alter table public.islamic_observances   enable row level security;
alter table public.observance_adjustments enable row level security;

-- Organizers see the organizer list; admins manage it and invites.
create policy organizers_read on public.organizers for select to authenticated using (public.is_organizer());
create policy invites_read    on public.organizer_invites for select to authenticated using (public.is_organizer());
create policy invites_write   on public.organizer_invites for all to authenticated
  using (exists (select 1 from public.organizers where user_id = auth.uid() and role = 'admin'))
  with check (exists (select 1 from public.organizers where user_id = auth.uid() and role = 'admin'));

-- Public read, organizer write.
do $$
declare t text;
begin
  foreach t in array array['masjids','topics','series','recurring_slots','events',
                           'islamic_observances','observance_adjustments']
  loop
    execute format('create policy %1$s_read on public.%1$s for select to anon, authenticated using (true)', t);
    execute format('create policy %1$s_write on public.%1$s for all to authenticated using (public.is_organizer()) with check (public.is_organizer())', t);
  end loop;
end $$;

-- Speakers: full rows (with phone/email) for organizers only; the public reads speakers_public.
create policy speakers_read  on public.speakers for select to authenticated using (public.is_organizer());
create policy speakers_write on public.speakers for all to authenticated using (public.is_organizer()) with check (public.is_organizer());

-- Table privileges (newer Supabase projects grant none by default). RLS above
-- decides which rows each role may actually read or change.
grant usage on schema public to anon, authenticated;
grant select on public.masjids, public.topics, public.series, public.recurring_slots, public.events,
                public.islamic_observances, public.observance_adjustments, public.speakers_public
  to anon, authenticated;
grant select, insert, update, delete on public.masjids, public.speakers, public.topics, public.series,
                public.recurring_slots, public.events, public.observance_adjustments,
                public.organizer_invites
  to authenticated;
grant select on public.organizers to authenticated;
grant execute on function public.event_conflicts(timestamptz, timestamptz, uuid, uuid, uuid) to anon, authenticated;
grant execute on function public.is_organizer() to anon, authenticated;
grant all on all tables in schema public to service_role;
