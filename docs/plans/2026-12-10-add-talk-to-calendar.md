# Add a Talk to My Calendar Implementation Plan

> **For agentic workers:** Implement this plan task-by-task. Do not start until the user has approved the plan, the mockup and the locked test plan (Checkpoint 1). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An "Add to calendar" button on `/talks/[id]` that downloads a one-event `.ics` file for that talk, behind sign-in, with correct times in Apple and Google Calendar.

**Architecture:** Extend the existing hand-written RFC 5545 writer in `src/lib/ical.ts` with a single-event builder and a shared talk-to-event mapping (so the file and the subscribed feed say the same thing). Serve it from a Route Handler at `/talks/[id]/event.ics` that reads the talk as the signed-in visitor, so the database's existing read rules (`can_view()`) and `src/proxy.ts` do all the gating. Times are written in UTC (`...Z`), so no VTIMEZONE block is needed and every calendar app converts to its own zone.

**Tech Stack:** Next.js 16.4 App Router (Cache Components on), Supabase via `@supabase/ssr`, Tailwind 4 + shadcn `buttonVariants`, `lucide-react` icon, Vitest, Playwright (WebKit). All already installed.

**Spec:** `docs/build/requirements.md` (R1–R3). Repo scout: `docs/build/repo-scout.md`.

## Global Constraints

- No database migration. No new table, column, function or grant.
- No new dependency (runtime or dev). Builders may add nothing. (Owner decided 2026-12-10: no `ical.js` test parser.)
- No new accounts, env vars, settings or setup steps.
- Button text exactly `Add to calendar`. No other new copy except the 404 body `Talk not found.`
- Times in the file: UTC instants (`YYYYMMDDTHHMMSSZ`), never floating local times, no VTIMEZONE.
- The file route must NOT live under `/api/ical` (the proxy skips that prefix, so signed-out requests would not be sent to sign in).
- Every Route Handler / Server Component that reads the clock calls `await connection()` first (project rule, `CLAUDE.md`).
- The button is a plain `<a>`, not `next/link` (no prefetch of the file; Partial Prefetching is on).
- WCAG 2.2 AA for the control; OWASP Top 10:2025 A01 and A10 for the route.
- Do not rename or remove any `data-tour` attribute on the talk page or elsewhere.

## Stack and why

Existing app: Next.js App Router on Vercel with Supabase, unchanged. The feature is one helper, one route and one link, so nothing else is needed.

## Reused (from repo scout)

| Item | Where | License | Use |
|---|---|---|---|
| `buildCalendar`, `escapeText`, `foldLine` | `src/lib/ical.ts` (this repo) | project's own | Escaping, 75-octet folding, CRLF, UTC stamps reused for the single event |
| Feed mapping in `src/app/api/ical/route.ts` | this repo | project's own | Moved into a shared `talkToIcal()` so file and feed match (R1.6) |
| `getEvent()` | `src/lib/data.ts` | project's own | Reads the talk as the signed-in visitor; RLS returns `null` for anyone who may not view |
| `signedInCookies()` | `e2e/sign-in.mjs` | project's own | Local signed-in sessions for the e2e check |

No outside code borrowed. `add-to-calendar-button` (Elastic License 2.0) was ideas only: a single plain button.

## Data model

No change. Reads existing `masjid_calendar.events` (+ masjid, speaker via `speakers_public`, topic, series) through `getEvent()`. Nothing written.

## New dependencies

None.

## Version and ADR

- `package.json` on `origin/main` (f27c115) is `0.1.0` and has never been bumped. Propose **0.2.0** at release (new feature, pre-1.0 minor). Owner decided 2026-12-10: 0.2.0, and start a CHANGELOG.md. `/version.json` reports a build id, not a semver, so the live version number cannot be read from the site.
- No CHANGELOG or ADR folder exists. Owner decided 2026-12-10: start `CHANGELOG.md` at release (release-engineer writes it). No ADR folder. If one is wanted later: **ADR-0001 (provisional, take the next free one at release)** — "Single-talk .ics served from the sign-in session with UTC times, hand-written, no library."

## Checkpoint 1 mockup

One static, clickable HTML mockup of the talk page with two variants (open question 2): (A) outline button with a calendar-plus icon directly under the `<h1>` title; (B) the same button inside the "When" block under the time line. Phone width (375 px) and desktop. Owner picks; Task 3 uses the pick.

