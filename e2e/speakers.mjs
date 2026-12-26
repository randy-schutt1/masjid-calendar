// Proof that speakers can run their own side: see every talk, take an open
// date, ask for another, give one back, choose a topic, store and reuse
// speeches; and that nobody can do or read more than they should. Builds
// nothing: run `npm run build` first. Serves on 4961 with a stand-in for the
// email service on 4962, against the *local* Supabase from .env.local, and
// removes what it made. Run: npm run test:speakers
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { registerHooks } from "node:module";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { chromium, devices } from "playwright";
import { signedInCookies } from "./sign-in.mjs";

// The app's own files import each other without an extension, which Node does not guess.
registerHooks({ resolve: (name, ctx, next) => next(/^\.\/\w+$/.test(name) && ctx.parentURL?.includes("/src/lib/") ? `${name}.ts` : name, ctx) });
const { openOccurrences } = await import("../src/lib/recurrence.ts");

const PORT = 4961, url = `http://localhost:${PORT}`, SECRET = "e2e-secret-" + randomUUID(), run = randomUUID().slice(0, 6);
const orgCookies = await signedInCookies(url); // also loads .env.local and refuses a non-local database
const { NEXT_PUBLIC_SUPABASE_URL: sb, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: service } = process.env;
const opts = { db: { schema: "masjid_calendar" }, auth: { persistSession: false } };
const db = createClient(sb, service, opts), anon = createClient(sb, anonKey, opts);
const must = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
const mailA = `spk-a-${run}@masjid.test`, mailB = `spk-b-${run}@masjid.test`, mailX = `nobody-${run}@masjid.test`, contact = `contact-${run}@masjid.test`;
/** The database as one signed-in person, without the app in between. */
const as = (cookies) => createServerClient(sb, anonKey, { db: { schema: "masjid_calendar" }, cookies: { getAll: () => cookies, setAll: () => {} } });

