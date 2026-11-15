#!/usr/bin/env node
// Invites an organizer (or the first admin) by email, using the service role key.
//   node --env-file=.env.local scripts/invite.mjs someone@example.com [admin]
// They then sign in at /login with that address.
import { createClient } from "@supabase/supabase-js";

const [email, role = "organizer"] = process.argv.slice(2);
if (!email || !["organizer", "admin"].includes(role)) {
  console.error("Usage: node --env-file=.env.local scripts/invite.mjs <email> [organizer|admin]");
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.");
  process.exit(1);
}
const supabase = createClient(url, key, { db: { schema: "masjid_calendar" }, auth: { persistSession: false } });
const address = email.trim().toLowerCase();
const { error } = await supabase.from("organizer_invites").upsert({ email: address, role });
if (error) {
  console.error(error.message);
  process.exit(1);
}
// If they already have an account, promote/attach it now too.
const { data: users } = await supabase.auth.admin.listUsers({ perPage: 1000 });
const user = users?.users.find((u) => u.email?.toLowerCase() === address);
if (user) {
  const { error: e2 } = await supabase.from("organizers").upsert({ user_id: user.id, email: address, role });
  if (e2) console.error(e2.message);
}
console.log(`Invited ${address} as ${role}. Sign in at /login with that address.`);
