# Manual checks that need the owner's device or sign-in

There are three sessions: iPhone, Mac and Google. Each one goes in HANDOFF under **External blockers** until the owner runs it. I checked each against what can be automated:

- **iPhone:** the requirements name a real iPhone for R1.3 and R3.1–R3.5.
- **Mac Calendar:** importing adds events to the owner's own calendars, and the Los Angeles step changes the Mac's time zone, a system setting.
- **Google Calendar:** needs the owner's Google sign-in.
- **Live signed-in checks:** need the owner's magic-link sign-in on production. Preview deployments may not accept sign-in, because only the production callback is a Supabase Redirect URL (per CLAUDE.md).

**Files to import.** QA downloads `T-JUL.ics`, `T-JAN.ics` and `T-SPECIAL.ics` from the local test data and saves them in `docs/build/qa-files/`. They contain only made-up data. The owner AirDrops them from the Mac to the iPhone.

**Throwaway calendar.** Create a calendar named `QA test` in Apple Calendar (on iCloud, so the iPhone sees it too) and in Google Calendar. Import only into `QA test`, and delete it at the end. Before starting, note how many calendars and subscriptions each app shows.

**Expected times:**

| File | New York | Los Angeles |
|---|---|---|
| T-JUL | Thu 15 Jul 2027, 7:00 – 8:30 PM | 4:00 – 5:30 PM |
| T-JAN | Thu 14 Jan 2027, 7:00 – 8:30 PM | 4:00 – 5:30 PM |
| T-SPECIAL | Thu 21 Jan 2027, 7:00 – 8:30 PM | 4:00 – 5:30 PM |

**Expected T-SPECIAL text:** the same as AC-R3-2.
- **Title:** `Tafsir of Surat al-Kahf; verses 1–10, part 2, with Q&A, notes, and discussion — دروس من سورة الكهف — عبد الله بن يوسف`
- **Location:** `Masjid Al-Huda; East Campus, 45 Oak Ave, Suite 2, Riverton`
- **Notes:** separate lines `Line one`, `Line two; with, punctuation`, `Backslash \ here`, `Arabic: بسم الله الرحمن الرحيم`
- **Not acceptable:** a visible `\n`, `\,` or `\;`, or Arabic shown as boxes or `?`.

---

### MAN-1 iPhone session: Safari control, Apple Calendar import in New York and Los Angeles
- **Covers:** R1.3, R1.4, R3.1, R3.2, R3.4, R3.5 · **Type:** manual · **Priority:** P0 · **Runner:** needs the owner's iPhone and the owner's sign-in on the live site
- **Preconditions:**
  - Deployed to production.
  - On the iPhone, Safari is signed in to the live site.
  - Settings → General → Date & Time is set to New York.
  - Time Zone Override in the Calendar settings is off.
- **Steps:**
  1. In Safari, open a real confirmed upcoming talk and tap `Add to calendar`. Read the screen that appears, tap Cancel, and check which page Safari is on.
  2. If a cancelled talk exists, open its page.
  3. Open the 3 AirDropped files and add each to `QA test`. Open each event.
  4. Count the calendars and subscriptions, and the events in `QA test`.
  5. Settings → General → Date & Time: turn off Set Automatically and choose Los Angeles. Open the 3 events again. Then set it back to automatic.
- **Expected:**
  - **Step 1:**
    - The system screen offers to add to Calendar and lists exactly 1 event, titled `<talk title> — <speaker full name>` as the page shows it (or the title alone for "To be announced"), with the page's date and times.
    - After Cancel, Safari is still on the talk page.
  - **Step 2:** no `Add to calendar` control.
  - **Step 3:** the New York times in the table above, and the T-SPECIAL text exactly as listed.
  - **Step 4:** the number of calendars and subscriptions is unchanged, and `QA test` has exactly 3 events.
  - **Step 5:** the Los Angeles times in the table above.

### MAN-2 Mac session: live Safari and Chrome, Apple Calendar on the Mac
- **Covers:** R1.1, R1.2, R2.1 and R2.8 live, SEC-1 and SEC-3 live, R3.1, R3.2, R3.4, R3.5 · **Type:** manual · **Priority:** P0 · **Runner:** needs the owner's Mac and the owner's sign-in on the live site
- **Preconditions:**
  - Deployed to production, and REL-4 step 1 passed.
  - Signed in to the live site in Safari and in Chrome.
  - Mac time zone is New York.
  - Calendar → Settings → Advanced: "Turn on time zone support" is off.
- **Steps:**
  1. In each browser, open a real confirmed talk.
     - Count the `Add to calendar` controls.
     - Click it, then Tab to it and press Enter. (In Safari, first turn on Settings → Advanced → "Press Tab to highlight each item".)
     - Note the talk's id for REL-4.
  2. Open one downloaded file in TextEdit.
  3. In Chrome DevTools → Network, read the file response's `Cache-Control` and its security headers. Compare them with the talk page's.
  4. Paste the file address into a private window and open it.
  5. Double-click each of the 3 QA files, choose `QA test`, and open each event. Count the calendars and subscriptions.
  6. System Settings → General → Date & Time: set Los Angeles. Reopen the 3 events, then set it back to automatic.
- **Expected:**
  - **Step 1:** exactly 1 control. Each activation saves 1 `.ics` file, and the tab stays on the talk page.
  - **Step 2:** the title, location, date and times match the talk page.
  - **Step 3:** `Cache-Control` contains `no-store`. Every security header the talk page sends is also on the file response.
  - **Step 4:** the sign-in page. No download and no talk details.
  - **Step 5:**
    - The New York times, and the T-SPECIAL text exactly as listed.
    - The calendar and subscription count is unchanged, and `QA test` has exactly 3 new events.
  - **Step 6:** the Los Angeles times.

### MAN-3 Google Calendar session
- **Covers:** R3.3, R3.4, R3.5 · **Type:** manual · **Priority:** P0 · **Runner:** needs the owner's Google sign-in
- **Preconditions:** Google Calendar → Settings → General → Time zone: primary time zone is Eastern Time – New York.
- **Steps:**
  1. Settings → Import & export → Import. Select each of the 3 QA files, choose Add to calendar: `QA test`, and import.
  2. Open each event.
  3. Count "My calendars" and "Other calendars".
- **Expected:**
  - **Step 1:** Google reports 1 event imported per file.
  - **Step 2:** the New York times, and the T-SPECIAL text exactly as listed.
  - **Step 3:** the counts are unchanged, and `QA test` has exactly 3 events.
