// Proof that admins hear when a speaker with a talk coming up has no email, and
// that the speaker can register from the private link in that mail. Builds
// nothing: run `npm run build` first. Serves on 4981 with a stand-in for the
// email service on 4982, against the *local* Supabase from .env.local, and
// removes what it made. Run: npm run test:register
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { chromium, devices } from "playwright";
import { signedInCookies } from "./sign-in.mjs";

const PORT = 4981, url = `http://localhost:${PORT}`, SECRET = "e2e-secret-" + randomUUID(), run = randomUUID().slice(0, 6);
await signedInCookies(url); // loads .env.local and refuses a non-local database
const { NEXT_PUBLIC_SUPABASE_URL: sb, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: service } = process.env;
const opts = { db: { schema: "masjid_calendar" }, auth: { persistSession: false } };
const db = createClient(sb, service, opts), anon = createClient(sb, anonKey, opts);
const must = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
const speakerMail = `samir-${run}@masjid.test`, otherMail = `other-${run}@masjid.test`, admin = `admin-${run}@masjid.test`;

let failed = 0, n = 0;
const check = (name, ok, detail = "") => { n++; if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : ` ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); };
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 100)); } };
const seen = (l) => l.first().waitFor({ timeout: 8000 }).then(() => true, () => false);

const mails = [];
const mailServer = createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)).on("end", () => { mails.push(JSON.parse(b)); res.end("{}"); }); }).listen(4982);
const [oldConfig, oldSettings] = await Promise.all([must(db.from("notify_config").select("*").maybeSingle()), must(db.from("settings").select("*").single())]);
await must(db.from("notify_config").upsert({ id: true, secret_sha256: createHash("sha256").update(SECRET).digest("hex") }));
await must(db.from("settings").update({ from_hour: 0, until_hour: 24, tell_speakers: false }).eq("id", true));
const app = spawn("npx", ["next", "start", "-p", String(PORT)], {
  env: { ...process.env, PORT: String(PORT), RESEND_API_URL: "http://localhost:4982", RESEND_API_KEY: "x", EMAIL_FROM: "Cal <c@cal.test>", CRON_SECRET: SECRET }, stdio: ["ignore", "ignore", "inherit"], detached: true,
});
const cron = () => fetch(`${url}/api/cron/upcoming`, { headers: { authorization: `Bearer ${SECRET}` } }).then((r) => r.json());
const toAdmin = () => mails.filter((m) => m.to[0] === admin && m.subject.startsWith("No email saved"));
const users = [];
let masjid, speakers = [], browser;
try {
  if (!(await until(() => fetch(url + "/version.json").then((r) => r.ok, () => false), 20000))) throw new Error("the app did not start");
  const adminUser = (await db.auth.admin.createUser({ email: admin, email_confirm: true })).data.user; users.push(adminUser.id);
  await must(db.from("organizers").insert({ user_id: adminUser.id, email: admin, role: "admin" }));
  masjid = await must(db.from("masjids").insert({ name: `Masjid Reg ${run}` }).select().single());
  speakers = await must(db.from("speakers").insert([{ full_name: `Samir ${run}` }, { full_name: `Umar ${run}` }, { full_name: `Idle ${run}` }, { full_name: `Known ${run}`, email: `known-${run}@masjid.test` }]).select());
  const [samir, umar, idle, known] = speakers;
  const talk = (s, days, title = "Talk") => ({ masjid_id: masjid.id, speaker_id: s.id, title, status: "confirmed", starts_at: new Date(Date.now() + days * 864e5).toISOString(), ends_at: new Date(Date.now() + days * 864e5 + 36e5).toISOString() });
  await must(db.from("events").insert([talk(samir, 5), talk(samir, 6), talk(known, 7), talk(idle, -7)]));

  // The admins hear.
  await cron(); await cron();
  const first = toAdmin();
  check("admins get one email about it", first.length === 1, first.map((m) => m.subject));
  const link = first[0]?.text.match(new RegExp(`Samir ${run}: (https?:\\S+/register/\\w{64})`))?.[1];
  check("it has the speaker's talks, where to add the email, and the link to pass on", first[0]?.text.includes(`Samir ${run}: 2 talks`) && first[0].text.includes(`/admin/speakers/${samir.id}`) && !!link, first[0]?.text);
  check("not speakers with an email, or with nothing coming up", !first[0]?.text.includes(`Known ${run}`) && !first[0]?.text.includes(`Idle ${run}`));
  const admins = (await must(db.from("organizers").select("email").eq("role", "admin"))).map((o) => o.email.toLowerCase());
  check("only admins get those links", mails.filter((m) => m.text.includes("/register/")).every((m) => admins.includes(m.to[0])));
  await must(db.from("events").insert(talk(umar, 8))); await cron();
  check("someone new without an email is news", toAdmin().length === 2 && toAdmin()[1].text.includes(`Umar ${run}: 1 talk on`), toAdmin().at(-1)?.text);
  await must(db.from("speaker_links").update({ told_at: new Date(Date.now() - 8 * 864e5).toISOString() }).eq("speaker_id", samir.id)); await cron(); await cron();
  check("a week later it is repeated, once", toAdmin().length === 3);

  // The speaker registers from a phone.
  const token = new URL(link).pathname.split("/").pop(), path = `/register/${token}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const phone = async (cookies) => { const c = await browser.newContext({ ...devices["iPhone 15"], defaultBrowserType: undefined }); if (cookies) await c.addCookies(cookies); return c.newPage(); };
  const out = await phone(); const errors = []; out.on("pageerror", (e) => errors.push(e.message));
  await out.goto(url + path);
  check("signed out, the link asks them to sign in", (await seen(out.getByText(`Welcome, Samir ${run}`))) && (await seen(out.getByRole("button", { name: "Continue with Google" }))));
  check("and brings them back to the link", (await out.locator('input[name="next"]').first().getAttribute("value")) === path);
  if (process.env.SHOTS) await out.screenshot({ path: `${process.env.SHOTS}/register-out.png` });
  await out.goto(`${url}/register/${"0".repeat(64)}`);
  check("a made-up link shows nothing", await seen(out.getByText("This link no longer works")));

  // A sign-in with no profile yet: not signedInCookies' speaker role, which would make one.
  const user = (await db.auth.admin.createUser({ email: speakerMail, email_confirm: true })).data.user; users.push(user.id);
  const jarFor = async (email) => {
    const jar = [];
    const l = await db.auth.admin.generateLink({ type: "magiclink", email });
    const { error } = await createServerClient(sb, anonKey, { cookies: { getAll: () => [], setAll: (c) => jar.push(...c) } }).auth.verifyOtp({ token_hash: l.data.properties.hashed_token, type: "magiclink" });
    if (error) throw error;
    return jar.map(({ name, value }) => ({ name, value, url }));
  };
  const cookies = await jarFor(speakerMail);
  const asUser = createServerClient(sb, anonKey, { db: { schema: "masjid_calendar" }, cookies: { getAll: () => cookies, setAll: () => {} } });
  check("signing in alone gives no access", (await must(asUser.from("masjids").select("id"))).length === 0);
  const page = await phone(cookies); page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url + path); await page.waitForLoadState("networkidle");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/register-in.png` });
  check("opening the link changes nothing by itself", (await must(db.from("speakers").select("email").eq("id", samir.id).single())).email === null);
  await page.getByRole("button", { name: `I’m Samir ${run}, use this address` }).click();
  await page.waitForURL(url + "/me");
  const after = await must(db.from("speakers").select("email, user_id").eq("id", samir.id).single());
  check("one tap saves their address and signs them in as that speaker", after.email === speakerMail && after.user_id === user.id, after);
  check("their page opens", await seen(page.getByText(masjid.name)));
  const invited = await until(() => { const l = mails.filter((m) => m.to[0] === speakerMail && m.attachments); return l.length === 2 && l; });
  check("their talks are sent to their calendar", !!invited, mails.filter((m) => m.to[0] === speakerMail).map((m) => m.subject));

  // What the link can't do.
  await out.goto(url + path);
  check("the link is spent", await seen(out.getByText("This link no longer works")));
  const other = (await db.auth.admin.createUser({ email: otherMail, email_confirm: true })).data.user; users.push(other.id);
  const otherJar = await jarFor(otherMail);
  const asOther = createServerClient(sb, anonKey, { db: { schema: "masjid_calendar" }, cookies: { getAll: () => otherJar, setAll: () => {} } });
  check("nobody can take the profile with it afterwards", (await must(asOther.rpc("register_speaker", { p_token: token }))) === "bad_link");
  const umarToken = (await must(db.from("speaker_links").select("token").eq("speaker_id", umar.id).single())).token;
  check("a speaker can't take a second profile", (await must(asUser.rpc("register_speaker", { p_token: umarToken }))) === "has_profile");
  check("registering needs a sign-in", !!(await anon.rpc("register_speaker", { p_token: umarToken })).error);
  await must(db.from("speakers").update({ active: false }).eq("id", umar.id));
  check("an inactive speaker's link is off", (await must(anon.rpc("register_page", { p_token: umarToken }))) === null);
  for (const [who, c] of [["signed out", anon], ["a speaker", asUser]]) { const r = await c.from("speaker_links").select("*"); check(`${who}: no speaker_links`, !!r.error || r.data.length === 0); }
  check("the job needs the secret", !!(await anon.rpc("queue_missing_emails", { p_secret: "wrong" })).error);
  const spoof = await fetch(`${url}/register/short`, { redirect: "manual" });
  check("only a full link skips sign-in", spoof.status === 307, spoof.status);
  const before = toAdmin().length; await cron();
  check("no more mail once everyone has an email", !toAdmin().slice(before).some((m) => m.text.includes(run)));
  check("no page errors", errors.length === 0, errors);
} catch (e) {
  failed++; console.error("STOPPED:", e);
} finally {
  await browser?.close();
  try { process.kill(-app.pid); } catch {}
  mailServer.close(); mailServer.closeAllConnections();
  if (masjid) { await db.from("masjids").delete().eq("id", masjid.id); await db.from("outbox").delete().eq("masjid_id", masjid.id); await db.from("invites").delete().eq("masjid_id", masjid.id); }
  if (speakers.length) await db.from("speakers").delete().in("id", speakers.map((s) => s.id));
  await db.from("outbox").delete().eq("kind", "missing_email");
  // The seed's own speakers may have been listed too.
  await db.from("speaker_links").delete().not("speaker_id", "is", null);
  for (const id of users) await db.auth.admin.deleteUser(id);
  await db.from("settings").update(oldSettings).eq("id", true);
  if (oldConfig) await db.from("notify_config").upsert(oldConfig); else await db.from("notify_config").delete().eq("id", true);
  console.log(`${n - failed}/${n} passed`);
  process.exit(failed ? 1 : 0);
}
