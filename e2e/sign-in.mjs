// Session cookies for a local test organizer, speaker or masjid person ("leader"), the way a real one
// stays signed in (the cookies @supabase/ssr sets). Local Supabase only: it
// needs the service role key from .env.local. Never point it at the live site.
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

export async function signedInCookies(url, role = "organizer", email = `e2e-${role}@masjid.test`) {
  process.loadEnvFile(".env.local");
  const { NEXT_PUBLIC_SUPABASE_URL: sbUrl, NEXT_PUBLIC_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service } = process.env;
  if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(sbUrl ?? "") || !service) throw new Error("needs the local Supabase from .env.local");
  const admin = createClient(sbUrl, service, { auth: { persistSession: false } });
  const created = await admin.auth.admin.createUser({ email, email_confirm: true });
  const user = created.data.user ?? (await admin.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === email);
  const db = admin.schema("masjid_calendar");
  if (role === "organizer") {
    await db.from("organizers").upsert({ user_id: user.id, email, role: "organizer" });
  } else if (role === "speaker") {
    // A speaker profile with this email; the app links it on first visit.
    const { data: existing } = await db.from("speakers").select("id").eq("email", email).maybeSingle();
    if (!existing) await db.from("speakers").insert({ full_name: "E2E Speaker", email, active: true });
  }
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) throw link.error;
  const jar = [];
  const ssr = createServerClient(sbUrl, anon, { cookies: { getAll: () => [], setAll: (c) => jar.push(...c) } });
  const { error } = await ssr.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "magiclink" });
  if (error) throw error;
  return jar.map(({ name, value }) => ({ name, value, url }));
}
