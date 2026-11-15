# Masjid Calendar

Plan and publish who is speaking, where, when and on what topic across the masjids in a community — with the Islamic year (Ramadan, Ashura, the Eids and more) built in.

**For everyone (no account):** upcoming talks with filters, a month calendar with Hijri dates, masjid and speaker pages, lecture series, Islamic dates, and calendar subscriptions for Apple/Google/Outlook.

**For organizers (email sign-in link):** schedule talks, set up recurring slots (e.g. every Friday's khutbah) and fill them, get warned about double-bookings, manage masjids/speakers/topics/series, shift Islamic dates after moon sighting, and invite other organizers.

## Run locally
Needs Node 22+, Docker and the Supabase CLI.

```bash
cp .env.example .env.local   # fill from `supabase start` output
./start.sh                   # starts local Supabase + the app on http://localhost:3038
npm run invite -- you@example.com admin
```
Sign in at `/login`; the link arrives in Mailpit (http://127.0.0.1:55424).

## Deploy (Vercel + Supabase)
1. Create a Supabase project (or add Supabase from the Vercel Marketplace) and run the migrations: `supabase link --project-ref <ref> && supabase db push`. Optionally load `supabase/seed.sql` (observances are required; the demo masjids/speakers are not).
2. In Supabase → Authentication → URL Configuration, set Site URL to your domain and add `https://<domain>/auth/callback` to Redirect URLs.
3. In Vercel set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_TIME_ZONE` (e.g. `America/New_York`) and `NEXT_PUBLIC_SITE_NAME`. Deploy.
4. Invite the first admin: `npm run invite -- you@example.com admin` with the hosted project's URL and service role key in your local env.
