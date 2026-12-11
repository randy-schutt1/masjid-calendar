# Edge cases

Most boundary cases are merged into the acceptance tests as extra expected values:

| Boundary | Where it's tested |
|---|---|
| Time zones, DST start and end, a talk crossing midnight | AC-R1-5 and AC-R3-1 |
| Blank and whitespace-only location parts | AC-R1-3 |
| Arabic, punctuation and long text | AC-R3-2 |
| Malformed ids | AC-R2-4 |
| Concurrent sessions | AC-R2-3 |
| Long and odd file names | SEC-3 |

This file keeps the one case that needs its own test.

### ED-1 The file can't be delivered from a page that is already open
- **Covers:** R1.2 (failure path), R1.4, R2.3, R2.5, decision 6 · **Type:** e2e · **Priority:** P1 · **Runner:** anyone with the repo
- **Preconditions:** P-LOCAL ([README](README.md#how-the-plan-is-run)). Chromium. Tab A is signed in as S-DEACT on T-JUL's page. Tab B is signed in as O. Restore every change afterwards.
- **Steps:**
  1. In tab B, cancel T-JUL. In tab A, without reloading, activate the control. Restore T-JUL to confirmed, and reload tab A.
  2. In tab B, deactivate "Bilal Rahman". In tab A, without reloading, activate the control. Reactivate him, sign in again in tab A if needed, and open T-JUL.
  3. In tab A, clear the app's cookies without reloading, then activate the control.
- **Expected:**
  - Steps 1 and 2: no `.ics` file is saved. The browser shows the plain text `Talk not found.` and nothing else, with no extra UI (decision 6).
  - Step 3: no `.ics` file is saved, and no response contains `BEGIN:VCALENDAR` or `Patience in Hardship`. The browser shows the sign-in page, because an expired or missing session counts as signed out (decision 6, OPEN-QUESTIONS Q9).