let failed = 0, n = 0;
const check = (name, ok, detail = "") => { n++; if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : ` ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); };
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 100)); } };
const seen = (l) => l.first().waitFor({ timeout: 8000 }).then(() => true, () => false);

const mails = [];
const mailServer = createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)).on("end", () => { mails.push(JSON.parse(b)); res.end("{}"); }); }).listen(4962);
const mailTo = (to, subject) => until(() => mails.find((m) => m.to[0] === to && m.subject.startsWith(subject)));

const [oldConfig, oldSettings] = await Promise.all([must(db.from("notify_config").select("*").maybeSingle()), must(db.from("settings").select("*").single())]);
await must(db.from("notify_config").upsert({ id: true, secret_sha256: createHash("sha256").update(SECRET).digest("hex") }));
await must(db.from("settings").update({ from_hour: 0, until_hour: 24, tell_speakers: true, tell_speakers_days: 28, tell_leaders: true, tell_leaders_days: 7 }).eq("id", true));
const app = spawn("npx", ["next", "start", "-p", String(PORT)], {
  env: { ...process.env, PORT: String(PORT), RESEND_API_URL: "http://localhost:4962", RESEND_API_KEY: "x", EMAIL_FROM: "Cal <c@cal.test>", CRON_SECRET: SECRET }, stdio: ["ignore", "ignore", "inherit"], detached: true,
});
const cron = (job) => fetch(`${url}/api/cron/${job}`, { headers: { authorization: `Bearer ${SECRET}` } }).then((r) => r.json());
const later = (days, hours = 0) => new Date(Date.now() + days * 864e5 + hours * 36e5);
const nyDate = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
let masjid, far, browser;
const users = [];
try {
  if (!(await until(() => fetch(url + "/version.json").then((r) => r.ok, () => false), 20000))) throw new Error("the app did not start");
  [masjid, far] = await must(db.from("masjids").insert([{ name: `Masjid E2E ${run}`, address: "1 Main St", city: "Springfield" }, { name: `Far E2E ${run}` }]).select());
  await must(db.from("masjid_people").insert({ masjid_id: masjid.id, name: "Br. Contact", email: contact, confirms: true }));
  const [slot] = await must(db.from("recurring_slots").insert([
    { masjid_id: masjid.id, label: `Jumuah ${run}`, kind: "khutbah", weekday: 5, start_time: "13:15", duration_min: 45, starts_on: "2026-01-01", frequency: "weekly" },
    { masjid_id: far.id, label: `Halaqa ${run}`, kind: "halaqa", weekday: 0, start_time: "11:00", duration_min: 60, starts_on: "2026-01-04", frequency: "biweekly" },
    { masjid_id: far.id, label: `Monthly ${run}`, kind: "lecture", weekday: 3, start_time: "19:00", duration_min: 60, starts_on: "2026-01-01", frequency: "monthly", week_of_month: 5 },
    { masjid_id: far.id, label: `Second ${run}`, kind: "lecture", weekday: 2, start_time: "19:00", duration_min: 60, starts_on: "2026-01-01", frequency: "monthly", week_of_month: 2 },
  ]).select());
  const cookiesA = await signedInCookies(url, "speaker", mailA), cookiesB = await signedInCookies(url, "speaker", mailB);
  const { data: { user: nobody } } = await db.auth.admin.createUser({ email: mailX, email_confirm: true, password: "e2e-pass-" + run });
  const x = createClient(sb, anonKey, opts); await x.auth.signInWithPassword({ email: mailX, password: "e2e-pass-" + run });
  users.push(nobody.id);
  const a = as(cookiesA), b = as(cookiesB);
  const idA = await must(a.rpc("claim_speaker")), idB = await must(b.rpc("claim_speaker"));
  await must(db.from("speakers").update({ full_name: `Amina ${run}` }).eq("id", idA)); await must(db.from("speakers").update({ full_name: `Bilal ${run}` }).eq("id", idB));
  const event = (id) => must(db.from("events").select("*").eq("id", id).maybeSingle());
  const someoneElse = await must(db.from("events").insert({ masjid_id: far.id, speaker_id: idB, title: `Bilal’s talk ${run}`, starts_at: later(3).toISOString(), ends_at: later(3, 1).toISOString(), status: "confirmed" }).select().single());
  await must(db.from("events").insert({ masjid_id: far.id, speaker_id: idB, title: `Old talk ${run}`, starts_at: later(-20).toISOString(), ends_at: later(-20, 1).toISOString(), status: "confirmed" }));

  // The database and the app work out the same open dates.
  const open = await must(a.rpc("list_open_dates", { p_days: 90 }));
  const slots = await must(db.from("recurring_slots").select("*").eq("active", true));
  const taken = await must(db.from("events").select("slot_id, slot_date").not("slot_id", "is", null));
  const now = Date.now(), ours = new Set([masjid.id, far.id]);
  const expected = openOccurrences(slots, taken, nyDate(new Date()), nyDate(later(90)), "America/New_York").filter((o) => ours.has(o.slot.masjid_id) && o.startsAt > now)
    .filter((o) => !(o.slot.masjid_id === far.id && new Date(someoneElse.starts_at) < o.endsAt && new Date(someoneElse.ends_at) > o.startsAt)).map((o) => `${o.slot.id}|${o.date}@${+o.startsAt}`).sort();
  const got = open.filter((o) => ours.has(o.masjid_id)).map((o) => `${o.key}@${+new Date(o.starts_at)}`).sort();
  check(`database and app agree on ${expected.length} open dates`, expected.length > 20 && JSON.stringify(got) === JSON.stringify(expected), { got, expected });

  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const errors = [];
  const pageFor = async (cookies, device) => {
    const c = await browser.newContext(device); await c.addCookies(cookies);
    await c.addInitScript(() => { for (const r of ["organizer", "speaker"]) for (const v of ["v1", "v2"]) localStorage.setItem(`masjid-calendar:tour:${r}:${v}`, "done"); });
    const p = await c.newPage(); p.on("pageerror", (e) => errors.push(e.message)); return p;
  };
  const phone = { ...devices["iPhone 15"], defaultBrowserType: undefined };
  const A = await pageFor(cookiesA, phone), B = await pageFor(cookiesB, { viewport: { width: 1280, height: 900 } }), O = await pageFor(orgCookies, { viewport: { width: 1280, height: 900 } });
  const shot = (p, name) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
  const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  // Every talk, whoever speaks.
  await A.goto(url + "/");
  check("a speaker sees other people's talks", await seen(A.getByText(`Bilal’s talk ${run}`)));
  check("and the dates that need a speaker", await seen(A.locator(`[data-open-date^="${slot.id}"]`)));
  check("the list fits a phone", await fits(A));
  await shot(A, "all-talks");
  await A.goto(url + "/?show=mine");
  check("their own talks can be singled out", (await seen(A.getByText("No talks match."))) && !(await A.getByText(`Bilal’s talk ${run}`).count()));
  await A.goto(url + "/?when=past");
  check("past talks are there too", (await seen(A.getByText(`Old talk ${run}`))) && !(await A.getByText(`Bilal’s talk ${run}`).count()));

  // Choosing a masjid, being away, and hearing about dates.
  await A.goto(url + "/me");
  check("a new speaker is asked to choose masjids", await seen(A.getByText("Choose the masjids you’ll speak at")));
  await A.goto(url + "/me/details"); await A.waitForLoadState("networkidle");
  await A.getByLabel(masjid.name).check();
  check("a chosen masjid is saved", await until(async () => (await must(db.from("speaker_masjids").select("*").eq("speaker_id", idA))).length === 1));
  await A.getByLabel("About you").fill("Teaches tafsir."); await A.getByLabel("Languages, separated by commas").fill("English, Arabic");
  await A.getByRole("button", { name: "Save", exact: true }).click();
  const profile = await until(async () => { const s = await must(db.from("speakers").select("*").eq("id", idA).single()); return s.bio && s; });
  check("a speaker edits their own profile", profile?.bio === "Teaches tafsir." && profile.languages.join() === "English,Arabic" && profile.email === mailA, profile);
  check("details fit a phone", await fits(A));
  await shot(A, "details");
  await must(db.from("speaker_masjids").insert({ speaker_id: idB, masjid_id: masjid.id }));
  await cron("upcoming");
  check("dates already on screen when choosing are not emailed", !mails.some((m) => [mailA, mailB].includes(m.to[0]) && m.subject.startsWith("Speaker")));
  const fridays = open.filter((o) => o.slot_id === slot.id), [first, second, third] = fridays;
  await must(db.from("open_date_notices").delete().eq("key", second.key));
  await must(db.from("speaker_time_off").insert({ speaker_id: idB, starts_on: second.slot_date, ends_on: second.slot_date }));
  await cron("upcoming"); await cron("upcoming");
  const needed = await mailTo(mailA, "Speaker needed");
  check("a newly open date is emailed to those who chose the masjid, once", needed?.text.includes(masjid.name) && needed.text.includes("/me") && mails.filter((m) => m.to[0] === mailA && m.subject.startsWith("Speaker")).length === 1, needed);
  check("but not to someone away that day", !mails.some((m) => m.to[0] === mailB && m.subject.startsWith("Speaker")));
  check("nobody who chose nothing hears", !mails.some((m) => m.subject.startsWith("Speaker") && m.to[0] !== mailA && m.to[0].includes(run)));

  // Taking a date.
  await A.goto(url + "/me"); await A.waitForLoadState("networkidle");
  await shot(A, "my-talks-empty");
  await A.locator(`[data-open-date="${first.key}"]`).getByRole("button").click();
  const booked = await until(() => must(db.from("events").select("*").eq("slot_id", slot.id).eq("slot_date", first.slot_date).maybeSingle()));
  check("taking a date books it, on hold for the masjid", booked?.speaker_id === idA && booked.status === "held" && booked.speaker_confirmed_at, booked);
  const card = A.locator(`[data-talk="${booked.id}"]`);
  check("it moves to their talks", await seen(card));
  check("the masjid is asked", !!(await mailTo(contact, "Is ")));
  const race = await Promise.all([a, b, a, b, a, b].map((c) => c.rpc("take_open_date", { p_key: third.key }).then((r) => r.data?.result ?? r.error.message)));
  check("two speakers at once: exactly one gets it", race.filter((r) => r === "ok").length === 1 && race.filter((r) => r === "taken").length === 5, race);
  check("someone away can't take that day", (await must(b.rpc("take_open_date", { p_key: second.key }))).result === "away");
  await must(db.from("events").delete().eq("slot_id", slot.id).eq("slot_date", third.slot_date));

  // Topic and speech.
  await card.getByLabel("Topic").selectOption("__new__"); await card.getByLabel("New topic").fill(`Patience ${run}`); await card.getByRole("button", { name: "Save topic" }).click();
  check("a topic is saved on the talk", await until(async () => (await event(booked.id)).topic_id));
  await card.getByRole("button", { name: "Add your speech" }).click();
  const pdf = Buffer.from("%PDF-1.4 e2e " + "x".repeat(2_000_000));
  await card.locator("input[type=file]").setInputFiles({ name: "patience.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf") });
  await card.getByRole("button", { name: "Save speech" }).click();
  check("a file that isn't what it says is refused", await seen(card.getByText("doesn’t look like a PDF")));
  await card.locator("input[type=file]").setInputFiles({ name: "patience.pdf", mimeType: "application/pdf", buffer: pdf });
  await card.getByRole("button", { name: "Save speech" }).click();
  const link = card.getByRole("link", { name: "patience" });
  check("a speech is stored on the talk", await seen(link));
  await shot(A, "my-talks");
  const speechId = (await event(booked.id)).speech_id;
  const file = await A.request.get(`${url}/speeches/${speechId}/file`);
  check("and downloads unchanged, as a download", (await file.body()).equals(pdf) && file.headers()["content-disposition"].startsWith("attachment") && file.headers()["x-content-type-options"] === "nosniff", file.headers());

  // Reuse and privacy.
  await B.goto(url + "/me"); await B.waitForLoadState("networkidle");
  const cardB = B.locator(`[data-talk="${someoneElse.id}"]`);
  await cardB.getByRole("button", { name: "Reuse one" }).click(); await cardB.getByLabel("Stored speech").selectOption(speechId); await cardB.getByRole("button", { name: "Use it" }).click();
  check("another speaker reuses it, with its topic", await until(async () => { const e = await event(someoneElse.id); return e.speech_id === speechId && e.topic_id; }));
  await A.goto(url + "/speeches"); await A.waitForLoadState("networkidle");
  check("speeches fit a phone", await fits(A)); await shot(A, "speeches");
  await A.locator(`[data-speech="${speechId}"]`).getByLabel("Shared").uncheck();
  await until(async () => !(await must(db.from("speeches").select("shared").eq("id", speechId).single())).shared);
  check("a private speech is closed to other speakers", (await B.request.get(`${url}/speeches/${speechId}/file`)).status() === 404 && !(await must(b.from("speeches").select("id").eq("id", speechId))).length && !(await must(b.rpc("speech_content", { p_speech: speechId }))) && !(await must(b.from("speech_files").select("speech_id").eq("speech_id", speechId))).length);
  check("but open to its speaker and organizers", (await A.request.get(`${url}/speeches/${speechId}/file`)).ok() && (await O.request.get(`${url}/speeches/${speechId}/file`)).ok());
  check("others can't change or delete it", !(await must(b.from("speeches").update({ shared: true }).eq("id", speechId).select())).length && !(await must(b.from("speeches").delete().eq("id", speechId).select())).length);
  check("or put it on a talk", !!(await b.rpc("use_speech", { p_event: someoneElse.id, p_speech: speechId })).error);
  check("or add one to someone else's talk", !!(await b.rpc("save_speech", { p_title: "x", p_file_name: "x.txt", p_file_type: "txt", p_content: "eA==", p_event: booked.id })).error);
  check("an upload from another site is refused", (await fetch(url + "/speeches/upload", { method: "POST", headers: { origin: "https://evil.test", cookie: cookiesA.map((c) => `${c.name}=${c.value}`).join("; ") }, body: new FormData() })).status === 403);

  // Asking for a date that isn't open: approve, counter, decline.
  const wish = later(45), wishDay = nyDate(wish);
  await A.goto(url + "/me"); await A.waitForLoadState("networkidle");
  await A.getByRole("button", { name: "Ask for a different date" }).click();
  await A.getByLabel("Masjid", { exact: true }).selectOption(masjid.id); await A.getByLabel("Date", { exact: true }).fill(wishDay); await A.getByLabel("From", { exact: true }).fill("06:00"); await A.getByLabel("Until", { exact: true }).fill("06:45");
  await A.getByLabel("Topic (optional)").fill(`Gratitude ${run}`); await A.getByLabel("Note for the organizers (optional)").fill("After Fajr works best");
  await A.getByRole("button", { name: "Ask the organizers" }).click();
  check("a request waits for an organizer", await seen(A.getByText("Waiting for an organizer")));
  const req = await must(db.from("date_requests").select("*").eq("speaker_id", idA).single());
  await O.goto(url + "/admin"); await O.waitForLoadState("networkidle");
  const asked = O.locator(`[data-asked="${req.id}"]`);
  check("organizers see it with the note", (await seen(asked)) && (await asked.textContent()).includes("After Fajr works best"));
  await shot(O, "dashboard");
  await asked.getByRole("button", { name: "Suggest another date" }).click();
  await asked.getByLabel("Until").fill("07:30"); await asked.getByLabel("From").fill("06:30"); await asked.getByLabel("Note to the speaker").fill("Half past is better");
  await asked.getByRole("button", { name: "Send suggestion" }).click();
  check("the speaker is emailed the suggestion", (await mailTo(mailA, "Another date suggested"))?.text.includes("Half past is better"));
  await A.goto(url + "/me"); await A.waitForLoadState("networkidle");
  await shot(A, "suggestion");
  await A.locator(`[data-request="${req.id}"]`).getByRole("button", { name: "Accept" }).click();
  const agreed = await until(async () => { const r = await must(db.from("date_requests").select("*").eq("id", req.id).single()); return r.event_id && event(r.event_id); });
  check("accepting books it on hold, with the topic", agreed?.status === "held" && agreed.speaker_id === idA && agreed.topic_id && agreed.title === `Gratitude ${run}`, agreed);
  const ask = (c, day, h) => c.rpc("request_date", { p_masjid: masjid.id, p_starts_at: `${nyDate(later(day))}T${h}:00:00Z`, p_ends_at: `${nyDate(later(day))}T${h}:30:00Z` });
  check("asking twice for one date is caught", (await must(ask(b, 60, "12"))) === "ok" && (await must(ask(b, 60, "12"))) === "duplicate");
  const reqB = await must(db.from("date_requests").select("id").eq("speaker_id", idB).single());
  check("speakers can't answer requests, their own included", !!(await b.rpc("answer_date_request", { p_id: reqB.id, p_answer: "approve" })).error && (await must(b.rpc("settle_date_request", { p_id: reqB.id, p_accept: true }))) === "answered");
  check("or see each other's", !(await must(a.from("date_requests").select("id").eq("id", reqB.id))).length);
  await O.goto(url + "/admin"); await O.waitForLoadState("networkidle");
  await O.locator(`[data-asked="${reqB.id}"]`).getByRole("button", { name: "Say no" }).click(); await O.getByRole("button", { name: "Send no" }).click();
  check("a no reaches the speaker", !!(await mailTo(mailB, "Not possible")));

  // Giving dates back.
  await A.goto(url + "/me"); await A.waitForLoadState("networkidle");
  await card.getByRole("button", { name: "I can’t make it" }).click(); await card.getByLabel("Give this date back?").fill("Travelling"); await card.getByRole("button", { name: "Yes, give it back" }).click();
  check("giving back a held date opens it", await until(async () => !(await event(booked.id))));
  check("it can be taken again", (await must(b.rpc("list_open_dates", { p_days: 60 }))).some((o) => o.key === first.key));
  mails.length = 0; await cron("upcoming");
  const again = mails.filter((m) => m.subject.startsWith("Speaker"));
  check("other speakers hear, the one who gave it back doesn't", again.some((m) => m.to[0] === mailB) && !again.some((m) => m.to[0] === mailA), again.map((m) => m.to[0]));
  check("a speaker can't give back someone else's talk", (await must(a.rpc("release_talk", { p_event: someoneElse.id }))) === false && (await event(someoneElse.id)).speaker_id === idB);
  await must(b.rpc("release_talk", { p_event: someoneElse.id }));
  const orphan = await event(someoneElse.id);
  check("a date the masjid confirmed stays confirmed, without a speaker", orphan.status === "confirmed" && !orphan.speaker_id && !orphan.speech_id && !orphan.topic_id, orphan);
  await A.goto(`${url}/talks/${someoneElse.id}`); await A.waitForLoadState("networkidle"); await A.getByRole("button", { name: /I’ll take/ }).click();
  check("and the next speaker takes it from its page", await until(async () => { const e = await event(someoneElse.id); return e.speaker_id === idA && e.status === "confirmed"; }));
  await must(db.from("events").update({ starts_at: later(4).toISOString(), ends_at: later(4, 1).toISOString() }).eq("id", someoneElse.id));
  check("a moved talk needs a new “I’ll be there”", !(await event(someoneElse.id)).speaker_confirmed_at);
  await A.goto(url + "/me"); await A.waitForLoadState("networkidle"); await A.getByRole("button", { name: "I’ll be there" }).first().click();
  check("which one tap gives", await until(async () => (await event(someoneElse.id)).speaker_confirmed_at));

  // The masjid hears about dates still open a week before.
  mails.length = 0; await must(db.from("masjid_open_notices").delete().neq("key", "")); await cron("reminders"); await cron("reminders");
  const week = mails.filter((m) => m.to[0] === contact && m.subject.includes("no speaker yet"));
  check("the masjid is told once about open dates this week, with the app link", week.length === 1 && week[0].html.includes("/my-masjid") && !mails.some((m) => m.subject.includes("no speaker yet") && m.to[0] !== contact && m.to[0].includes(run)), mails.map((m) => m.subject));

  // Settings.
  await O.goto(url + "/admin/settings"); await O.waitForLoadState("networkidle"); await shot(O, "settings");
  await O.getByLabel("Tell the masjid when a date is still open").uncheck(); await O.getByRole("button", { name: "Save" }).click();
  check("organizers can turn an email off", await until(async () => !(await must(db.from("settings").select("tell_leaders").single())).tell_leaders));
  check("speakers can't change settings", !(await must(a.from("settings").update({ tell_leaders: true }).eq("id", true).select())).length);

  // Strangers: signed out, and signed in without an invitation.
  for (const [who, c] of [["signed out", anon], ["uninvited", x]]) {
    const reads = await Promise.all(["settings", "speaker_masjids", "speaker_time_off", "date_requests", "speeches", "speech_files", "open_date_notices", "masjid_open_notices"].map((t) => c.from(t).select("*").then((r) => r.data?.length ?? 0)));
    const calls = await Promise.all([["take_open_date", { p_key: second.key }], ["save_speech", { p_title: "x", p_file_name: "x.txt", p_file_type: "txt", p_content: "eA==" }], ["request_date", { p_masjid: masjid.id, p_starts_at: later(9).toISOString(), p_ends_at: later(9, 1).toISOString() }], ["update_my_profile", { p_full_name: "x", p_title: "", p_bio: "", p_languages: [], p_phone: "", p_email_open_dates: true }], ["queue_open_dates", { p_secret: "wrong" }], ["queue_open_week", { p_secret: "wrong" }]].map(([f, p]) => c.rpc(f, p)));
    const list = await c.rpc("list_open_dates", { p_days: 30 });
    check(`${who}: nothing to read, nothing to do`, reads.every((r) => r === 0) && calls.every((r) => r.error) && !list.data?.length, { reads, calls: calls.map((r) => r.error?.message) });
  }
  const inner = await Promise.all([["tell_organizers", { p_kind: "x", p_masjid: masjid.id, p_payload: {} }], ["tell_speaker", { p_kind: "x", p_speaker: idA, p_masjid: masjid.id, p_payload: {} }], ["open_dates", { p_from: "2026-01-01", p_to: "2026-01-02" }], ["speaker_busy", { p_speaker: idB, p_from: "2026-01-01", p_to: "2026-01-02" }]].map(([f, p]) => a.rpc(f, p)));
  check("inner functions can't be called", inner.every((r) => r.error), inner.map((r) => r.error?.message));
  check("a speaker can't write events or another's choices directly", !!(await a.from("events").insert({ masjid_id: masjid.id, title: "x", starts_at: later(9).toISOString(), ends_at: later(9, 1).toISOString() })).error && !!(await a.from("speaker_masjids").insert({ speaker_id: idB, masjid_id: far.id })).error && !(await must(a.from("speaker_time_off").select("id").eq("speaker_id", idB))).length);
  check("no page errors", errors.length === 0, errors);
} catch (e) {
  failed++; console.error("STOPPED:", e);
} finally {
  await browser?.close();
  try { process.kill(-app.pid); } catch {}
  mailServer.close(); mailServer.closeAllConnections();
  const ids = [masjid?.id, far?.id].filter(Boolean);
  if (ids.length) { await db.from("masjids").delete().in("id", ids); await db.from("outbox").delete().in("masjid_id", ids); await db.from("invites").delete().in("masjid_id", ids); }
  await db.from("speakers").delete().in("email", [mailA, mailB]); await db.from("topics").delete().like("title", `%${run}`); await db.from("outbox").delete().in("to_email", [mailA, mailB]);
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data.users.filter((u) => u.email?.includes(run))) await db.auth.admin.deleteUser(u.id);
  await db.from("settings").update(oldSettings).eq("id", true);
  if (oldConfig) await db.from("notify_config").upsert(oldConfig); else await db.from("notify_config").delete().eq("id", true);
  console.log(`${n - failed}/${n} passed`);
  process.exit(failed ? 1 : 0);
}