## File structure

- Modify `src/lib/ical.ts` — add `talkToIcal()`, `buildEvent()`; factor the timed VEVENT lines into a private helper used by both `buildCalendar` and `buildEvent`.
- Modify `src/app/api/ical/route.ts` — use `talkToIcal()` instead of the inline mapping (behavior unchanged).
- Create `src/app/talks/[id]/event.ics/route.ts` — the download.
- Modify `src/app/talks/[id]/page.tsx` — the button.
- Modify `src/lib/lib.test.ts` — unit tests.
- Create `e2e/talk-ics.mjs`, modify `e2e/sign-in.mjs` (add an `uninvited` role), modify `package.json` (script `test:ics`).
- Modify `CLAUDE.md` — one line under Layout.

## Review Focus

1. **Signed-out request to the file address** (e.g. a link pasted into a chat): must go to `/login?next=/talks/<id>/event.ics`, never return the file. Pinned in Task 2 e2e (`signed out → 307 to /login`).
2. **Signed-in but uninvited person:** the route has no `ViewerGate` (layouts don't wrap Route Handlers), so the database must be what refuses. Pinned in Task 2 e2e (`uninvited → 404`).
3. **Daylight-saving boundary:** a July talk and a January talk at the same local time must differ by one hour in UTC. Pinned in Task 1 unit test and Task 2 e2e (page time equals file time in America/New_York).
4. **Speaker "To be announced" / masjid with blank address or city:** no `—` with an empty name, no `, ,` in the location. Pinned in Task 1 unit test `talkToIcal handles missing speaker and blank address`.
5. **Arabic or long titles and notes with commas/semicolons/newlines:** escaped and folded at 75 octets without splitting a character. Pinned in Task 1 unit test `buildEvent escapes and folds non-ASCII text`.

Not automatable here (manual checks section): whether iPhone Safari shows the "Add to Calendar" sheet for an `attachment` `.ics` response (unverified), and Google Calendar import.

---

### Task 1: Single-event builder and shared talk mapping

Serves R1.5, R1.6, R3.1–R3.5.

**Files:**
- Modify: `src/lib/ical.ts`
- Modify: `src/app/api/ical/route.ts:41-49` (the `events.map(...)` passed to `buildCalendar`)
- Test: `src/lib/lib.test.ts` (inside `describe("ical")`)

**Interfaces:**
- Consumes: `TalkEvent` type from `src/lib/data.ts` (use `import type`, so `ical.ts` stays free of server imports).
- Produces:
  - `export type IcalTalk = Pick<TalkEvent, "id" | "title" | "starts_at" | "ends_at" | "status" | "notes" | "masjid" | "speaker" | "topic" | "series">`
  - `export function talkToIcal(e: IcalTalk, origin: string): IcalTimed` — `uid: \`${e.id}@${new URL(origin).host}\``; `summary`: `` `${title} — ${speaker.full_name}` `` or `title`; `location`: `[masjid.name, masjid.address, masjid.city]` non-blank joined by `", "` (omit the property when empty); `description`: `[topic.title, series && \`Part of ${series.title}\`, notes, \`${origin}/talks/${id}\`]` non-blank joined by `"\n"`; `cancelled: status === "cancelled"`. Same values the feed uses today.
  - `export function buildEvent(event: IcalTimed, now = new Date()): string` — `VCALENDAR` with `VERSION:2.0`, `PRODID:-//Masjid Calendar//EN`, `CALSCALE:GREGORIAN`, `METHOD:PUBLISH`, then exactly one VEVENT; no `X-WR-CALNAME`, no `REFRESH-INTERVAL`. Folded, CRLF-joined, trailing CRLF, like `buildCalendar`.

- [ ] **Step 1: Write the failing tests** in `describe("ical")`:

```ts
const talk = (over: Partial<IcalTalk> = {}): IcalTalk => ({
  id: "11111111-1111-4111-8111-111111111111", title: "Tafsir, Al-Kahf; part 1",
  starts_at: zonedToUtc("2027-07-15", "18:30").toISOString(), ends_at: zonedToUtc("2027-07-15", "19:45").toISOString(),
  status: "confirmed", notes: "Bring a mushaf",
  masjid: { id: "m", name: "Masjid An-Noor", color: "#000", address: "1 Main St", city: "Springfield" },
  speaker: { id: "s", full_name: "Yusuf Ali", title: "Shaykh" },
  topic: { id: "t", title: "Surah Al-Kahf", category: null }, series: { id: "se", title: "Friday Tafsir" }, ...over,
});

it("buildEvent writes one event with UTC times across daylight saving", () => {
  const summer = buildEvent(talkToIcal(talk(), "https://x.test"), new Date("2026-12-10T00:00:00Z"));
  const winter = buildEvent(talkToIcal(talk({ starts_at: zonedToUtc("2027-01-14", "18:30").toISOString(), ends_at: zonedToUtc("2027-01-14", "19:45").toISOString() }), "https://x.test"));
  expect(summer).toContain("DTSTART:20270715T223000Z");
  expect(summer).toContain("DTEND:20270715T234500Z");
  expect(winter).toContain("DTSTART:20270114T233000Z");
  expect(summer.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  expect(summer).not.toContain("X-WR-CALNAME");
  expect(summer).not.toContain("REFRESH-INTERVAL");
  expect(summer).not.toContain("VTIMEZONE");
  expect(summer).toContain("UID:11111111-1111-4111-8111-111111111111@x.test");
  expect(summer).toContain("STATUS:CONFIRMED");
  expect(summer.startsWith("BEGIN:VCALENDAR\r\n") && summer.endsWith("END:VCALENDAR\r\n")).toBe(true);
});

it("talkToIcal matches the feed's title, location and notes", () => {
  const e = talkToIcal(talk(), "https://x.test");
  expect(e.summary).toBe("Tafsir, Al-Kahf; part 1 — Yusuf Ali");
  expect(e.location).toBe("Masjid An-Noor, 1 Main St, Springfield");
  expect(e.description).toBe("Surah Al-Kahf\nPart of Friday Tafsir\nBring a mushaf\nhttps://x.test/talks/11111111-1111-4111-8111-111111111111");
});

it("talkToIcal handles missing speaker and blank address", () => {
  const e = talkToIcal(talk({ speaker: null, topic: null, series: null, notes: null, masjid: { id: "m", name: "Masjid An-Noor", color: "#000", address: null, city: "" } }), "https://x.test");
  expect(e.summary).toBe("Tafsir, Al-Kahf; part 1");
  expect(e.location).toBe("Masjid An-Noor");
  expect(e.description).toBe("https://x.test/talks/11111111-1111-4111-8111-111111111111");
});

it("buildEvent escapes and folds non-ASCII text", () => {
  const ics = buildEvent(talkToIcal(talk({ title: "تفسير سورة الكهف، الجزء الأول; with notes, " + "x".repeat(80) }), "https://x.test"));
  for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  expect(ics.replace(/\r\n /g, "")).toContain("SUMMARY:تفسير سورة الكهف، الجزء الأول\\; with notes\\, ");
});
```

Adjust the `masjid` literal's `address`/`city` to the real `Masjid` field types if they are `string | null`.

- [ ] **Step 2: Run** `npx vitest run src/lib/lib.test.ts` — Expected: FAIL (`buildEvent` / `talkToIcal` not exported).
- [ ] **Step 3: Implement** `talkToIcal`, `buildEvent` and the private VEVENT-lines helper in `src/lib/ical.ts`; make `buildCalendar` use the helper (output byte-identical to today). Replace the inline mapping in `src/app/api/ical/route.ts` with `events.map((e) => talkToIcal(e, url.origin))`.
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run lint` — Expected: all pass, including the existing `builds a valid feed...` test unchanged.
- [ ] **Step 5: Commit** — `git add src/lib/ical.ts src/lib/lib.test.ts src/app/api/ical/route.ts && git commit -m "Add a single-event iCal builder shared with the feed"`

### Task 2: The download route, gated like the talk page

Serves R1.2, R1.5, R2.1–R2.8, R3.1 (automated proxy).

**Files:**
- Create: `src/app/talks/[id]/event.ics/route.ts`
- Modify: `e2e/sign-in.mjs` (role `"uninvited"`: create the auth user only, no organizer row, no speaker row)
- Create: `e2e/talk-ics.mjs`
- Modify: `package.json` scripts: `"test:ics": "node e2e/talk-ics.mjs"`

**Interfaces:**
- Consumes: `talkToIcal`, `buildEvent` (Task 1); `getEvent(id)` from `src/lib/data.ts` (default client = signed-in visitor); `isUuid` from `src/lib/params.ts`; `dateInZone` from `src/lib/time.ts`.
- Produces: `GET /talks/<id>/event.ics` and `export async function GET(request: NextRequest, ctx: RouteContext<"/talks/[id]/event.ics">): Promise<Response>`.

Behavior: `await connection()`; `const { id } = await ctx.params`; if `!isUuid(id)` → 404. `const e = await getEvent(id)`; if `!e || e.status !== "confirmed"` → 404 (drafts and, per open question 1 (a), cancelled). 404 = body `Talk not found.`, `Content-Type: text/plain; charset=utf-8`, `Cache-Control: no-store`. 200 = `buildEvent(talkToIcal(e, new URL(request.url).origin))` with `Content-Type: text/calendar; charset=utf-8`, `Content-Disposition: attachment; filename="talk-${dateInZone(new Date(e.starts_at))}.ics"`, `Cache-Control: private, no-store`. Any thrown error is not caught into a 200; `getEvent` already returns `null` on query errors, so failures answer 404 (A10). No change to `src/proxy.ts`: its matcher already covers this path (verify, don't edit).

- [ ] **Step 1: Write the failing e2e** `e2e/talk-ics.mjs`, same `check()`/PASS-FAIL style as `e2e/update.mjs`, against a running local dev server (`process.argv[2] ?? "http://localhost:3038"`), local Supabase only. Setup with the service role key from `.env.local` (refuse unless the Supabase URL is 127.0.0.1/localhost, as `sign-in.mjs` does): pick a seeded confirmed talk; insert one `draft` and one `cancelled` talk (cleaned up in `finally`). Checks, using `fetch` with `redirect: "manual"` and the cookie header built from `signedInCookies(url, role)`:
  - `organizer: confirmed → 200, text/calendar, 1 VEVENT, attachment filename ends .ics`
  - `organizer: response cache header contains no-store`
  - `organizer: file SUMMARY/LOCATION equal the talk's feed entry` (fetch `/api/ical?token=<organizer feed token via my_feed_token()>` and compare that UID's lines)
  - `organizer: DTSTART formatted in America/New_York equals the time shown on /talks/<id>` (WebKit page text for the "When" block vs `formatTime`-equivalent `Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"numeric",minute:"2-digit"})` of DTSTART)
  - `speaker: confirmed → 200` (open `/me` with the speaker cookies first: `signedInCookies` skips `/auth/callback`, so `claim_speaker()` links the profile only on `/me`)
  - `signed out → 307 to /login?next=%2Ftalks%2F<id>%2Fevent.ics, body has no talk title`
  - `uninvited → 404, body has no talk title`
  - `organizer: draft → 404`, `organizer: cancelled → 404`
  - `organizer: unknown uuid → 404`, `organizer: "not-a-uuid" → 404`
  - `deactivated speaker → 404` (set the e2e speaker `active=false`, request, then restore `active=true`)
  - `file address has no token= and no @` (string check on the href in Task 3, and on the route path here)
