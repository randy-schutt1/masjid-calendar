-- Islamic observances (always needed) + demo data (safe to delete).

insert into public.islamic_observances
  (key, name, arabic_name, hijri_month, hijri_day, duration_days, description, major, sort_order) values
  ('islamic_new_year', 'Islamic New Year',        'رأس السنة الهجرية', 1, 1, 1,  'The first day of Muharram and of the Hijri year.', false, 10),
  ('ashura',           'Day of Ashura',           'عاشوراء',           1, 10, 1, 'The 10th of Muharram. Fasting it (with the 9th or 11th) is a Sunnah.', true, 20),
  ('mawlid',           'Mawlid an-Nabi',          'المولد النبوي',     3, 12, 1, '12 Rabi'' al-Awwal, observed by some communities.', false, 30),
  ('isra_miraj',       'Al-Isra'' wal-Mi''raj',   'الإسراء والمعراج', 7, 27, 1, 'Commonly marked on 27 Rajab.', false, 40),
  ('mid_shaban',       'Mid-Sha''ban',            'نصف شعبان',         8, 15, 1, 'The 15th of Sha''ban, two weeks before Ramadan.', false, 50),
  ('ramadan_start',    'Ramadan',                 'رمضان',             9, 1, 30, 'The month of fasting. 29 or 30 days, by moon sighting.', true, 60),
  ('last_ten_nights',  'Last Ten Nights',         'العشر الأواخر',     9, 21, 10,'The last ten nights of Ramadan, seeking Laylat al-Qadr.', true, 70),
  ('eid_al_fitr',      'Eid al-Fitr',             'عيد الفطر',         10, 1, 1, 'The festival marking the end of Ramadan.', true, 80),
  ('dhul_hijjah_10',   'First Ten Days of Dhul Hijjah', 'العشر من ذي الحجة', 12, 1, 10, 'The best days of the year for good deeds.', false, 90),
  ('day_of_arafah',    'Day of Arafah',           'يوم عرفة',          12, 9, 1, 'The 9th of Dhul Hijjah. Fasting it is a Sunnah for those not on Hajj.', true, 100),
  ('eid_al_adha',      'Eid al-Adha',             'عيد الأضحى',        12, 10, 1, 'The festival of sacrifice, followed by the Days of Tashreeq.', true, 110)
on conflict (key) do nothing;

-- ---------------------------------------------------------------- demo data
insert into public.masjids (id, name, address, city, color, contact_name) values
  ('00000000-0000-4000-a000-000000000001', 'Masjid An-Noor',   '120 Main St',    'Springfield', '#0f766e', 'Br. Yusuf'),
  ('00000000-0000-4000-a000-000000000002', 'Masjid Al-Huda',   '45 Oak Ave',     'Springfield', '#b45309', 'Br. Hamza'),
  ('00000000-0000-4000-a000-000000000003', 'Islamic Center East', '9 River Rd', 'Shelbyville', '#4338ca', 'Sr. Maryam')
on conflict do nothing;

insert into public.speakers (id, full_name, title, bio, languages) values
  ('00000000-0000-4000-b000-000000000001', 'Abdullah Rahman', 'Imam',    'Resident imam of Masjid An-Noor.', '{English,Arabic}'),
  ('00000000-0000-4000-b000-000000000002', 'Ibrahim Saleh',   'Shaykh',  'Teaches tafsir and Arabic.',      '{English,Arabic,Urdu}'),
  ('00000000-0000-4000-b000-000000000003', 'Aisha Karim',     'Ustadha', 'Leads the sisters'' halaqa.',     '{English}'),
  ('00000000-0000-4000-b000-000000000004', 'Omar Haddad',     'Ustadh',  'Youth director.',                 '{English,French}')
on conflict do nothing;

insert into public.topics (id, title, category) values
  ('00000000-0000-4000-c000-000000000001', 'Tafsir of Surah Al-Kahf', 'Tafsir'),
  ('00000000-0000-4000-c000-000000000002', 'Life of the Prophet ﷺ',   'Seerah'),
  ('00000000-0000-4000-c000-000000000003', 'Fiqh of Fasting',         'Fiqh'),
  ('00000000-0000-4000-c000-000000000004', 'Purifying the Heart',     'Tazkiyah')
on conflict do nothing;

insert into public.series (id, title, description, speaker_id, masjid_id, topic_id) values
  ('00000000-0000-4000-d000-000000000001', 'Seerah Series', 'A weekly walk through the life of the Prophet ﷺ.',
   '00000000-0000-4000-b000-000000000002', '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-c000-000000000002')
on conflict do nothing;

insert into public.recurring_slots (id, masjid_id, label, kind, weekday, start_time, duration_min, frequency) values
  ('00000000-0000-4000-e000-000000000001', '00000000-0000-4000-a000-000000000001', 'Jumu''ah khutbah', 'khutbah', 5, '13:15', 45, 'weekly'),
  ('00000000-0000-4000-e000-000000000002', '00000000-0000-4000-a000-000000000002', 'Jumu''ah khutbah', 'khutbah', 5, '13:30', 45, 'weekly'),
  ('00000000-0000-4000-e000-000000000003', '00000000-0000-4000-a000-000000000003', 'Sunday halaqa',    'halaqa',  0, '11:00', 60, 'weekly')
on conflict do nothing;

-- A few talks over the next weeks, relative to when the seed runs.
insert into public.events (masjid_id, speaker_id, topic_id, series_id, title, kind, language, starts_at, ends_at, status)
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
