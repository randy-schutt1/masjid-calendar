-- Demo masjids, speakers, topics and talks for local development only.
-- (Islamic observances are in a migration, since production needs them.)



-- ---------------------------------------------------------------- demo data
insert into masjid_calendar.masjids (id, name, address, city, color, contact_name) values
  ('00000000-0000-4000-a000-000000000001', 'Masjid An-Noor',   '120 Main St',    'Springfield', '#0f766e', 'Br. Yusuf'),
  ('00000000-0000-4000-a000-000000000002', 'Masjid Al-Huda',   '45 Oak Ave',     'Springfield', '#b45309', 'Br. Hamza'),
  ('00000000-0000-4000-a000-000000000003', 'Islamic Center East', '9 River Rd', 'Shelbyville', '#4338ca', 'Sr. Maryam')
on conflict do nothing;

insert into masjid_calendar.speakers (id, full_name, title, bio, languages) values
  ('00000000-0000-4000-b000-000000000001', 'Abdullah Rahman', 'Imam',    'Resident imam of Masjid An-Noor.', '{English,Arabic}'),
  ('00000000-0000-4000-b000-000000000002', 'Ibrahim Saleh',   'Shaykh',  'Teaches tafsir and Arabic.',      '{English,Arabic,Urdu}'),
  ('00000000-0000-4000-b000-000000000003', 'Aisha Karim',     'Ustadha', 'Leads the sisters'' halaqa.',     '{English}'),
  ('00000000-0000-4000-b000-000000000004', 'Omar Haddad',     'Ustadh',  'Youth director.',                 '{English,French}')
on conflict do nothing;

insert into masjid_calendar.topics (id, title, category) values
  ('00000000-0000-4000-c000-000000000001', 'Tafsir of Surah Al-Kahf', 'Tafsir'),
  ('00000000-0000-4000-c000-000000000002', 'Life of the Prophet ﷺ',   'Seerah'),
  ('00000000-0000-4000-c000-000000000003', 'Fiqh of Fasting',         'Fiqh'),
  ('00000000-0000-4000-c000-000000000004', 'Purifying the Heart',     'Tazkiyah')
on conflict do nothing;

insert into masjid_calendar.series (id, title, description, speaker_id, masjid_id, topic_id) values
  ('00000000-0000-4000-d000-000000000001', 'Seerah Series', 'A weekly walk through the life of the Prophet ﷺ.',
   '00000000-0000-4000-b000-000000000002', '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-c000-000000000002')
on conflict do nothing;

insert into masjid_calendar.recurring_slots (id, masjid_id, label, kind, weekday, start_time, duration_min, frequency) values
  ('00000000-0000-4000-e000-000000000001', '00000000-0000-4000-a000-000000000001', 'Jumu''ah khutbah', 'khutbah', 5, '13:15', 45, 'weekly'),
  ('00000000-0000-4000-e000-000000000002', '00000000-0000-4000-a000-000000000002', 'Jumu''ah khutbah', 'khutbah', 5, '13:30', 45, 'weekly'),
  ('00000000-0000-4000-e000-000000000003', '00000000-0000-4000-a000-000000000003', 'Sunday halaqa',    'halaqa',  0, '11:00', 60, 'weekly')
on conflict do nothing;

-- A few talks over the next weeks, relative to when the seed runs.
insert into masjid_calendar.events (masjid_id, speaker_id, topic_id, series_id, title, kind, language, starts_at, ends_at, status)
select m, s, t, se, title, kind, 'English',
       date_trunc('day', now()) + (d || ' days')::interval + h::interval,
       date_trunc('day', now()) + (d || ' days')::interval + h::interval + '75 minutes'::interval,
       'confirmed'
from (values
  ('00000000-0000-4000-a000-000000000002'::uuid, '00000000-0000-4000-b000-000000000002'::uuid, '00000000-0000-4000-c000-000000000002'::uuid, '00000000-0000-4000-d000-000000000001'::uuid, 'Seerah Series: Early Life in Makkah', 'lecture', 2, '23 hours 30 minutes'),
  ('00000000-0000-4000-a000-000000000002', '00000000-0000-4000-b000-000000000002', '00000000-0000-4000-c000-000000000002', '00000000-0000-4000-d000-000000000001', 'Seerah Series: The First Revelation', 'lecture', 9, '23 hours 30 minutes'),
  ('00000000-0000-4000-a000-000000000001', '00000000-0000-4000-b000-000000000001', '00000000-0000-4000-c000-000000000001', null, 'Friday Night Tafsir: Al-Kahf', 'halaqa', 4, '24 hours 30 minutes'),
  ('00000000-0000-4000-a000-000000000003', '00000000-0000-4000-b000-000000000003', '00000000-0000-4000-c000-000000000004', null, 'Sisters'' Circle: Purifying the Heart', 'halaqa', 6, '17 hours'),
  ('00000000-0000-4000-a000-000000000001', '00000000-0000-4000-b000-000000000004', null, null, 'Youth Night', 'special', 8, '24 hours')
) as v(m, s, t, se, title, kind, d, h);

-- Two speakers who can sign in locally (magic links arrive in Mailpit).
update masjid_calendar.speakers set email = 'aisha@example.com' where id = '00000000-0000-4000-b000-000000000003';
update masjid_calendar.speakers set email = 'omar@example.com'  where id = '00000000-0000-4000-b000-000000000004';

insert into masjid_calendar.speaker_availability (speaker_id, masjid_id, weekday, start_time, end_time, preference, notes) values
  ('00000000-0000-4000-b000-000000000004', null,                                   5, '12:30', '15:00', 'preferred', 'Any masjid on Fridays'),
  ('00000000-0000-4000-b000-000000000003', '00000000-0000-4000-a000-000000000003', 0, '10:00', '13:00', 'preferred', null),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000001', 5, '13:00', '14:30', 'available', null);

-- A second Al-Kahf talk at An-Noor by a different speaker six days after the
-- first, so the "similar topic within two weeks" callout has something to show.
insert into masjid_calendar.events (masjid_id, speaker_id, topic_id, title, kind, language, starts_at, ends_at, status)
values ('00000000-0000-4000-a000-000000000001', '00000000-0000-4000-b000-000000000004', '00000000-0000-4000-c000-000000000001',
        'Youth Tafsir: Lessons from Al-Kahf', 'halaqa', 'English',
        date_trunc('day', now()) + interval '10 days 24 hours', date_trunc('day', now()) + interval '10 days 25 hours', 'confirmed');