- [ ] **Step 2: Run** `./start.sh` in one shell (port 3038 free first: `lsof -nP -iTCP:3038 -sTCP:LISTEN`), then `npm run test:ics` — Expected: FAIL (route returns 404 for the confirmed talk).
- [ ] **Step 3: Implement** the route as above.
- [ ] **Step 4: Run** `npm run test:ics && npm test && npm run typecheck && npm run lint` — Expected: all PASS.
- [ ] **Step 5: Commit** — `git add src/app/talks e2e package.json && git commit -m "Serve one talk as an .ics file to people who can see it"`

### Task 3: "Add to calendar" button on the talk page

Serves R1.1, R1.2, R1.4, WCAG 2.2 AA note. Placement from the Checkpoint 1 mockup pick (default (A) if the owner picked it).

**Files:**
- Modify: `src/app/talks/[id]/page.tsx`
- Modify: `e2e/talk-ics.mjs` (UI checks)

**Interfaces:**
- Consumes: route `/talks/<id>/event.ics` (Task 2); `buttonVariants` from `src/components/ui/button.tsx`; `CalendarPlus` from `lucide-react`.
- Produces: `<a href={\`/talks/${e.id}/event.ics\`} className={buttonVariants({ variant: "outline" })}>` containing `<CalendarPlus aria-hidden="true" />` and the text `Add to calendar`, rendered only when `e.status === "confirmed"`. No `download` attribute (leave the iPhone to the response headers; see Review Focus), no `target`, not `next/link`.

