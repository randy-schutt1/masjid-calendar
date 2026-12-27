-- A weekly time or a talk can follow Maghrib. Maghrib is prayed 10 minutes after
-- the adhan, which is at sunset, so the time is worked out for each date and each
-- masjid. The stored starts_at is always that date's real time, so reminders,
-- invitations and overlaps need to know nothing about this.
--
-- Safe with the code already live: it only adds, and nothing follows Maghrib yet.

set search_path = masjid_calendar, extensions, public;

alter table masjid_calendar.masjids
  add column latitude numeric check (latitude between -60 and 60),
  add column longitude numeric check (longitude between -180 and 180),
  -- Minutes from the adhan to the prayer.
  add column maghrib_after_adhan int not null default 10 check (maghrib_after_adhan between 0 and 60);

-- 2542 Franklin Park Dr, Fort Lauderdale, and 1876 Donnell Rd, West Palm Beach.
update masjid_calendar.masjids set latitude = 26.154, longitude = -80.177 where name ilike '%al-iman%';
update masjid_calendar.masjids set latitude = 26.695, longitude = -80.110 where name ilike '%firdaus%';

-- Our masjids are near each other, so a new one starts from the middle of the
-- others, which is right to a minute or two.
create or replace function masjid_calendar.place_masjid()
returns trigger language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  if new.latitude is null or new.longitude is null then
    select round(avg(latitude), 3), round(avg(longitude), 3) into new.latitude, new.longitude
    from masjid_calendar.masjids where id <> new.id and latitude is not null and longitude is not null;
  end if;
  return new;
end;
$$;
create trigger masjids_place before insert or update of latitude, longitude on masjid_calendar.masjids
  for each row execute function masjid_calendar.place_masjid();
update masjid_calendar.masjids set latitude = null where latitude is null;

-- Minutes after the Maghrib prayer begins; null for a clock time. A weekly time
-- keeps its start_time as the time to go back to.
alter table masjid_calendar.recurring_slots add column after_maghrib int check (after_maghrib between 0 and 120);
alter table masjid_calendar.events add column after_maghrib int check (after_maghrib between 0 and 120);

