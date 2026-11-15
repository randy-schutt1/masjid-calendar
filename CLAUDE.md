@AGENTS.md

# Masjid Calendar

Community schedule for several masjids: who speaks, where, when, and on what topic,
plus upcoming Islamic dates (Ramadan, Ashura, Eids…). Public visitors read without an
account; invited organizers sign in by email link and edit.

## Stack
- Next.js 16.4 (App Router, **Cache Components on**, Partial Prefetching) + Tailwind 4 + shadcn (base-ui "base-nova" style)
- Supabase (Postgres + Auth magic link) via `@supabase/ssr`. Deploy: Vercel.
- Port **3038**. `./start.sh` starts local Supabase (if `.env.local` points at it) and `next dev`.

## Layout
- `supabase/migrations/` — schema, RLS, grants. `supabase/seed.sql` — Islamic observances + demo data.
- `src/lib/hijri.ts` — Umm al-Qura via `Intl` (`islamic-umalqura`), no dependency. `observancesBetween()` applies organizer offsets.
- `src/lib/recurrence.ts` — recurring slots expanded on the fly; filling one creates an `events` row with `slot_id` + `slot_date`.
- `src/lib/time.ts` — calendar dates are `YYYY-MM-DD` strings in `NEXT_PUBLIC_TIME_ZONE`; `zonedToUtc()` handles DST.
- `src/lib/ical.ts` + `src/app/api/ical` — subscribable feed (`?masjid=`, `?speaker=`, `?only=holidays`).
- `src/lib/entities.ts` — field + zod config driving the generic organizer forms (`/admin/[entity]`). Talks and Islamic dates have their own screens.
- `src/app/admin/actions.ts` — all writes (Server Actions), each calls `requireOrganizer()`; RLS enforces it again in the DB.

## Rules learned the hard way
- **Every Server Component that reads the clock must `await connection()` first** (Cache Components). `todayInZone()`/`Date.now()` before it fails the prerender. Use `requestTime()` instead of `Date.now()` in server components (lint purity rule).
- **Components using `usePathname`/`useSearchParams` must sit inside `<Suspense>`.**
- **Don't write Supabase cookies outside sign-in/sign-out.** `createClient()` defaults to read-only cookies; `src/proxy.ts` refreshes the session on every `/admin` request. A Server Action that sets cookies makes Next re-render inside the action, which threw `InvariantError: ... does not match either cookies or mutableCookies` in Next 16.4 dev. Only `/login` action, `/auth/callback` and `signOut` pass `{ writeCookies: true }`.
- **Supabase no longer grants table privileges by default** — new tables need explicit `grant` statements (see the end of `0001_init.sql`), or every query fails with 42501.
- **Use `z.guid()` not `z.string().uuid()`** — zod 4's uuid() rejects non-RFC variant digits (the seed IDs).

## Always fresh on a phone (Workspace Principle 7)
No service worker, no offline copy. The build name (`VERCEL_DEPLOYMENT_ID`, else commit SHA, else `BUILD_ID`) is baked in as `NEXT_PUBLIC_BUILD`, exposed in `<meta name="app-build">` and served uncached at `/version.json`. `src/components/keep-current.tsx` checks on coming to the front and reloads once, never while a form has edits. Proof: `npm run test:update` (WebKit, iPhone profile, 10 checks). Re-run it against the live site after deploy.

## Commands
- `npm test` — unit tests (Hijri, recurrence, DST, iCal)
- `npm run test:update` — WebKit freshness proof (rebuilds `.next`, serves on 3039)
- `npm run invite -- someone@example.com [admin]` — invite an organizer (needs `SUPABASE_SERVICE_ROLE_KEY`)
- Local mail (magic links): Mailpit at http://127.0.0.1:55424
