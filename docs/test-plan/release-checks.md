# Release checks

These are the standing checks that the project's `CLAUDE.md` and the global working rules require, plus the owner's release decisions.

- Live site: https://masjid-calendar.vercel.app.
- Merging to `main` deploys production.
- Not included: Forge Portal wiring (the project's CLAUDE.md doesn't require it) and migration-before-merge (there is no migration, REL-3).

### REL-1 Local gate: unit tests, lint, typecheck, plan IDs, CI status
- **Covers:** standing (CLAUDE.md `npm test`; global rules) · **Type:** integration · **Priority:** P0 · **Runner:** anyone with the repo and `gh` access
- **Steps:**
  1. Run `npm test`, then the project's lint and typecheck commands.
  2. Search the unit and browser suites for each automated plan ID.
  3. Read the pull request's check runs with `gh`.
- **Expected:**
  - Step 1:
    - 0 failures and 0 errors.
    - The existing Hijri, recurrence, DST and iCal tests are present and pass.
  - Step 2: each of the 27 automated plan IDs starts at least 1 test name.
  - Step 3:
    - Every required check is a success, or GitHub did not start the checks. If they didn't start, the QA report says "CI did not run", and REL-1 to REL-3 plus every P0 test passing locally is the gate.
    - There is no merge while a check is pending.

### REL-2 App starts as documented; freshness and tour proofs pass
- **Covers:** standing (CLAUDE.md `./start.sh`, `npm run test:update`, `npm run test:tour`), NF6 · **Type:** e2e · **Priority:** P0 · **Runner:** anyone with the repo
- **Preconditions:** Ports 3038 and 3039 are free (`lsof -nP -iTCP:<port> -sTCP:LISTEN` shows nothing).
- **Steps:**
  1. Run `./start.sh` from this worktree. Sign in as O and open T-JUL.
  2. Run `npm run test:tour -- http://localhost:3038`.
  3. Run `npm run test:update`.
- **Expected:**
  - Step 1:
    - The app answers on 3038, and the page has 1 `Add to calendar` control.
    - No new prompt, account, key or install step was needed.
  - Step 2: passes for organizer and speaker, on iPhone and desktop.
  - Step 3: all 10 checks pass.

### REL-3 Repo changes: version, CHANGELOG, no migration, no new env vars
- **Covers:** D4, NF5, NF6 · **Type:** integration · **Priority:** P0 · **Runner:** anyone with the repo, with Vercel CLI access to the linked project
- **Steps:**
  1. Read the version in `package.json` and read `CHANGELOG.md`.
  2. `git fetch`, then compare `supabase/migrations/` between `origin/main` and the branch head.
  3. List the Vercel env var names, and run `git check-ignore .env .env.local`.
- **Expected:**
  - Step 1:
    - The version is exactly `0.2.0`.
    - `CHANGELOG.md` exists at the repo root and has a dated `0.2.0` entry that mentions `Add to calendar`.
  - Step 2: 0 files added, changed or removed.
  - Step 3:
    - No env var name was added by this branch. The 4 names in CLAUDE.md are present.
    - Both env paths are ignored by git.

### REL-4 Live after deploy: new build, no service worker, freshness, file address closed
- **Covers:** standing (CLAUDE.md, Workspace Principle 7), decision 9, R2.1 and R2.6 on production · **Type:** e2e · **Priority:** P0 · **Runner:** anyone with the repo and Vercel deploy access (`update-live.mjs` makes 1 extra production deployment). No sign-in needed.
- **Steps:**
  1. Request `/version.json` with caching disabled.
  2. In a fresh WebKit context, open the live sign-in page, wait 5 seconds, and read the service worker registrations and the Cache Storage keys.
  3. Run `node e2e/update-live.mjs`.
  4. With no cookies, open the live file address for `7a1c0000-0000-4000-8000-0000000000ff`, `abc`, and the real talk id noted in MAN-2.
- **Expected:**
  - Step 1: the build id equals the production deployment the merge created, not the previous one.
  - Step 2: 0 service workers and 0 Cache Storage keys.
  - Step 3: passes.
  - Step 4: all 3 land on the live sign-in page, with no download, no `BEGIN:VCALENDAR` and no talk title.
