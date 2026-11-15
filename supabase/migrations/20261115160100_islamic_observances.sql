-- The Islamic observances the calendar shows. Reference data, needed in every environment.

insert into masjid_calendar.islamic_observances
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