-- When Maghrib is prayed at a masjid on a date. Same sums as maghribOn() in src/lib/maghrib.ts
-- (NOAA's sunset formula): change both together.
create or replace function masjid_calendar.maghrib_on(p_masjid uuid, d date)
returns timestamptz language plpgsql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  c masjid_calendar.masjids;
  lat double precision; lng double precision;
  t double precision; l0 double precision; m double precision; ecc double precision; node double precision;
  lambda double precision; eps double precision; decl double precision; y double precision; eot double precision;
begin
  select * into c from masjid_calendar.masjids where id = p_masjid;
  lat := c.latitude; lng := c.longitude;
  t := ((d - date '2000-01-01') + 0.25 - lng / 360) / 36525;
  l0 := 280.46646 + 36000.76983 * t;
  m := 357.52911 + 35999.05029 * t;
  ecc := 0.016708634 - 0.000042037 * t;
  node := 125.04 - 1934.136 * t;
  lambda := l0 + (1.914602 - 0.004817 * t) * sind(m) + 0.019993 * sind(2 * m) + 0.000289 * sind(3 * m) - 0.00569 - 0.00478 * sind(node);
  eps := 23.439291 - 0.0130042 * t + 0.00256 * cosd(node);
  decl := asind(sind(eps) * sind(lambda));
  y := tand(eps / 2) ^ 2;
  eot := 4 * degrees(y * sind(2 * l0) - 2 * ecc * sind(m) + 4 * ecc * y * sind(m) * cosd(2 * l0) - 0.5 * y * y * sind(4 * l0) - 1.25 * ecc * ecc * sind(2 * m));
  return (d::timestamp at time zone 'UTC') + make_interval(mins => c.maghrib_after_adhan
    + round(720 - 4 * lng - eot + 4 * acosd(cosd(90.833) / (cosd(lat) * cosd(decl)) - tand(lat) * tand(decl)))::int);
end;
$$;

-- Keeps a talk that follows Maghrib in step with it, whatever date or masjid it is given, and keeps its length.
create or replace function masjid_calendar.follow_maghrib()
returns trigger language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
declare
  v_start timestamptz;
  v_after int;
begin
  -- Filling a weekly time that follows Maghrib. A time someone typed instead stays.
  if tg_op = 'INSERT' and new.after_maghrib is null and new.slot_id is not null and new.slot_date is not null then
    select after_maghrib into v_after from masjid_calendar.recurring_slots where id = new.slot_id;
    v_start := masjid_calendar.maghrib_on(new.masjid_id, new.slot_date) + make_interval(mins => v_after);
    if new.starts_at between v_start - interval '2 minutes' and v_start + interval '2 minutes' then
      new.after_maghrib := v_after;
    end if;
  end if;
  if new.after_maghrib is not null then
    v_start := masjid_calendar.maghrib_on(new.masjid_id, (new.starts_at at time zone (select time_zone from masjid_calendar.settings))::date) + make_interval(mins => new.after_maghrib);
    if v_start is not null then
      new.ends_at := v_start + (new.ends_at - new.starts_at);
      new.starts_at := v_start;
    end if;
  end if;
  return new;
end;
$$;
-- First by name, so the other triggers see the real time.
create trigger events_after_maghrib before insert or update of starts_at, ends_at, after_maghrib, masjid_id on masjid_calendar.events
  for each row execute function masjid_calendar.follow_maghrib();

-- A masjid that changes when it prays takes its coming talks along.
create or replace function masjid_calendar.masjid_maghrib_changed()
returns trigger language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  update masjid_calendar.events set after_maghrib = after_maghrib
  where masjid_id = new.id and after_maghrib is not null and starts_at > now() and status <> 'cancelled';
  return null;
end;
$$;
create trigger masjids_maghrib_changed after update of latitude, longitude, maghrib_after_adhan on masjid_calendar.masjids
  for each row when ((old.latitude, old.longitude, old.maghrib_after_adhan) is distinct from (new.latitude, new.longitude, new.maghrib_after_adhan))
  execute function masjid_calendar.masjid_maghrib_changed();

-- As before, with weekly times that follow Maghrib.
create or replace function masjid_calendar.open_dates(p_from date, p_to date)
returns table (key text, masjid_id uuid, slot_id uuid, slot_date date, event_id uuid, starts_at timestamptz, ends_at timestamptz, label text, kind text)
language sql stable security definer
set search_path = masjid_calendar, pg_temp
as $$
  with o as (
    select s.id || '|' || d::date as key, s.masjid_id, s.id as slot_id, d::date as slot_date, null::uuid as event_id,
           t.starts_at, t.starts_at + make_interval(mins => s.duration_min) as ends_at,
           s.label, s.kind
    from masjid_calendar.settings c, masjid_calendar.recurring_slots s
    join masjid_calendar.masjids m on m.id = s.masjid_id and m.active,
    generate_series(p_from::timestamp, p_to::timestamp, '1 day') d,
    lateral (select coalesce(masjid_calendar.maghrib_on(s.masjid_id, d::date) + make_interval(mins => s.after_maghrib), (d::date + s.start_time) at time zone c.time_zone) as starts_at) t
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

-- As before, with each weekly time carrying what its Maghrib is worked out from.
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
    'slots', coalesce((
      select jsonb_agg(to_jsonb(s) || jsonb_build_object('masjid', jsonb_build_object(
        'latitude', m.latitude, 'longitude', m.longitude, 'maghrib_after_adhan', m.maghrib_after_adhan)))
      from masjid_calendar.recurring_slots s join masjid_calendar.masjids m on m.id = s.masjid_id
      where s.masjid_id = v and s.active), '[]'),
    'reserved', coalesce((
      select jsonb_agg(jsonb_build_object('slot_id', e.slot_id, 'slot_date', e.slot_date))
      from masjid_calendar.events e where e.masjid_id = v and e.slot_id is not null and e.slot_date >= current_date - 1), '[]'));
$$;

revoke all on function masjid_calendar.maghrib_on(uuid, date), masjid_calendar.follow_maghrib(), masjid_calendar.place_masjid(),
  masjid_calendar.masjid_maghrib_changed() from public, anon, authenticated;
grant all on all functions in schema masjid_calendar to service_role;

notify pgrst, 'reload schema';
