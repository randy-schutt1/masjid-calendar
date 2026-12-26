// Proof that anyone who signs in is let in as a speaker, and that organizers
// see who's new, match them to a profile that was here already, change roles and
// remove people. Builds nothing: run `npm run build` first. Serves on 4991 with a
// stand-in for the email service on 4992, against the *local* Supabase from
// .env.local, and removes what it made. Run: npm run test:join
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createClient } from "@supabase/supabase-js";
import { chromium, devices } from "playwright";
import { signedInCookies } from "./sign-in.mjs";

const PORT = 4991, url = `http://localhost:${PORT}`, SECRET = "e2e-secret-" + randomUUID(), run = randomUUID().slice(0, 6);
const mail = (who) => `${who}-${run}@masjid.test`, admin = mail("admin");
const adminCookies = await signedInCookies(url, "organizer", admin); // loads .env.local and refuses a non-local database
const { NEXT_PUBLIC_SUPABASE_URL: sb, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: service } = process.env;
const opts = { db: { schema: "masjid_calendar" }, auth: { persistSession: false } };
const db = createClient(sb, service, opts), anon = createClient(sb, anonKey, opts);
const must = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };

let failed = 0, n = 0;
const check = (name, ok, detail = "") => { n++; if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : ` ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); };
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 100)); } };
const seen = (l) => l.first().waitFor({ timeout: 8000 }).then(() => true, () => false);

const mails = [];
const mailServer = createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)).on("end", () => { mails.push(JSON.parse(b)); res.end("{}"); }); }).listen(4992);
const [oldConfig, oldSettings] = await Promise.all([must(db.from("notify_config").select("*").maybeSingle()), must(db.from("settings").select("*").single())]);
await must(db.from("notify_config").upsert({ id: true, secret_sha256: createHash("sha256").update(SECRET).digest("hex") }));
await must(db.from("settings").update({ open_sign_in: true, tell_speakers: false }).eq("id", true));
await must(db.from("organizers").update({ role: "admin" }).eq("email", admin));
const app = spawn("npx", ["next", "start", "-p", String(PORT)], {
  env: { ...process.env, PORT: String(PORT), RESEND_API_URL: "http://localhost:4992", RESEND_API_KEY: "x", EMAIL_FROM: "Cal <c@cal.test>", CRON_SECRET: SECRET }, stdio: ["ignore", "ignore", "inherit"], detached: true,
});
let masjid, browser;
const oldName = `Samir Test${run}`;
try {
  if (!(await until(() => fetch(url + "/version.json").then((r) => r.ok, () => false), 20000))) throw new Error("the app did not start");
  masjid = await must(db.from("masjids").insert({ name: `Masjid Join ${run}` }).select().single());
  const old = await must(db.from("speakers").insert({ full_name: oldName }).select().single()); // no email, like most of ours
  const start = new Date(Date.now() + 5 * 864e5), end = new Date(+start + 36e5);
  const talk = await must(db.from("events").insert({ masjid_id: masjid.id, speaker_id: old.id, title: `Old talk ${run}`, kind: "lecture", status: "confirmed", starts_at: start, ends_at: end }).select().single());

  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const errors = [];
  const open = async (cookies, options = {}) => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
    await c.addCookies(cookies);
    await c.addInitScript(() => { for (const r of ["organizer", "speaker"]) for (const v of ["v1", "v2", "v3"]) localStorage.setItem(`masjid-calendar:tour:${r}:${v}`, "done"); });
    const p = await c.newPage(); p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept());
    return p;
  };
  const phone = { ...devices["iPhone 15"], defaultBrowserType: undefined };
  const shot = (p, name) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
  const as = async (email) => {
    await db.auth.admin.createUser({ email, email_confirm: true });
    const c = createClient(sb, anonKey, opts), link = await db.auth.admin.generateLink({ type: "magiclink", email });
    const { error } = await c.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "magiclink" });
    if (error) throw error;
    return c;
  };
  const profile = (email) => must(db.from("speakers").select("*").eq("email", email));

  // Before giving a name, a sign-in alone still reads nothing.
  const strangerDb = await as(mail("stranger"));
  for (const t of ["events", "speakers", "speakers_public", "speeches"]) { const r = await strangerDb.from(t).select("*"); check(`before joining: no ${t}`, !!r.error || r.data.length === 0); }
  for (const [f, a] of [["my_join_state"], ["join_calendar", { p_name: "Nobody" }], ["join_profiles", { p_from: old.id, p_into: old.id }]]) check(`signed out: ${f} is refused`, !!(await anon.rpc(f, a)).error);
  check("a name with a link in it is refused", (await must(strangerDb.rpc("join_calendar", { p_name: "Win now www.example.test" }))) === "bad_name" && (await must(strangerDb.rpc("join_calendar", { p_name: "https://x.test" }))) === "bad_name" && !(await profile(mail("stranger"))).length);

  // Someone signs in on a phone.
  const P = await open(await signedInCookies(url, "newcomer", mail("samir")), phone);
  await P.goto(url + "/"); await P.waitForLoadState("networkidle");
  check("someone new is welcomed, not stopped", await seen(P.getByRole("heading", { name: "Welcome" })) && !(await P.getByText("This calendar is private").count()));
  await shot(P, "welcome");
  await P.getByLabel("Your name").fill("x@y"); await P.getByRole("button", { name: "Open the calendar" }).click();
  check("a wrong name says so and stays typed", await seen(P.getByText("Enter your name, 2 to 100 letters.")) && (await P.getByLabel("Your name").inputValue()) === "x@y");
  await P.getByLabel("Your name").fill(`Samir  Test${run}`); await P.getByRole("button", { name: "Open the calendar" }).click();
  await P.waitForURL("**/me"); await P.waitForLoadState("networkidle");
  const [mine] = await profile(mail("samir"));
  check("their name opens their own page at once", !!mine?.active && !!mine.user_id && !!mine.joined_at && mine.full_name === oldName, mine);
  check("they are not given the profile with the same name", mine?.id !== old.id && (await must(db.from("speakers").select("user_id, email").eq("id", old.id).single())).user_id === null);
  check("a speaker's button says My account", await seen(P.getByRole("link", { name: "My account" })) && !(await P.getByRole("link", { name: "Admin view" }).count()));
  const told = await until(() => mails.find((m) => m.to[0] === admin && m.subject.startsWith("New on the calendar")));
  check("organizers are emailed who it is, with a link to People", !!told && told.text.includes(mail("samir")) && told.text.includes("/admin/people"), told);
  check("the newcomer isn't emailed about themselves", !mails.some((m) => m.to[0] === mail("samir")), mails.map((m) => m.subject));

  // What a newcomer can't do.
  const samirDb = await as(mail("samir"));
  check("joining twice makes no second profile", (await must(samirDb.rpc("join_calendar", { p_name: "Again" }))) === "ok" && (await profile(mail("samir"))).length === 1);
  check("they read talks but no private contact details", (await must(samirDb.from("events").select("id").eq("id", talk.id))).length === 1 && !(await samirDb.from("speakers").select("id").neq("id", mine.id)).data?.length);
  check("they can't join profiles", !!(await samirDb.rpc("join_profiles", { p_from: mine.id, p_into: old.id })).error);
  await samirDb.from("speakers").update({ joined_at: null }).eq("id", mine.id);
  check("they can't mark themselves as looked at", !!(await profile(mail("samir")))[0].joined_at);
  await samirDb.from("settings").update({ open_sign_in: false }).eq("id", true);
  check("they can't change who gets in", (await must(db.from("settings").select("open_sign_in").single())).open_sign_in);

  // The organizer sees who's new, on the first screen.
  const O = await open(adminCookies);
  await O.goto(url + "/"); await O.waitForLoadState("networkidle");
  check("an organizer's button says Admin view", (await O.getByRole("link", { name: "Admin view" }).getAttribute("href")) === "/admin" && !(await O.getByText("My account").count()));
  await O.getByRole("link", { name: "Admin view" }).click(); await O.waitForURL("**/admin");
  const notice = O.getByRole("link", { name: /signed in for the first time/ });
  check("the schedule says someone new signed in", await seen(notice));
  await shot(O, "schedule");
  await notice.click(); await O.waitForURL("**/admin/people"); await O.waitForLoadState("networkidle");
  const card = O.locator(`[data-newcomer="${mail("samir")}"]`);
  check("the profile with that name is suggested", (await card.locator("select").inputValue()) === old.id);
  await shot(O, "people-new");
  const before = mails.length;
  await card.getByRole("button", { name: `Yes, this is ${oldName}` }).click();
  check("the two are joined", await seen(O.getByText(`now has ${oldName}’s talks.`)) && await card.waitFor({ state: "detached" }).then(() => true, () => false));
  const [joined, ...rest] = await profile(mail("samir"));
  check("the old profile stays, with the sign-in and its talk", joined?.id === old.id && joined.user_id === mine.user_id && !rest.length && (await must(db.from("events").select("speaker_id, status").eq("id", talk.id).single())).speaker_id === old.id, joined);
  await new Promise((r) => setTimeout(r, 1500));
  check("joining them sends nobody a wrong email", !mails.slice(before).some((m) => /can’t|cancel|new speaker|instead/i.test(m.subject)), mails.slice(before).map((m) => `${m.to}: ${m.subject}`));
  await P.goto(url + "/me"); await P.waitForLoadState("networkidle");
  check("they see the talk they already had", await seen(P.getByText(`Old talk ${run}`)));

  // Changing what someone does, from their row.
  const row = O.locator(`[data-person="${mail("samir")}"]`);
  const role = row.getByLabel(`Role of ${oldName}`);
  await role.selectOption("organizer");
  check("a speaker can be made an admin from the list", await seen(O.getByText(`${oldName} is now an admin.`)) && (await must(db.from("organizers").select("role").eq("email", mail("samir")))).length === 1);
  await role.selectOption("speaker");
  check("and a speaker again", await seen(O.getByText(`${oldName} is now a speaker.`)) && !(await must(db.from("organizers").select("role").eq("email", mail("samir")))).length && (await profile(mail("samir")))[0].active);
  await row.locator("summary").click();
  const part = row.getByLabel(masjid.name);
  await part.selectOption("confirms");
  check("and can confirm for a masjid", await seen(O.getByText(`${oldName} can confirm for ${masjid.name}.`)) && (await must(db.from("masjid_people").select("confirms").eq("email", mail("samir")).single())).confirms);
  await part.selectOption("news");
  check("or only get its news", await seen(O.getByText(`${oldName} gets the news of ${masjid.name}.`)) && !(await must(db.from("masjid_people").select("confirms").eq("email", mail("samir")).single())).confirms);
  await shot(O, "people");
  const Op = await open(adminCookies, phone);
  await Op.goto(url + "/admin/people"); await Op.waitForLoadState("networkidle"); await shot(Op, "people-phone");
  check("People fits a phone", await Op.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await Op.goto(url + "/admin"); await Op.waitForLoadState("networkidle"); await shot(Op, "schedule-phone");
  const tab = await Op.getByRole("navigation", { name: "Organizer" }).getByRole("link", { name: "Settings" }).boundingBox();
  check("all five tabs are on the phone's screen", !!tab && tab.x >= 0 && tab.x + tab.width <= 393, tab);

  // Removing someone, and giving access back.
  await row.getByRole("button", { name: `Remove ${oldName}` }).click();
  check("removing someone moves them to No access", await seen(O.locator(`[data-paused="${mail("samir")}"]`)) && !(await must(db.from("masjid_people").select("id").eq("email", mail("samir")))).length);
  await P.goto(url + "/me");
  check("they are stopped at once, with the reason", await seen(P.getByText("the admins have turned off access for this address")));
  await shot(P, "removed");
  check("and can't let themselves back in", (await must(samirDb.rpc("join_calendar", { p_name: "Samir" }))) === "paused" && !(await must(samirDb.from("events").select("id"))).length);
  await O.locator(`[data-paused="${mail("samir")}"]`).getByRole("button", { name: "Give access back" }).click();
  check("access can be given back", await seen(O.getByText("can sign in again.")) && (await must(samirDb.from("events").select("id").eq("id", talk.id))).length === 1);
  // Someone who was only a masjid's leader must not come back as a speaker.
  await must(db.from("masjid_people").insert({ masjid_id: masjid.id, name: "Lead", email: mail("lead"), confirms: true }));
  await O.reload(); await O.waitForLoadState("networkidle");
  await O.locator(`[data-person="${mail("lead")}"]`).getByRole("button", { name: "Remove Lead" }).click();
  await seen(O.locator(`[data-paused="${mail("lead")}"]`));
  check("a removed leader can't join as a speaker", (await must((await as(mail("lead"))).rpc("join_calendar", { p_name: "Lead" }))) === "paused");

  // Keeping someone who really is new, and closing the door.
  check("a second person joins", (await must(strangerDb.rpc("join_calendar", { p_name: `Brand New ${run}` }))) === "ok");
  await O.reload(); await O.waitForLoadState("networkidle");
  const fresh = O.locator(`[data-newcomer="${mail("stranger")}"]`);
  check("nobody is suggested for an unknown name", (await fresh.locator("select").inputValue()) === "");
  await fresh.getByRole("button", { name: "OK, keep them" }).click();
  check("keeping them clears the notice", await seen(O.getByText("is on the calendar.")) && !(await profile(mail("stranger")))[0].joined_at);
  await O.getByLabel("Let anyone who signs in use the calendar").click();
  await seen(O.getByText("Only people you add can get in."));
  const L = await open(await signedInCookies(url, "newcomer", mail("late")), phone);
  await L.goto(url + "/");
  check("with it off, someone new is told to ask", await seen(L.getByText("this address hasn’t been added by the admins")) && (await must((await as(mail("late"))).rpc("join_calendar", { p_name: "Late" }))) === "closed");
  check("and people already in stay in", (await must(strangerDb.from("events").select("id").eq("id", talk.id))).length === 1);
  check("no page errors", errors.length === 0, errors);
} catch (e) {
  failed++; console.error("STOPPED:", e);
} finally {
  await browser?.close();
  try { process.kill(-app.pid); } catch {}
  mailServer.close(); mailServer.closeAllConnections();
  if (masjid) { await db.from("masjids").delete().eq("id", masjid.id); await db.from("outbox").delete().eq("masjid_id", masjid.id); await db.from("invites").delete().eq("masjid_id", masjid.id); }
  await db.from("speakers").delete().like("email", `%-${run}@masjid.test`);
  await db.from("speakers").delete().eq("full_name", oldName);
  await db.from("organizers").delete().like("email", `%-${run}@masjid.test`);
  await db.from("organizer_invites").delete().like("email", `%-${run}@masjid.test`);
  for (const u of (await db.auth.admin.listUsers({ perPage: 1000 })).data.users) if (u.email?.endsWith(`-${run}@masjid.test`)) await db.auth.admin.deleteUser(u.id);
  await db.from("outbox").delete().like("to_email", `%-${run}@masjid.test`);
  await db.from("outbox").delete().like("payload->>by", `%-${run}@masjid.test`);
  await db.from("settings").update({ open_sign_in: oldSettings.open_sign_in, tell_speakers: oldSettings.tell_speakers }).eq("id", true);
  if (oldConfig) await db.from("notify_config").upsert(oldConfig); else await db.from("notify_config").delete().eq("id", true);
  console.log(`${n - failed}/${n} passed`);
  process.exit(failed ? 1 : 0);
}