- [ ] **Step 1: Add failing UI checks** to `e2e/talk-ics.mjs` (WebKit, desktop and `devices["iPhone 15"]` contexts, signed in as organizer):
  - `confirmed talk shows exactly 1 link named "Add to calendar"` (`getByRole("link", { name: "Add to calendar" })` count 1)
  - `cancelled talk shows 0 "Add to calendar" links`
  - `click → download event, suggestedFilename ends .ics, page URL unchanged`
  - `keyboard: focus the link via Tab and press Enter → download event`
  - `link bounding box is at least 24×24 CSS px` (WCAG 2.2 2.5.8)
- [ ] **Step 2: Run** `npm run test:ics` — Expected: the new checks FAIL.
- [ ] **Step 3: Implement** the link in `page.tsx` at the picked position.
- [ ] **Step 4: Run** `npm run test:ics && npm run test:tour && npm test && npm run typecheck && npm run lint` — Expected: all PASS (`test:tour` proves no tour step broke).
- [ ] **Step 5: Commit** — `git add src/app/talks e2e && git commit -m "Add an Add to calendar button to the talk page"`

### Task 4: Docs and version

Serves the release ceremony; no requirement IDs.

**Files:**
- Modify: `CLAUDE.md` — in Layout, after the `src/lib/ical.ts` line: "`/talks/[id]/event.ics` — one talk as an .ics download (the "Add to calendar" button). Uses the sign-in session, not a feed token; `src/proxy.ts` and the database's read rules gate it like the talk page. `talkToIcal()` is shared with the feed, so both say the same thing." Add `npm run test:ics` under Commands.
- Modify: `package.json` `version` → `0.2.0` (owner decided yes; done by release-engineer, not the builder).
- Create: `HANDOFF.md` at the end of the session if anything stays open (global rule), with an External blockers section for the manual checks below.

