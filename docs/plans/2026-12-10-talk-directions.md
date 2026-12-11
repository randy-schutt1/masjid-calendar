# Talk Directions Implementation Plan

> **For agentic workers** The owner approved the Checkpoint 1 trims. Sahil locks and commits the revised test plan before the builder writes the planned tests. Work runs through independent QA and Checkpoint 2.

**Goal** Add one Directions link under Where on a talk’s page when the masjid has a street address.\
**Architecture** Render a plain HTTPS anchor from the address already returned with the talk. Every browser gets the same Apple Maps directions URL. The browser and operating system handle the handoff.\
**Tech stack** Keep the existing Next.js 16.4.6 App Router, React, Supabase, Tailwind, and Vercel setup. The existing request-scoped server rendering can produce the link.\
**Spec** [Talk directions requirements](../build/requirements.md)

## Global constraints

- Use `https://maps.apple.com/directions?destination=…` on every platform, with one destination parameter. Apple Maps handles the link where available and its website serves as the fallback in supported browsers. [Apple directions URLs](https://developer.apple.com/documentation/mapkit/unified-map-urls.md#request-directions), [Apple Maps link handling](https://developer.apple.com/videos/play/wwdc2025/204/?time=463), [Apple Maps browser compatibility](https://support.apple.com/en-us/120585)
- Keep the existing talk page style and access rules. Apply WCAG 2.2 AA to the link and OWASP ASVS 5.0.0 to access and outbound destination handling. [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [OWASP ASVS 5.0.0](https://asvs.owasp.org/)
- New dependencies, API keys, and application environment variables are **none**. The owner approved `npm ci` from the existing lockfile. Sahil handles the installation.

## Data, access, and reuse

- `getEvent(id)` in `src/lib/data.ts` already reads the related masjid’s nullable `address` and `city` using the viewer session. The talk page displays those values under Where. Organizer fields trim text and convert empty values to null. The link must also handle legacy whitespace-only values. No schema, query, or migration change is needed.
- `src/proxy.ts` redirects signed-out visitors to login. `src/components/viewer-gate.tsx` shows the private-calendar notice to uninvited sign-ins. The existing Supabase policies enforce organizer or active linked-speaker access for page reads. The talk page rejects missing talks and drafts before rendering its content.
- Borrow the plain anchor and referrer suppression from `src/app/masjids/[id]/page.tsx`. The owner’s repo has no reported SPDX license. The installed Next.js dependency is MIT. The owner’s Apple Maps decision supersedes the scout’s provider recommendation. The scout’s third-party projects contribute no code or packages. [Repository scout](../build/repo-scout.md)

## Review focus

- A cancelled talk uses the confirmed talk’s address rule. Drafts, missing talks, and unauthorized views disclose no link.
- A missing masjid or blank street yields zero links. A street with a blank city yields a street-only destination.
- Punctuation, non-Latin text, and query-like text decode as part of one destination. Viewing the page sends zero Apple Maps requests, and activating the link shares no referrer or private calendar details.
- iPhone, Android Chrome, and desktop browser profiles use the identical URL. Use a physical iPhone for native handoff evidence and a supported browser without app handling for website fallback evidence.

## Slice 1 — Open Apple Maps directions from a talk

**Requirements** R1, R2, R3. **Earlier slices** None.

**Files and interface**

- `src/app/talks/[id]/page.tsx` renders either zero links or one link named “Directions” in the existing Where group using the authorized `getEvent` result.
- `e2e/talk-directions.mjs` exercises the normal talk route and follows the locked test plan’s IDs and assertions. Reuse Playwright and applicable fixture and session patterns from `e2e/talk-ics-lib.mjs` and `e2e/sign-in.mjs`.

- [ ] Write the locked automated cases first. Cover link placement and accessibility, address variants, lifecycle and viewer access, and URL parity across browser profiles. Intercept Apple Maps in the browser to exercise activation and verify the decoded destination, absence of other parameters, zero requests before activation, and no referrer. Check that Add to calendar still appears on a confirmed talk.
- [ ] Run `node e2e/talk-directions.mjs` against the local production build with isolated fixtures. Record a failing positive assertion for the absent Directions link, then commit the tests locally before touching app code.
- [ ] Read `node_modules/next/dist/docs/01-app/01-getting-started/04-linking-and-navigating.md` before editing, as required by `AGENTS.md`. In `Talk`, trim the saved street and city, join the nonblank parts with a comma and space, and encode the result once as the sole `destination` value. Add one same-tab anchor with `rel="noreferrer"` after the location details, conditional on a nonblank street. Use the existing primary link color, an underline, a visible focus state, and the mockup’s tap area. Use the same anchor for every browser.
- [ ] Rebuild and rerun the direction suite, `npm run typecheck`, `npm run lint`, and `npm test`. All checks and `npm run build` must pass before the local implementation commit. Run the existing local WebKit freshness check in its own run.
- [ ] During independent QA, record the physical iPhone Apple Maps handoff and supported-browser website fallback using a phone-reachable test build if needed and a known mappable public address in a synthetic fixture. Browser-profile checks cover Android Chrome and desktop URL and navigation parity. MAN-2 is removed.

## Local test setup and ports

- Before dev, browser tests, or long suites, use the worktree’s `/preflight` with every intended port and use only the reported free ports. Check `/version.json` against this worktree’s served build. Record and stop only processes started by the current run.
- For dev, use `npm run dev -- --port <free-dev-port>`. Assign a separate preflight-approved port to the directions fixture server using the existing `startApp({ port, … })` pattern if reused. If running the existing calendar-file fixture suite, pass `TALK_ICS_PORT=<free-fixture-port> npm run test:ics` and preflight the immediately following port for its TCP forwarder.
- Run freshness with `UPDATE_PORT=<free-freshness-port> npm run test:update`. Sequence dev, fixture builds, and freshness runs within the worktree because they use Next build output. Use the prepared isolated local Supabase and its existing schema, with run-specific synthetic talks, masjids, and sign-ins. The fixture and freshness tools can write test rows. Target only the isolated local instance.

## Human gates and release

- **Checkpoint 1** The owner approved with trims and approved the lockfile install. Sahil locks and commits the revised test plan before implementation.
- **Data gate** The owner authorized build and QA setup and teardown of synthetic fixtures in the verified, pre-provisioned local test database. Check fixed fixture IDs for collisions before each run and clean up only synthetic records that run created. App migrations, auth or access-rule changes, and deletion of existing, shared, or production records require separate owner approval. Shared and production data mutations are outside this build’s scope.
- **Checkpoint 2 and release gate** Stop after independent QA at Checkpoint 2. Push, merge, and deploy require separate owner approval. A merge into `main` deploys production, and `node e2e/update-live.mjs` creates an additional production deployment. Live verification after approval checks `/version.json` and the talk’s Directions link with an invited sign-in.
- **Version and ADR** Fetched `origin/main` at `3bcfe1068f9f326e7d87a60f597553a550205bc5` has version `0.2.1` in `package.json` and `package-lock.json`. Propose `0.3.0` and a dated changelog entry at release. The provider choice is reversible within one page and needs no ADR.

## Do Not Touch

- Masjid details, calendar lists, the onboarding tour, Add to calendar, calendar files, feed subscriptions, and organizer forms.
- Auth and proxy rules, schemas and migrations, shared or production data, runtime and hosting configuration, dependency manifests, and the locked test plan.
