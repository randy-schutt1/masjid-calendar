# Acceptance tests

Test data, people (O, S, S2, U...), talks (T-JUL...), expected instants, P-LOCAL and P-PROD-LOCAL are defined in [README.md](README.md#test-data-local-database-only). "Read the file" follows the README rule: unfold, then unescape.

Types:
- **unit**: run by `npm test` on the calendar text produced for a talk that the test supplies as data, with no server and no database.
- **integration**: HTTP requests to the running app with the cookies of a signed-in test person.
- **e2e**: the existing browser test runner (Chromium and WebKit engines). Used only where a real page is needed.

The "not-found reply" is a response with HTTP 404 whose body, as the browser shows it, is the plain text `Talk not found.` (owner decision 6) and nothing else.

---

## R1. "Add to calendar" on a talk page

### AC-R1-1 Who sees the control, and where
- **Covers:** R1.1, R1.4, decision 2, R1 accessibility (4.1.2, 2.5.3) · **Type:** e2e · **Priority:** P0 · **Runner:** anyone with the repo
- **Preconditions:** P-LOCAL. Chromium, 1280×800.
- **Steps:**
  1. As O, open T-JUL (upcoming) and T-PAST (past).
  2. As S (the talk's speaker), open T-JUL and T-PAST.
  3. As S2 (another active speaker), open T-JUL.
  4. As O and as S, open T-CANCEL.
  5. As U, open T-JUL.
- **Expected:**
  - Steps 1 to 3: each page has exactly 1 element whose visible text is exactly `Add to calendar`. Its accessible name is exactly `Add to calendar`, and its role is `button` or `link`.
  - The control is directly under the talk title. Its top edge is below the title's bottom edge, and no other visible element sits between them vertically.
  - Steps 4 and 5: 0 elements whose visible text or accessible name is `Add to calendar`.

### AC-R1-2 Click, keyboard and tap each deliver 1 file, and the page stays
- **Covers:** R1.2, R2.7, R1 accessibility (2.1.1, 2.1.2, 2.5.2) · **Type:** e2e · **Priority:** P0 · **Runner:** anyone with the repo
- **Preconditions:** P-LOCAL. Signed in as O on T-JUL's page.
- **Steps:**
  1. Chromium desktop, then WebKit desktop: (a) click the control; (b) reload, reach the control by keyboard alone, press Enter, then move focus forward once and back once. Chromium uses Tab and Shift+Tab. WebKit uses Option+Tab and Option+Shift+Tab, because Safari's default Tab key reaches only form fields unless the user turns on "Press Tab to highlight each item"; (c) press the mouse down on the control, move 100 px off it, and release.
  2. WebKit with the iPhone profile that `npm run test:update` uses: tap the control.
  3. In every activation, record the URL the browser requests for the file. Repeat 1(a) signed in as S and record that URL.
- **Expected:**
  - Every activation in 1(a), 1(b) and 2 gives exactly 1 download whose suggested name ends in `.ics`. The tab's address is unchanged, and the context still has exactly 1 open page.
  - In 1(b), focus leaves the control on the forward key and returns on the back key, so focus is not trapped.
  - In 1(c), there are 0 downloads.
  - Step 3: the file address contains `7a1c0000-0000-4000-8000-000000000001`. O's and S's addresses are the same string. Neither contains either person's email, feed token or user id, or any cookie value, raw or URL-encoded.

### AC-R1-3 File content: every field, blank parts and "To be announced"
- **Covers:** R1.5, decision 9 (spaces count as blank) · **Type:** unit · **Priority:** P0 · **Runner:** anyone with the repo
- **Steps:** Produce and read the file for T-JUL, T-TBA, T-MIN and T-SERIES. Count notes lines as non-empty lines.
- **Expected:**
  - Each file has exactly 1 `BEGIN:VEVENT` and exactly 1 `END:VEVENT`.
  - **T-JUL:**
    - Title: `Patience in Hardship — Yusuf Ahmed` (space, U+2014, space).
    - Location: `Masjid Al-Noor, 123 Main St, Springfield`.
    - Notes: exactly 4 lines in any order: `Sabr`, `Part of Ramadan Nights`, `Bring a notebook`, and 1 line starting with `http://` or `https://` that contains T-JUL's id.
  - **T-TBA:** title exactly `Open Q&A`, with no `—` and no `To be announced`.
  - **T-MIN:**
    - Location: exactly `Masjid Minimal`.
    - Notes: exactly 1 line, the address line.
    - The notes contain none of `Part of`, `undefined`, `null`, `None`.
  - **T-SERIES:**
    - Location: exactly `Masjid Al-Falah, Riverton` (its address is three spaces).
    - Notes: exactly 2 lines, `Part of Ramadan Nights` and the address line.

### AC-R1-4 The delivered file over HTTP: content, feed parity, type, no-store, not a subscription
- **Covers:** R1.5, R1.6, R2.8, R3.4, summary ("nobody new can see anything") · **Type:** integration · **Priority:** P0 · **Runner:** anyone with the repo
- **Preconditions:** P-PROD-LOCAL. Signed in as O. O's feed token from `/subscribe`. The emails, feed tokens and user ids of O and S.
- **Steps:**
  1. Request the file address of T-JUL, T-TBA, T-MIN and T-SPECIAL.
  2. Request O's subscribed feed and find the same 4 talks.
  3. Request the address line from T-JUL's notes with O's cookies.
  4. Request T-JUL's file as S.
- **Expected:**
  - Step 1:
    - Each response is HTTP 200.
    - `Content-Type` media type is `text/calendar`, and charset is `utf-8` if one is given.
    - `Cache-Control` contains `no-store`.
    - The address scheme is `http`/`https`, not `webcal`.
    - T-JUL's body meets every T-JUL value in AC-R1-3, and its start and end are those in AC-R3-1.
  - Steps 1 and 2: for each of the 4 talks, the title, location and notes are identical character for character to the feed's (12 equal pairs).
  - Step 3: HTTP 200, and the page shows `Patience in Hardship`.
  - Steps 1 and 4: no file contains any of the listed emails, tokens or user ids, or any speaker availability. O's and S's T-JUL files are identical apart from the DTSTAMP and UID lines.

### AC-R1-5 File times equal the page's times, whatever the viewer's time zone
- **Covers:** R1.5, R3.1, R3.2 · **Type:** e2e · **Priority:** P0 · **Runner:** anyone with the repo
- **Preconditions:** P-LOCAL. Signed in as O. Three browser contexts with time zones America/New_York, America/Los_Angeles and Asia/Dubai.
- **Steps:** In each context, for T-JUL, T-JAN and T-PAST: read the times the page shows, download the file, and resolve its start and end to UTC.
- **Expected:**
  - In all 3 contexts the page shows:
    - T-JUL: 19:00 – 20:30 on 2027-07-15.
    - T-JAN: 19:00 – 20:30 on 2027-01-14.
    - T-PAST: 18:30 – 19:30 on 2026-11-05.
  - In all 3 contexts the file instants are the README's:
    - T-JUL: 2027-07-15 23:00 to 2027-07-16 00:30 UTC.
    - T-JAN: 2027-01-15 00:00 to 01:30 UTC.
    - T-PAST: 2026-11-05 23:30 to 2026-11-06 00:30 UTC.

---

## R2. Sign-in and the talk page's visibility rules

### AC-R2-1 Signed out: sign-in page, no return to the file, sign-out closes it again
- **Covers:** R2.1, decision 5, A01 (no open redirect), A07 (ASVS 5.0 7.4.1) · **Type:** e2e · **Priority:** P0 · **Runner:** anyone with the repo
- **Preconditions:** P-LOCAL. A fresh context with no cookies. T-JUL's file address, as recorded in AC-R1-2.
- **Steps:**
  1. Open T-JUL's file address.
  2. Open it again with `?next=https%3A%2F%2Fevil.example%2F&redirect=%2F%2Fevil.example&returnTo=https%3A%2F%2Fevil.example` appended. Then sign in as O through the Mailpit magic link.
  3. Open T-JUL's talk page and activate the control.
  4. Copy O's cookies, sign out through the app, and open the file address.
  5. In a new context, set the copied cookies and request the file address.
- **Expected:**
  - Step 1:
    - There is no download, and the page is the sign-in page.
    - The sign-in page's address has no query value that contains the file address or any URL.
    - No response in the chain contains `Patience in Hardship`, `Yusuf Ahmed`, `Masjid Al-Noor` or `BEGIN:VCALENDAR`.
  - Step 2: after sign-in, the browser is on the app's own origin, not on the file address. There are 0 downloads, and no request went to `evil.example`.
  - Step 3: 1 `.ics` download.
  - Step 4: the sign-in page, with no download.
  - Step 5: no `BEGIN:VCALENDAR`; the result is the sign-in page or the not-found reply.

### AC-R2-2 Visibility matrix, feed tokens, and one identical not-found reply
- **Covers:** R2.1, R2.2, R2.4, R2.5, A01, A10 (consistent errors, ASVS 5.0 16.5.1) · **Type:** integration · **Priority:** P0 · **Runner:** anyone with the repo
- **Preconditions:** P-PROD-LOCAL. S's feed token.
- **Steps:**
  1. For each person in {O, S, S2, U, signed out} and each talk in {T-JUL, T-PAST, T-TBA, T-JAN, T-CANCEL, T-DRAFT}, request the file address (30 requests).
  2. Signed out, request T-JUL's file address with `?token=<S's token>`, then with the header `x-feed-token: <S's token>`. Repeat both as U.
- **Expected:**
  - Step 1:
    - O, S and S2 get HTTP 200 with 1 event for T-JUL, T-PAST, T-TBA and T-JAN.
    - O, S and S2 get the not-found reply for T-CANCEL and T-DRAFT.
    - U gets the not-found reply for all 6.
    - Signed out gets the sign-in page for all 6.
  - Step 2: signed out gets the sign-in page, and U gets the not-found reply.
  - No response other than the 200s contains `BEGIN:VCALENDAR`, any test talk title, speaker name or masjid name.
  - Every not-found body is byte-identical once per-request values (request ids, nonces, build hashes) are removed.

### AC-R2-3 Removed, deactivated or unlinked mid-session: not found on the next request
- **Covers:** R2.3, decision 6 · **Type:** integration · **Priority:** P0 · **Runner:** anyone with the repo
- **Preconditions:** P-LOCAL. O-REVOKE, S-DEACT, S-UNLINK and O are signed in, in 4 separate cookie jars. Restore all changes afterwards.
- **Steps:**
  1. Request T-JUL's file as each of the 4: expect 200.
  2. Without signing anyone out, make these changes:
     - Remove O-REVOKE's organizer access, the way organizers are removed today.
     - As O, deactivate "Bilal Rahman".
     - As O, change "Hamza Ali"'s email to `qa-other@masjid.test` (this unlinks the profile, per CLAUDE.md).
  3. Request T-JUL's file again as each of the 4.
- **Expected:**
  - Step 1: 4 × HTTP 200.
  - Step 3: O-REVOKE, S-DEACT and S-UNLINK each get the not-found reply, with no talk details. O still gets HTTP 200 with title `Patience in Hardship — Yusuf Ahmed`.

### AC-R2-4 Unknown, malformed and hostile ids
- **Covers:** R2.6, A05, A10 (ASVS 5.0 2.2.1) · **Type:** integration · **Priority:** P0 · **Runner:** anyone with the repo
- **Preconditions:** P-PROD-LOCAL. Signed in as O.
- **Steps:** Request the file address with the id replaced by each of:
  - `7a1c0000-0000-4000-8000-0000000000ff` (valid format, no such talk)
  - `abc`
  - `12345`
  - an empty id
  - `%20`
  - `' OR '1'='1`
  - `7a1c0000-0000-4000-8000-000000000001' --`
  - `%00`
  - `..%2F..%2Fetc%2Fpasswd`
  - `<script>alert(1)</script>`
  - 2,000 × `a`

  Then request it with T-JUL's id in upper case.
- **Expected:**
  - Each of the 11 replaced ids gets the not-found reply, with two exceptions:
    - The 2,000-character one may instead get HTTP 414 from the platform.
    - The empty id (`/talks//event.ics`) gets a 308 redirect followed by a 404, with no talk details at any step.
  - None of them gets a 5xx, and none contains `BEGIN:VCALENDAR`, an unescaped `<script>`, a stack trace, SQL text, `postgres`, `supabase` or `PGRST`.
  - The upper-case id gets either T-JUL's file or the not-found reply, never another talk and never a 5xx.

---

## R3. Imports correctly into Apple Calendar and Google Calendar

The real imports are manual (MAN-1 to MAN-3). These are the automated pre-checks on the file.

### AC-R3-1 Fixed instants across DST, midnight and Los Angeles
- **Covers:** R3.1, R3.2, R3.3 · **Type:** unit · **Priority:** P0 · **Runner:** anyone with the repo
- **Steps:** Produce and read the files for T-JUL, T-JAN, T-PAST, T-LATE, T-DSTSTART and T-DSTEND. Resolve start and end to UTC, then render them in America/Los_Angeles.
- **Expected:**
  - Every instant equals the README's expected-instants table, in both UTC and Los Angeles. For example:
    - T-DSTSTART: 23:00 – 00:00 UTC (UTC−4).
    - T-DSTEND: 2027-11-08 00:00 – 01:00 UTC (UTC−5).
    - T-LATE: ends on 2027-01-15.
  - No start or end is floating: each date-time has either a `Z` suffix or a TZID.
  - Every TZID used has exactly 1 matching VTIMEZONE (RFC 5545 §3.2.19).

### AC-R3-2 Special text survives, and the file follows the format importers rely on
- **Covers:** R3.5, R1.5 · **Type:** unit · **Priority:** P0 · **Runner:** anyone with the repo
- **Steps:** Produce the file for T-SPECIAL. Inspect the raw text, then the unfolded and unescaped values.
- **Expected:**
  - **Title:** `Tafsir of Surat al-Kahf; verses 1–10, part 2, with Q&A, notes, and discussion — دروس من سورة الكهف — عبد الله بن يوسف`, byte for byte.
  - **Location:** `Masjid Al-Huda; East Campus, 45 Oak Ave, Suite 2, Riverton`.
  - **Notes** contain, each as its own line:
    - `Reflections; trials, and patience`
    - `Part of Kahf, Fridays`
    - the 4 talk-notes lines, consecutive and in order: `Line one`, `Line two; with, punctuation`, `Backslash \ here`, `Arabic: بسم الله الرحمن الرحيم`
  - **Raw text:**
    - The values use `\;`, `\,` and `\\` escapes, with no unescaped `;` or `,` inside the SUMMARY, LOCATION or DESCRIPTION values (RFC 5545 §3.3.11).
    - Every line ends in CR LF.
    - No physical line is longer than 75 octets (§3.1).
    - Each physical line decodes as UTF-8 on its own with 0 U+FFFD replacement characters.
    - The VEVENT has exactly 1 UID and 1 DTSTAMP (§3.6.1), and not both DTEND and DURATION.
