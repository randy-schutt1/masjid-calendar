# Repo scout: add talk to calendar (.ics)

Run 2026-12-10. Platform web. Google Sheets tool was available and read. Nothing installed, cloned or forked.

## Recommendation

Borrow 0, fork none: build on `src/lib/ical.ts` (add a single-event builder next to `buildCalendar`). Optionally use `ical.js` (MPL-2.0) or `node-ical` (Apache-2.0) as a dev-only parser in tests, only if the owner approves a new dev dependency.

## Why not a library

The existing writer already emits UTC `DTSTART`/`DTEND` (`...Z`), `UID`, `DTSTAMP`, escaped text, 75-octet folding and CRLF. UTC times mean no VTIMEZONE block is needed, which is the main risk for "right time zone" in Apple and Google Calendar. A one-event file is a small variation of what is there. For single-event output, drop the feed-only lines (`X-WR-CALNAME`, `REFRESH-INTERVAL`) (whether Apple Calendar reacts to `X-WR-CALNAME` on import is unverified).

## Candidates

| Name | URL | Stars | License | Last push | Status | Verdict | Reason | Checklist |
|---|---|---|---|---|---|---|---|---|
| adamgibbons/ics | https://github.com/adamgibbons/ics | 788 | ISC | 2026-12-08 | ok | skip | Permissive and maintained, but duplicates the existing writer and adds a dependency | 1, 3 |
| sebbo2002/ical-generator | https://github.com/sebbo2002/ical-generator | 859 | MIT | 2026-12-09 | ok | skip | Same: heavier than needed; handles VTIMEZONE, which we avoid with UTC | 1, 3 |
| kewisch/ical.js | https://github.com/kewisch/ical.js | 1189 | MPL-2.0 | 2026-12-08 | ok (renamed from mozilla-comm/ical.js) | borrow (test only, flagged) | Parse the generated .ics in unit tests to assert start/end/UID. Dev dependency only, so MPL obligations (file-level copyleft) do not reach app code | 3 |
| jens-maus/node-ical | https://github.com/jens-maus/node-ical | 175 | Apache-2.0 | 2026-12-01 | ok | borrow (test only, alternative) | Permissive alternative parser for round-trip tests | 3 |
| PyCalendar/icalendar | https://github.com/PyCalendar/icalendar | 1198 | BSD-2-Clause | 2026-12-10 | ok (renamed from collective/icalendar) | skip | Python; app is TypeScript | 3 |
| add2cal/add-to-calendar-button | https://github.com/add2cal/add-to-calendar-button | 1491 | NOASSERTION (LICENSE.txt is Elastic License 2.0, see flags) | 2026-12-07 | ok | skip (ideas only) | Web component with Google/Outlook links; Google link and menus are deferred. Unlicensed per rules: no code copied. UX idea only: offer a plain "Add to calendar" button | 1 |
| nwcell/ics.js | https://github.com/nwcell/ics.js | 634 | MIT | 2024-01-02 | stale | skip | Browser VCS generator, stale | 1 |
| johnlarkin1/claude-code-extensions (ics-generator skill) | https://github.com/johnlarkin1/claude-code-extensions | 20 | none | 2026-07-31 | ok | skip | No license; a Claude skill for ad-hoc .ics, not an app dependency. Not read | 1 |
| catendar/skills | https://github.com/catendar/skills | 0 | none | 2026-02-12 | ok | skip | No license, 0 stars | 1 |

## Flags

- kewisch/ical.js: MPL-2.0 (file-level copyleft). Fine as an unmodified dev-only test dependency.
- add2cal/add-to-calendar-button: license reported as `NOASSERTION`; LICENSE.txt is Elastic License 2.0 (source-available, not OSI; restricts offering it as a hosted service and circumventing license-key features). Ideas only, no code copied.
- johnlarkin1/claude-code-extensions and catendar/skills: no license, ideas only.

## Sources

- Owner catalog (Catalog!A1:K1000): read OK, 98 data rows. 8 have a github.com link (Camoufox, Cline, Excalidraw, Kronos, LibreChat, Odysseus, PhotoGIMP, Stirling PDF), none relevant to calendars. The other ~90 have no link and none is calendar-related; not graded (row count from my own tally, approximate).
- SOURCES.md: nothing relevant (no calendar/ICS entries; nothing to re-vet).
- skills.sh: discovery by web search only; found the two ics skills above. Install counts not used.
- GitHub Top-100 (EvanLi/Github-Ranking README): no calendar or ICS project (grep hits were word matches only).
- trendshift.io: fetched; no calendar or ICS repos in the daily list.

## Needs the owner

Nothing required. Optional, only if wanted for tests: `npm i -D ical.js` (https://github.com/kewisch/ical.js) or `node-ical` (https://github.com/jens-maus/node-ical). Not installed.