- [ ] **Step 1:** Edit the files above.
- [ ] **Step 2: Run** `npm run typecheck && npm run lint && npm test` — Expected: PASS.
- [ ] **Step 3: Commit** — `git add CLAUDE.md package.json HANDOFF.md && git commit -m "Document the talk .ics download"`

## Manual checks (owner or device; cannot run in WebKit)

Record each as pass/fail in the release report; anything not done goes in HANDOFF External blockers.

1. **R1.3, R3.1 iPhone:** on the live site after deploy (preview deployments can't complete sign-in: only the production callback URL is allowed in Supabase), tap "Add to calendar" on a July-dated and a January-dated confirmed talk in Safari → the Calendar sheet lists 1 event with the page's times. Unverified whether iOS shows the sheet for an `attachment` response; if it saves to Files instead, switch the header to `inline` and re-check.
2. **R3.1, R3.2 Mac:** local or live, Safari download → open in Calendar.app with macOS time zone New York, then Los Angeles (−3 h). Changing the Mac's time zone is a system setting: the owner does it.
3. **R3.3 Google Calendar web:** Settings → Import & export → Import the two files → times match the page. Needs the owner's Google sign-in.
4. **R3.4:** each import adds 1 event to a chosen existing calendar; no new calendar appears.
5. **R3.5:** a talk with an Arabic title and multi-line notes imports with text unchanged (seed or temporary local talk).

## Self-review

- Coverage: R1.1/1.2/1.4 → Task 3; R1.3 → manual 1; R1.5/1.6 → Tasks 1–2; R2.1–2.8 → Task 2; R3.1 → Task 1 unit + Task 2 e2e + manual 1–2; R3.2 → manual 2; R3.3 → manual 3; R3.4 → manual 4; R3.5 → Task 1 unit + manual 5. Non-functional: A01/A10 → Task 2; WCAG → Task 3.
- Names used across tasks: `IcalTalk`, `talkToIcal(e, origin)`, `buildEvent(event, now?)`, route `/talks/<id>/event.ics`, script `test:ics`, sign-in role `"uninvited"`.
