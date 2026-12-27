// Proof that a time that follows Maghrib keeps to the sun at its own masjid: the app and the database agree
// on every date, and a talk keeps to it when it is booked, taken, moved or its
// weekly time changes. Builds nothing: run `npm run build` first. Serves on 5001
// against the *local* Supabase from .env.local, sends no mail, and removes what
// it made. Run: npm run test:maghrib
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { createClient } from "@supabase/supabase-js";
import { chromium, devices } from "playwright";
import { signedInCookies } from "./sign-in.mjs";

// The app's own sums, with the bundler's extensionless imports.
registerHooks({ resolve: (s, c, next) => next(/^\.\/\w+$/.test(s) && c.parentURL?.includes("/src/lib/") ? `${s}.ts` : s, c) });
const { maghribOn } = await import("../src/lib/maghrib.ts");
const { addDays, dateInZone, formatTime, timeInZone, todayInZone } = await import("../src/lib/time.ts");

const PORT = 5001, url = `http://localhost:${PORT}`, run = randomUUID().slice(0, 6);
const cookies = await signedInCookies(url); // loads .env.local and refuses a non-local database
const { NEXT_PUBLIC_SUPABASE_URL: sb, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: service } = process.env;
const opts = { db: { schema: "masjid_calendar" }, auth: { persistSession: false } };
const db = createClient(sb, service, opts);
const must = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
let failed = 0, n = 0;
const check = (name, ok, detail = "") => { n++; if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : ` ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); };
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 100)); } };
let masjid, other, speaker, browser, userId;
// Talks here start 15 minutes after the prayer unless said otherwise.
const at = (date, place = masjid, after = 15) => new Date(maghribOn(date, place).getTime() + after * 60_000);
const same = (iso, date, place, after) => Date.parse(iso) === at(date, place, after).getTime();

const app = spawn("npx", ["next", "start", "-p", String(PORT)], { env: { ...process.env, RESEND_API_KEY: "" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
const speakerMail = `maghrib-${run}@masjid.test`;
try {
  const days = Array.from({ length: 74 }, (_, i) => addDays("2026-01-01", i * 10));
  masjid = await must(db.from("masjids").insert({ name: `Masjid Maghrib ${run}`, latitude: 26.154, longitude: -80.177 }).select().single());
  other = await must(db.from("masjids").insert({ name: `Masjid Other ${run}`, latitude: 40.7128, longitude: -74.006, maghrib_after_adhan: 5 }).select().single());
  for (const m of [masjid, other]) {
    const times = await Promise.all(days.map((d) => must(db.rpc("maghrib_on", { p_masjid: m.id, d }))));
    check("the app and the database agree on Maghrib to the minute, all year", days.every((d, i) => same(times[i], d, m, 0)), days.filter((d, i) => !same(times[i], d, m, 0)));
  }
  const unplaced = await must(db.from("masjids").insert({ name: `Masjid New ${run}` }).select().single());
  await must(db.from("masjids").delete().eq("id", unplaced.id));
  check("a new masjid starts from where the others are", unplaced.latitude != null && unplaced.longitude != null && unplaced.maghrib_after_adhan === 10, unplaced);

  if (!(await until(() => fetch(url + "/version.json").then((r) => r.ok, () => false), 20000))) throw new Error("the app did not start");
  speaker = await must(db.from("speakers").insert({ full_name: `Speaker ${run}`, email: speakerMail }).select().single());
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const phone = await browser.newContext({ ...devices["iPhone 15"], defaultBrowserType: undefined });
  await phone.addCookies(cookies);
  await phone.addInitScript(() => { for (const v of ["v1", "v2", "v3"]) localStorage.setItem(`masjid-calendar:tour:organizer:${v}`, "done"); });
  const page = await phone.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message)); page.on("dialog", (d) => d.accept());
  const go = async (path) => { await page.goto(url + path); await page.waitForLoadState("networkidle"); };
  const shot = (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
  const event = (id) => must(db.from("events").select("*").eq("id", id).single());

  // A weekly time at Maghrib.
  const today = todayInZone(), day = addDays(today, 5), weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  await go(`/admin/slots/new?masjid=${masjid.id}`);
  await page.locator("[name=label]").fill(`Halaqa ${run}`); await page.locator("[name=weekday]").selectOption(String(weekday));
  await page.locator("[name=starts_on]").fill(today); await page.locator("[name=after_maghrib]").selectOption("15");
  await shot("weekly");
  await page.locator("form[data-dirty] button[type=submit]").first().click(); await page.waitForURL(`**/admin/masjids/${masjid.id}**`);
  const slot = await must(db.from("recurring_slots").select("*").eq("masjid_id", masjid.id).single());
  check("a weekly time can follow Maghrib", slot.after_maghrib === 15 && await page.getByText(/15 min after Maghrib/).first().waitFor().then(() => true, () => false));
  await db.auth.admin.createUser({ email: speakerMail, email_confirm: true });
  const link = await db.auth.admin.generateLink({ type: "magiclink", email: speakerMail }); userId = link.data.user.id;
  const me = createClient(sb, anonKey, opts);
  await must(me.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "magiclink" })); await must(me.rpc("claim_speaker"));
  const open = (await must(me.rpc("list_open_dates", { p_days: 90 }))).filter((o) => o.masjid_id === masjid.id);
  check("each open date has its own Maghrib", open.length >= 12 && open.every((o) => same(o.starts_at, o.slot_date)) && new Set(open.map((o) => timeInZone(new Date(o.starts_at)))).size > 5, open.slice(0, 3));
  await go(`/admin?slot=${slot.id}&date=${day}`);
  check("the schedule shows that date's time", await page.getByText(`${formatTime(at(day))} –`).first().waitFor().then(() => true, () => false));
  await shot("open");

  // Taken by the speaker, and booked by an admin.
  const taken = await must(me.rpc("take_open_date", { p_key: open[1].key }));
  const mine = await event(taken.event_id);
  check("a date a speaker takes follows Maghrib", mine.after_maghrib === 15 && same(mine.starts_at, open[1].slot_date), mine);
  await go(`/admin/talks/new?slot=${slot.id}&date=${day}`);
  check("booking one fills in the time", (await page.locator("#t-start").inputValue()) === timeInZone(at(day)) && (await page.locator("#t-after_maghrib").inputValue()) === "15");
  await page.locator("#t-speaker_id").selectOption(speaker.id); await page.getByRole("button", { name: "Add talk" }).click(); await page.waitForURL("**/admin?talk=**");
  let booked = await event(new URL(page.url()).searchParams.get("talk"));
  check("and saves it", booked.after_maghrib === 15 && same(booked.starts_at, day) && booked.slot_id === slot.id, booked);

  // A single talk, moved to another season.
  await go("/admin/talks/new");
  await page.locator("#t-masjid_id").selectOption(masjid.id); await page.locator("#t-title").fill(`One talk ${run}`);
  await page.locator("#t-date").fill(addDays(today, 3)); await page.locator("[name=after_maghrib]").selectOption("15");
  const start = await page.locator("#t-start").inputValue();
  await shot("talk");
  await page.locator("#t-date").fill(addDays(today, 120));
  check("the time follows the date in the form", start === timeInZone(at(addDays(today, 3))) && (await page.locator("#t-start").inputValue()) === timeInZone(at(addDays(today, 120))));
  await page.getByRole("button", { name: "Add talk" }).click(); await page.waitForURL("**/admin?talk=**");
  const one = await event(new URL(page.url()).searchParams.get("talk"));
  check("a single talk can follow Maghrib", one.after_maghrib === 15 && same(one.starts_at, addDays(today, 120)), one);
  const later = addDays(today, 200);
  await must(db.from("events").update({ starts_at: `${later}T17:00:00Z`, ends_at: `${later}T18:00:00Z` }).eq("id", one.id));
  const moved = await event(one.id);
  check("moved, it goes to that day's Maghrib and keeps its length", same(moved.starts_at, later) && Date.parse(moved.ends_at) - Date.parse(moved.starts_at) === 36e5, moved);
  await go(`/talks/${one.id}`);
  check("the talk page says Maghrib with the time", await page.getByText(`${formatTime(at(later))} – `).first().waitFor().then(() => true, () => false) && await page.getByText(/· after Maghrib/).count() > 0);

  // Another masjid, and another time between adhan and prayer.
  await must(db.from("events").update({ masjid_id: other.id }).eq("id", one.id));
  check("at another masjid it follows that masjid's own Maghrib", same((await event(one.id)).starts_at, later, other));
  await go(`/admin/masjids/${other.id}`); await page.getByText(/address and contact|details/i).first().click().catch(() => {});
  await page.locator("[name=maghrib_after_adhan]").fill("20"); await shot("masjid");
  await page.locator("form:has([name=maghrib_after_adhan]) button[type=submit]").click();
  other.maghrib_after_adhan = 20;
  check("changing how long after the adhan a masjid prays moves its talks", await until(async () => same((await event(one.id)).starts_at, later, other)), await event(one.id));
  check("and leaves its place alone", Number((await must(db.from("masjids").select("latitude").eq("id", other.id).single())).latitude) === 40.7128);

  // Back to a clock time.
  await go(`/admin/slots/${slot.id}`); await page.locator("[name=after_maghrib]").selectOption(""); await page.locator("[name=start_time]").fill("19:30");
  await page.locator("form[data-dirty] button[type=submit]").first().click(); await page.waitForURL(`**/admin/masjids/${masjid.id}**`);
  booked = await event(booked.id);
  check("switched back, booked talks go to the clock time", booked.after_maghrib === null && timeInZone(new Date(booked.starts_at)) === "19:30" && dateInZone(new Date(booked.starts_at)) === day, booked);
  await must(db.from("events").update({ starts_at: `${later}T17:00:00Z`, ends_at: `${later}T18:00:00Z`, slot_id: null, slot_date: null }).eq("id", booked.id));
  check("a talk at a clock time stays where it is put", Date.parse((await event(booked.id)).starts_at) === Date.parse(`${later}T17:00:00Z`));
  check("no page errors", errors.length === 0, errors);
} catch (e) {
  failed++; console.error("STOPPED:", e);
} finally {
  await browser?.close();
  try { process.kill(-app.pid); } catch {}
  for (const { id } of [masjid, other].filter(Boolean)) { await db.from("masjids").delete().eq("id", id); await db.from("outbox").delete().eq("masjid_id", id); await db.from("invites").delete().eq("masjid_id", id); }
  if (speaker) await db.from("speakers").delete().eq("id", speaker.id);
  if (userId) await db.auth.admin.deleteUser(userId);
  await db.from("outbox").delete().eq("to_email", speakerMail);
  console.log(`${n - failed}/${n} passed`);
  process.exit(failed ? 1 : 0);
}
