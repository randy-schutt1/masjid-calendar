// Proof that a booking waits for the masjid's yes. Builds nothing: run
// `npm run build` first. Serves the build on 4951 with a stand-in for the email
// service on 4952, against the *local* Supabase from .env.local, and removes
// what it made. Run: npm run test:confirm
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createClient } from "@supabase/supabase-js";
import { chromium, devices } from "playwright";
import { signedInCookies } from "./sign-in.mjs";

const PORT = 4951, url = `http://localhost:${PORT}`, SECRET = "e2e-secret-" + randomUUID();
const cookies = await signedInCookies(url); // also loads .env.local and refuses a non-local database
const { NEXT_PUBLIC_SUPABASE_URL: sb, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: service } = process.env;
const opts = { db: { schema: "masjid_calendar" }, auth: { persistSession: false } };
const db = createClient(sb, service, opts), anon = createClient(sb, anonKey, opts);
const must = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };

let failed = 0, n = 0;
const check = (name, ok, detail = "") => { n++; if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : ` ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); };
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 100)); } };

const mails = [];
const mailServer = createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)).on("end", () => { mails.push(JSON.parse(body)); res.end("{}"); });
}).listen(4952);
const mailTo = (to, subject) => until(() => mails.find((m) => m.to[0] === to && m.subject.startsWith(subject)));

// The invitation a mail carries, unfolded. Null when it has none.
const invite = (m) => m?.attachments ? Buffer.from(m.attachments[0].content, "base64").toString().replace(/\r\n /g, "") : null;
const isInvite = (m, method, sequence) => !!m?.attachments?.[0].content_type.includes(`method=${method}`) && [`METHOD:${method}`, `SEQUENCE:${sequence}`, `mailto:${m.to[0]}`].every((l) => invite(m).includes(l));
const stamp = (iso) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, "");

const oldConfig = await must(db.from("notify_config").select("*").maybeSingle());
await must(db.from("notify_config").upsert({ id: true, secret_sha256: createHash("sha256").update(SECRET).digest("hex") }));
const app = spawn("npx", ["next", "start", "-p", String(PORT)], {
  env: { ...process.env, PORT: String(PORT), RESEND_API_URL: "http://localhost:4952", RESEND_API_KEY: "x", EMAIL_FROM: "Cal <c@cal.test>", CRON_SECRET: SECRET }, stdio: ["ignore", "ignore", "inherit"], detached: true,
});
const run = randomUUID().slice(0, 6), contact = `contact-${run}@masjid.test`, speakerMail = `speaker-${run}@masjid.test`, stranger = `stranger-${run}@masjid.test`;
let masjid, other, speaker, browser, strangerId, adminId;
const userIds = [];
try {
  if (!(await until(() => fetch(url + "/version.json").then((r) => r.ok, () => false), 20000))) throw new Error("the app did not start");
  [masjid, other] = await must(db.from("masjids").insert([{ name: `Masjid E2E ${run}`, contact_name: "Br. Test", contact_phone: "555-0100" }, { name: `Other E2E ${run}` }]).select());
  speaker = await must(db.from("speakers").insert({ full_name: `Speaker ${run}`, email: speakerMail }).select().single());
  await must(db.from("recurring_slots").insert({ masjid_id: masjid.id, label: `Jumuah ${run}`, weekday: 5, start_time: "13:15", duration_min: 45, starts_on: "2026-01-01" }).select().single());
  const event = (id) => must(db.from("events").select("*").eq("id", id).single());

  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await desk.addCookies(cookies);
  await desk.addInitScript(() => localStorage.setItem("masjid-calendar:tour:organizer:v2", "done"));
  const page = await desk.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const phone = await browser.newContext({ ...devices["iPhone 15"], defaultBrowserType: undefined });
  // The contact signs in with the address on the masjid's list; so does the watcher.
  await phone.addCookies(await signedInCookies(url, "leader", contact));
  const signedInAs = async (email) => {
    await db.auth.admin.createUser({ email, email_confirm: true }); // no harm when it exists
    const c = createClient(sb, anonKey, opts), link = await db.auth.admin.generateLink({ type: "magiclink", email });
    userIds.push(link.data.user.id);
    const { error } = await c.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "magiclink" });
    if (error) throw error;
    return c;
  };
  const contactDb = await signedInAs(contact);
  const mob = await phone.newPage(); mob.on("pageerror", (e) => errors.push(e.message));
  const shot = (p, name) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });

  // An organizer lists the masjid's people.
  const watcher = `watcher-${run}@masjid.test`, elsewhere = `elsewhere-${run}@masjid.test`, admin = `admin-${run}@masjid.test`;
  await must(db.from("masjid_people").insert({ masjid_id: other.id, name: "Elsewhere", email: elsewhere }));
  adminId = (await db.auth.admin.createUser({ email: admin, email_confirm: true })).data.user.id;
  await must(db.from("organizers").insert({ user_id: adminId, email: admin, role: "admin" }));
  await page.goto(`${url}/admin/masjids/${masjid.id}`); await page.waitForLoadState("networkidle");
  const row = page.locator(`[data-masjid="${masjid.id}"]`);
  for (const [name, email, confirms] of [["Br. Contact", contact.toUpperCase(), true], ["Br. Watcher", watcher, false]]) {
    await row.getByLabel("Name").fill(name);
    await row.getByLabel("Email").fill(email);
    await row.getByLabel("Can confirm bookings").last().setChecked(confirms);
    await row.getByRole("button", { name: "Add and send the app link" }).click();
    await row.getByText(`${name} added.`).waitFor();
  }
  const people = await must(db.from("masjid_people").select("email, confirms").eq("masjid_id", masjid.id).order("confirms"));
  check("people are saved with who can confirm", people.length === 2 && people[0].email === watcher && people[1].email === contact && people[1].confirms && !people[0].confirms, people);
  const welcome = await mailTo(watcher, "Your link to");
  check("someone added is sent the app link, for their masjid", !!welcome && welcome.text.includes(masjid.name) && /Open the calendar: http\S+/.test(welcome.text), welcome);
  await shot(page, "confirmations");

  // Booking an open slot holds it and asks.
  const month = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 7);
  await page.goto(`${url}/admin/talks?month=${month}&masjid=${masjid.id}`); // the old address
  await page.locator("li[data-slot]").first().getByRole("link").click();
  await page.getByRole("button", { name: `Book Speaker ${run}` }).click();
  let held = await until(async () => (await must(db.from("events").select("*").eq("masjid_id", masjid.id)))[0]);
  check("a filled slot is on hold, not confirmed", held?.status === "held", held);
  await page.getByText("is on hold for").first().waitFor();
  const ask = await mailTo(contact, "Is ");
  check("the contact is asked by email", !!ask);
  check("admins are told", !!(await mailTo(admin, `On hold: Speaker ${run}`)));
  const news = await mailTo(watcher, `On hold: Speaker ${run}`);
  check("the masjid's other people get the news, with their own page", !!news && news.text.includes("/my-masjid") && !news.text.includes("/talks/"), news);
  check("other masjids' people and other organizers don't", !mails.some((m) => [elsewhere, "e2e-organizer@masjid.test"].includes(m.to[0])));
  check("whoever confirms is asked once, not also told", mails.filter((m) => m.to[0] === contact && !m.subject.startsWith("Your link")).length === 1);
  check("the speaker is told", !!(await mailTo(speakerMail, "On hold")));
  check("no email carries a private link", mails.every((m) => !JSON.stringify(m).includes("/reply/")));
  await page.goto(`${url}/admin?show=waiting&month=${month}`);
  check("the schedule lists it as waiting", await page.locator(`[data-event="${held.id}"]`).waitFor().then(() => true, () => false));
  await shot(page, "dashboard");

  // The contact answers from a phone. The email's link asks for a sign-in first.
  const path = new URL(ask.text.match(/https?:\S+\/my-masjid/)[0]).pathname;
  const out = await fetch(url + path, { redirect: "manual" });
  check("the email's link asks a stranger to sign in, then comes back", out.status === 307 && out.headers.get("location").endsWith("/login?next=%2Fmy-masjid"), out.headers.get("location"));
  await mob.goto(url + path); await mob.waitForLoadState("networkidle");
  await shot(mob, "reply");
  await mob.locator(`[data-booking="${held.id}"]`).getByRole("button", { name: "Confirm" }).click();
  check("Confirm settles it", !!(await until(async () => (await event(held.id)).status === "confirmed")));
  check("the speaker hears it is confirmed", !!(await mailTo(speakerMail, "Confirmed")));
  check("nobody is invited while a talk is on hold", mails.filter((m) => m.attachments).every((m) => m.subject.startsWith("Confirmed")));
  for (const [who, to] of [["the speaker", speakerMail], ["the contact", contact], ["the watcher", watcher]]) {
    const m = await mailTo(to, "Confirmed");
    check(`${who} gets a calendar invitation with that news`, isInvite(m, "REQUEST", 0) && invite(m).includes(`DTSTART:${stamp(held.starts_at)}`), invite(m));
  }
  check("an admin who isn't on the masjid's list gets the news only", !(await mailTo(admin, "Confirmed")).attachments);

  // Moving a confirmed talk asks again; the old page's answer does not count.
  await page.goto(`${url}/admin/talks/${held.id}`);
  await page.waitForLoadState("networkidle");
  const newDate = new Date(Date.parse(held.slot_date) + 864e5).toISOString().slice(0, 10);
  await page.locator("#t-date").fill(newDate);
  check("a new date switches the form to Ask the masjid", await page.locator('input[name="status"][value="held"]').isChecked());
  await page.getByRole("button", { name: "Save changes" }).click();
  await until(async () => (await event(held.id)).status === "held");
  check("a late answer about the old date is refused", (await must(contactDb.rpc("masjid_answer", { p_masjid: masjid.id, p_event: held.id, p_starts_at: held.starts_at }))) === "changed");
  for (const to of [speakerMail, watcher]) {
    const m = await mailTo(to, "Off your calendar");
    check("a moved talk comes off calendars until confirmed again", isInvite(m, "CANCEL", 1) && invite(m).includes(`DTSTART:${stamp(held.starts_at)}`), m);
  }
  held = await event(held.id);

  // Already have someone.
  await mob.reload(); await mob.waitForLoadState("networkidle");
  const card = mob.locator(`[data-booking="${held.id}"]`);
  await card.getByRole("button", { name: "We already have someone" }).click();
  await mob.getByLabel("Who is speaking that day?").fill("Br. Outside");
  await shot(mob, "taken");
  await card.getByRole("button", { name: "Save" }).click();
  await until(async () => (await event(held.id)).outside_speaker);
  const taken = await event(held.id);
  check("the masjid's own speaker takes the date", taken.outside_speaker === "Br. Outside" && taken.speaker_id === null && taken.status === "confirmed", taken);
  check("the masjid's people and admins are told who has it", !!(await mailTo(admin, "Not available")) && !!(await mailTo(watcher, "Not available")));
  check("our speaker is told too", !!(await mailTo(speakerMail, "Not available")));

  // The masjid fills a date first.
  await mob.reload(); await mob.waitForLoadState("networkidle");
  const firstOpen = await mob.locator("#own-slot option").nth(1).getAttribute("value");
  await mob.locator("#own-slot").selectOption(firstOpen);
  await mob.locator("#own-name").fill("Shaykh Visitor");
  await mob.getByRole("button", { name: "Add booking" }).click();
  await mob.getByText("That date is now closed").waitFor();
  check("a filled date leaves the open list", (await mob.locator(`#own-slot option[value="${firstOpen}"]`).count()) === 0);
  const day = firstOpen.split("|")[1];
  await mob.locator("#own-slot").selectOption("other");
  await mob.locator("#own-date").fill(day); await mob.locator("#own-start").fill("13:30"); await mob.locator("#own-end").fill("14:00");
  await mob.locator("#own-name").fill("Clash");
  await mob.getByRole("button", { name: "Add booking" }).click();
  check("an overlapping date is refused", await mob.getByText("already a booking at that time").waitFor().then(() => true, () => false));
  await page.goto(`${url}/calendar?month=${day.slice(0, 7)}&masjid=${masjid.id}`);
  check("the calendar shows the masjid's own speaker", await page.getByText("Shaykh Visitor").first().waitFor({ state: "attached" }).then(() => true, () => false));

  // Filling a slot where the masjid already has a talk now warns.
  const slotDate = (await page.goto(`${url}/admin?month=${month}&masjid=${masjid.id}`), await page.waitForLoadState("networkidle"), await page.locator("li[data-slot]").last().getAttribute("data-slot")).slice(36);
  await must(db.from("events").insert({ masjid_id: masjid.id, title: "Funeral", starts_at: `${slotDate}T17:00:00Z`, ends_at: `${slotDate}T20:00:00Z`, status: "confirmed" }));
  await page.locator("li[data-slot]").last().getByRole("link").click();
  await page.getByRole("button", { name: `Book Speaker ${run}` }).click();
  check("filling a slot warns about another talk there", await page.getByText("already has “Funeral” then").waitFor().then(() => true, () => false));

  // Reminders.
  const open = await until(async () => (await must(db.from("events").select("id").eq("masjid_id", masjid.id).eq("status", "held")))[0]);
  const cron = (h) => fetch(url + "/api/cron/reminders", { headers: h, redirect: "manual" });
  check("the daily job refuses strangers", (await cron({})).status === 401);
  const ago = (h) => new Date(Date.now() - h * 36e5).toISOString();
  const age = (v) => must(db.from("booking_requests").update(v).eq("event_id", open.id).is("answer", null).select());
  const count = (s) => mails.filter((m) => m.subject.startsWith(s) && m.subject.includes(masjid.name)).length;
  await cron({ authorization: `Bearer ${SECRET}` });
  check("nothing is sent on the first day", count("Reminder") === 0 && count("Please call") === 0);
  for (const expected of [1, 2]) { await age({ last_asked_at: ago(49) }); await cron({ authorization: `Bearer ${SECRET}` }); check(`reminder ${expected}`, count("Reminder") === expected, count("Reminder")); }
  await age({ last_asked_at: ago(49) });
  await cron({ authorization: `Bearer ${SECRET}` }); await cron({ authorization: `Bearer ${SECRET}` });
  const callers = (await must(db.from("organizers").select("user_id").eq("role", "admin"))).length + 1; // and the watcher
  check("then admins and the watcher are told to call, once", count("Reminder") === 2 && count("Please call") === callers, [count("Reminder"), count("Please call")]);

  // The day before and an hour before.
  const upcoming = (h) => fetch(url + "/api/cron/upcoming", { headers: h, redirect: "manual" });
  check("the reminder job refuses strangers", (await upcoming({})).status === 401);
  const inHours = (h) => new Date(Date.now() + h * 36e5).toISOString();
  const [nextDay, soon] = await must(db.from("events").insert([[23.5, "confirmed"], [0.9, "confirmed"], [23.6, "held"], [30, "confirmed"]].map(([h, status], i) => (
    { masjid_id: masjid.id, speaker_id: speaker.id, title: `Due ${i}`, starts_at: inHours(h), ends_at: inHours(h + 0.05), status }))).select());
  for (let i = 0; i < 2; i++) await upcoming({ authorization: `Bearer ${SECRET}` });
  const got = (s, to) => mails.filter((m) => m.subject.startsWith(s) && m.to[0] === to).map((m) => m.text);
  for (const [s, title] of [["Tomorrow", "Due 0"], ["In an hour", "Due 1"]]) for (const to of [speakerMail, contact, watcher]) {
    const t = got(s, to); check(`"${s}" reaches each person once`, t.length === 1 && t[0].includes(title), t);
  }

  // Calendars follow later changes.
  const send = () => upcoming({ authorization: `Bearer ${SECRET}` });
  const about = (to, id) => mails.filter((m) => m.to[0] === to && invite(m)?.includes(`UID:${id}@`));
  await must(db.from("events").update({ title: "Due renamed" }).eq("id", nextDay.id)); await send();
  check("a correction updates the same calendar entry", isInvite(about(speakerMail, nextDay.id).at(-1), "REQUEST", 1) && about(speakerMail, nextDay.id).length === 2);
  await must(db.from("events").update({ notes: "private note" }).eq("id", nextDay.id)); await send();
  check("a change nobody sees sends nothing", about(speakerMail, nextDay.id).length === 2);
  const newcomer = `newcomer-${run}@masjid.test`;
  await must(db.from("masjid_people").insert({ masjid_id: masjid.id, name: "New", email: newcomer })); await send();
  check("someone new gets the talks already confirmed", isInvite(about(newcomer, nextDay.id)[0], "REQUEST", 0) && about(speakerMail, nextDay.id).length === 2);
  await must(db.from("masjid_people").delete().eq("email", newcomer)); await send();
  check("someone removed loses them", isInvite(about(newcomer, nextDay.id)[1], "CANCEL", 1));
  await must(db.from("events").update({ status: "cancelled" }).eq("id", nextDay.id)); await send();
  check("a cancelled talk comes off, for the speaker too", isInvite(about(speakerMail, nextDay.id).at(-1), "CANCEL", 2) && isInvite(about(watcher, nextDay.id).at(-1), "CANCEL", 2));
  check("with one email, not two", mails.filter((m) => m.to[0] === watcher && m.text.includes("Due renamed") && /^(No longer|Off your)/.test(m.subject)).length === 1);
  await must(db.from("events").delete().eq("id", soon.id)); await send();
  check("a deleted talk comes off", isInvite(about(speakerMail, soon.id).at(-1), "CANCEL", 1));

  // An organizer can take the yes by phone.
  await page.goto(`${url}/admin?talk=${open.id}`);
  await page.locator("[data-panel]").getByRole("button", { name: "They said yes" }).click();
  check("They said yes confirms it", !!(await until(async () => (await event(open.id)).status === "confirmed")));

  // Who may do what.
  const x = await must(db.from("events").insert({ masjid_id: masjid.id, speaker_id: speaker.id, title: "Guarded", starts_at: `${slotDate}T23:00:00Z`, ends_at: `${slotDate}T23:30:00Z`, status: "held" }).select().single());
  const answer = { p_masjid: masjid.id, p_event: x.id, p_starts_at: x.starts_at };
  const watcherDb = await signedInAs(watcher), elsewhereDb = await signedInAs(elsewhere);
  await must(db.from("masjid_people").update({ confirms: true }).eq("email", elsewhere));
  check("someone who only gets the news can look but not answer", (await must(watcherDb.rpc("masjid_page", { p_masjid: masjid.id })))?.masjid === masjid.name && (await must(watcherDb.rpc("masjid_answer", answer))) === "not_yours");
  check("nor fill a date or invite", (await must(watcherDb.rpc("masjid_add_booking", { p_masjid: masjid.id, p_name: "X", p_starts_at: x.starts_at, p_ends_at: x.ends_at }))) === "not_yours" && (await must(watcherDb.rpc("masjid_invite_speaker", { p_masjid: masjid.id, p_name: "X", p_email: `x-${run}@masjid.test` }))) === "not_yours");
  check("another masjid's leader sees nothing of this one and cannot answer", (await must(elsewhereDb.rpc("masjid_page", { p_masjid: masjid.id }))) === null && (await must(elsewhereDb.rpc("masjid_answer", answer))) === "not_yours");
  check("nor through their own masjid", (await must(elsewhereDb.rpc("masjid_answer", { ...answer, p_masjid: other.id }))) === "changed" && (await event(x.id)).status === "held");
  for (const [f, args] of [["my_masjids", {}], ["masjid_page", { p_masjid: masjid.id }], ["masjid_answer", answer], ["claim_masjids", {}], ["send_app_link", { p_email: contact }]]) check(`signed out: no ${f}`, !!(await anon.rpc(f, args)).error);
  for (const [f, args] of [["masjid_dates", { v: masjid.id }], ["answer_for_masjid", { v_masjid: masjid.id, p_event: x.id, p_starts_at: x.starts_at, p_taken_by: null }], ["queue_app_link", { p_email: contact, p_by: null, p_every: "0" }], ["my_email", {}]]) check(`closed to everyone: ${f}`, !!(await contactDb.rpc(f, args)).error);
  for (const t of ["events", "masjids", "speakers", "speakers_public", "topics", "speeches", "masjid_people", "organizers", "outbox"]) { const r = await contactDb.from(t).select("*"); check(`a leader reads no ${t} directly`, !!r.error || r.data.length === 0); }
  check("a leader cannot send app links as an organizer", !!(await contactDb.rpc("send_app_link", { p_email: watcher })).error);
  for (const t of ["masjid_people", "booking_requests", "outbox", "invites", "talk_reminders", "notify_config"]) { const r = await anon.from(t).select("*"); check(`signed out: no ${t}`, !!r.error || r.data.length === 0); }
  check("the mail queue needs the secret", !!(await anon.rpc("claim_outbox", { p_secret: "wrong" })).error);
  check("internal functions are closed", !!(await anon.rpc("tell_contact", { p_kind: "ask", p_masjid: masjid.id, p_payload: {} })).error);
  const { data: su } = await db.auth.admin.createUser({ email: stranger, password: run + "Aa1!xyz", email_confirm: true }); strangerId = su.user.id;
  const signedIn = createClient(sb, anonKey, opts); await signedIn.auth.signInWithPassword({ email: stranger, password: run + "Aa1!xyz" });
  for (const t of ["masjid_people", "booking_requests", "outbox", "invites"]) { const r = await signedIn.from(t).select("*"); check(`uninvited account: no ${t}`, !!r.error || r.data.length === 0); }
  const spoof = await fetch(url + "/calendar", { headers: { "x-path": "/my-masjid", "x-reply-page": "1" }, redirect: "manual" });
  check("a faked header does not get past sign-in", spoof.status === 307, spoof.status);
  const old = await fetch(`${url}/reply/${"0".repeat(64)}`, { redirect: "manual" });
  check("an old private link leads to the app link", old.status === 307 && old.headers.get("location") === "/my-masjid", old.headers.get("location"));
  for (const p of ["/", "/calendar", "/speakers", "/admin", "/me", "/subscribe"]) { await mob.goto(url + p); check(`a leader opening ${p} lands on their masjid`, await mob.waitForURL("**/my-masjid", { timeout: 5000 }).then(() => true, () => false), mob.url()); }
  check("and has one place in the menu", (await mob.locator('[data-tour="main-nav"] a').allTextContents()).join() === "Your masjid");
  await mob.goto(`${url}/guide`);
  check("the guide explains their page only", await mob.getByText("For your masjid").waitFor().then(() => true, () => false) && !(await mob.getByText("For everyone").count()));
  await mob.goto(`${url}/my-masjid`); await mob.waitForLoadState("networkidle");
  await shot(mob, "my-masjid");

  // A leader invites a speaker.
  const invited = `invited-${run}@masjid.test`;
  const inviteForm = async (name, email) => { await mob.locator("#invite-name").fill(name); await mob.locator("#invite-email").fill(email); await mob.getByRole("button", { name: "Send the app link" }).click(); };
  await inviteForm(`Invited ${run}`, invited.toUpperCase());
  await mob.getByText(`Invited ${run} has been sent the app link.`).waitFor();
  const fresh = await must(db.from("speakers").select("id, full_name, chosen:speaker_masjids(masjid_id)").eq("email", invited).single());
  check("an invited speaker is added, with that masjid chosen", fresh.full_name === `Invited ${run}` && fresh.chosen.length === 1 && fresh.chosen[0].masjid_id === masjid.id, fresh);
  const sent = await mailTo(invited, "Your link to");
  check("they get the app link, and see who invited them", !!sent && sent.text.includes(contact) && sent.text.includes("take dates"), sent);
  check("admins hear about it", !!(await mailTo(admin, `${masjid.name} invited a speaker`)));
  check("a second invitation the same day sends nothing", (await must(contactDb.rpc("masjid_invite_speaker", { p_masjid: masjid.id, p_name: "Again", p_email: invited }))) === "recent" && (await must(db.from("speakers").select("id").eq("email", invited))).length === 1);
  await must(db.from("speakers").update({ active: false }).eq("id", fresh.id));
  check("a paused speaker stays paused", (await must(contactDb.rpc("masjid_invite_speaker", { p_masjid: masjid.id, p_name: "Again", p_email: invited }))) === "paused");

  // Organizers see who can sign in, and invite.
  await page.goto(`${url}/admin/organizers`); await page.waitForURL("**/admin/people"); await page.waitForLoadState("networkidle");
  check("People shows what each person is", (await page.locator(`[data-person="${contact}"]`).textContent()).includes(`Confirms for ${masjid.name}`) && (await page.locator(`[data-person="${watcher}"]`).textContent()).includes("Gets news of"));
  const lead = `lead-${run}@masjid.test`;
  await page.locator("#invite-name").fill("New Leader"); await page.locator("#invite-email").fill(lead);
  check("only admins can invite organizers", !(await page.locator("#invite-role option").allTextContents()).includes("Organizer"));
  await page.locator("#invite-role").selectOption("leader"); await page.locator("#invite-masjid").selectOption(other.id);
  await page.getByRole("button", { name: "Add and send the app link" }).click();
  await page.getByText("New Leader has been sent the app link.").waitFor();
  check("a new leader can confirm for that masjid", (await must(db.from("masjid_people").select("confirms").eq("email", lead).eq("masjid_id", other.id).single())).confirms && !!(await mailTo(lead, "Your link to")));
  check("the form starts over after it is sent", (await page.locator("#invite-role").inputValue()) === "speaker" && !(await page.locator("#invite-masjid").count()) && (await page.locator("#invite-name").inputValue()) === "");
  await page.locator("#invite-name").fill("Twice"); await page.locator("#invite-email").fill(speakerMail);
  await page.getByRole("button", { name: "Add and send the app link" }).click();
  await page.getByText("A speaker already has that address.").waitFor();
  check("a refused invitation keeps what was typed", (await page.locator("#invite-email").inputValue()) === speakerMail);
  const newRow = page.locator(`[data-person="${lead}"]`);
  check("and shows as not signed in yet", (await newRow.textContent()).includes("Hasn’t signed in yet"));
  await newRow.getByRole("button", { name: "Send New Leader the app link" }).click();
  check("sending again right away is refused", await page.getByText("They were sent it a few minutes ago.").waitFor().then(() => true, () => false));
  await shot(page, "people");

  // Taking someone off the list ends their access at once.
  await must(db.from("masjid_people").delete().eq("email", contact).eq("masjid_id", masjid.id));
  check("someone removed can no longer answer or look", (await must(contactDb.rpc("masjid_answer", answer))) === "not_yours" && (await must(contactDb.rpc("masjid_page", { p_masjid: masjid.id }))) === null);
  await mob.goto(`${url}/my-masjid`);
  check("and the app says the calendar is private", await mob.getByText("This calendar is private").waitFor().then(() => true, () => false));
  await must(db.from("masjid_people").insert({ masjid_id: masjid.id, name: "Br. Contact", email: contact, confirms: true }));

  // Held talks stay out of subscribed calendars.
  const { data: org } = await db.from("organizers").select("user_id").eq("email", "e2e-organizer@masjid.test").single();
  await db.from("feed_tokens").upsert({ user_id: org.user_id }, { ignoreDuplicates: true });
  const feed = await must(db.from("feed_tokens").select("token").eq("user_id", org.user_id).single());
  const ics = await (await fetch(`${url}/api/ical?token=${feed.token}&masjid=${masjid.id}`)).text();
  check("the feed has confirmed talks but not held ones", ics.includes("Shaykh Visitor") && !ics.includes("Guarded"));

  // Tidy endings.
  await must(db.from("events").delete().eq("id", x.id));
  const queued = await must(db.from("outbox").select("kind").eq("masjid_id", masjid.id).eq("kind", "withdrawn"));
  check("deleting a held talk tells the masjid", queued.length > 0);
  check("a masjid with bookings can still be deleted", !(await db.from("masjids").delete().eq("id", masjid.id)).error);
  check("no page errors", errors.length === 0, errors);
} catch (e) {
  failed++; console.error("STOPPED:", e);
} finally {
  await browser?.close();
  try { process.kill(-app.pid); } catch {}
  mailServer.close(); mailServer.closeAllConnections();
  const ids = [masjid?.id, other?.id].filter(Boolean);
  if (ids.length) { await db.from("masjids").delete().in("id", ids); await db.from("outbox").delete().in("masjid_id", ids); await db.from("invites").delete().in("masjid_id", ids); }
  if (speaker) await db.from("speakers").delete().eq("id", speaker.id);
  if (adminId) await db.auth.admin.deleteUser(adminId);
  if (strangerId) await db.auth.admin.deleteUser(strangerId);
  for (const id of new Set(userIds)) await db.auth.admin.deleteUser(id);
  await db.from("speakers").delete().eq("email", `invited-${run}@masjid.test`);
  await db.from("outbox").delete().like("to_email", `%-${run}@masjid.test`);
  if (oldConfig) await db.from("notify_config").upsert(oldConfig); else await db.from("notify_config").delete().eq("id", true);
  console.log(`${n - failed}/${n} passed`);
  process.exit(failed ? 1 : 0);
}
