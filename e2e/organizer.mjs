// Proof of the organizer's side: the schedule and its side panel, speakers,
// masjids and settings. Builds nothing: run `npm run build` first. Serves the
// build on 4971 against the *local* Supabase from .env.local, sends no email,
// and removes what it made. Run: npm run test:organizer
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { chromium, devices } from "playwright";
import { signedInCookies } from "./sign-in.mjs";

const PORT = 4971, url = `http://localhost:${PORT}`, run = randomUUID().slice(0, 6);
const cookies = await signedInCookies(url); // also loads .env.local and refuses a non-local database
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { db: { schema: "masjid_calendar" }, auth: { persistSession: false } });
const must = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
let failed = 0, n = 0;
const check = (name, ok, detail = "") => { n++; if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : ` ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); };
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 100)); } };
const seen = (l) => l.first().waitFor({ timeout: 8000 }).then(() => true, () => false);

const app = spawn("npx", ["next", "start", "-p", String(PORT)], { env: { ...process.env, PORT: String(PORT), RESEND_API_KEY: "", EMAIL_FROM: "" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
let masjid, people = [], topic, browser;
try {
  if (!(await until(() => fetch(url + "/version.json").then((r) => r.ok, () => false), 20000))) throw new Error("the app did not start");
  masjid = await must(db.from("masjids").insert({ name: `Masjid Org ${run}`, address: "1 Test St", city: "Testville" }).select().single());
  people = await must(db.from("speakers").insert(["Free", "Away", "Silent"].map((x) => ({ full_name: `${x} ${run}`, email: `${x.toLowerCase()}-${run}@masjid.test` }))).select());
  const [free, away, silent] = people;
  topic = await must(db.from("topics").insert({ title: `Patience ${run}` }).select().single());
  // A weekly time three days from now, so the next four weeks hold four of them.
  const nyDate = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
  const first = nyDate(new Date(Date.now() + 3 * 864e5)), weekday = new Date(first + "T12:00:00Z").getUTCDay();
  const slot = await must(db.from("recurring_slots").insert({ masjid_id: masjid.id, label: `Halaqa ${run}`, kind: "halaqa", weekday, start_time: "19:00", duration_min: 60, starts_on: "2026-01-01", frequency: "weekly" }).select().single());
  await must(db.from("speaker_availability").insert([free, away].map((s) => ({ speaker_id: s.id, weekday, start_time: "18:00", end_time: "21:00" }))));
  await must(db.from("speaker_time_off").insert({ speaker_id: away.id, starts_on: first, ends_on: first }));
  const event = (id) => must(db.from("events").select("*").eq("id", id).maybeSingle());
  const talks = () => must(db.from("events").select("*").eq("masjid_id", masjid.id).order("starts_at"));

  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const errors = [];
  const open = async (device) => {
    const c = await browser.newContext(device);
    await c.addCookies(cookies);
    await c.addInitScript(() => localStorage.setItem("masjid-calendar:tour:organizer:v2", "done"));
    const p = await c.newPage(); p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept());
    return p;
  };
  const page = await open({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const shot = (p, name, fullPage = false) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage });
  const go = async (p, path) => { await p.goto(url + path); await p.waitForLoadState("networkidle"); };
  const mine = `/admin?masjid=${masjid.id}`, panel = page.locator("[data-panel]");

  // Four places, and the old addresses still work.
  await go(page, "/admin");
  check("the menu has five places", (await page.locator('[data-tour="admin-nav"] a').allTextContents()).join() === "Schedule,Speakers,Masjids,People,Settings");
  for (const [from, to] of [["/admin/talks?view=calendar", "/admin?view=calendar"], ["/admin/availability", "/admin/speakers"], ["/admin/slots", "/admin/masjids"], ["/admin/confirmations", "/admin/masjids"]]) {
    const r = await fetch(url + from, { redirect: "manual", headers: { cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") } });
    check(`${from} leads to ${to}`, r.headers.get("location")?.endsWith(to), r.headers.get("location"));
  }

  // Booking an open date takes two taps.
  await go(page, mine);
  const rows = page.locator("li[data-slot]"), total = await rows.count();
  check("open dates are listed and counted", total >= 4 && (await page.locator("h1").textContent()) === `${total} dates need a speaker`, [total, await page.locator("h1").textContent()]);
  await rows.first().getByRole("link").click();
  const opened = await seen(panel.getByText("Free then", { exact: true }));
  check("tapping a date opens it beside the list", opened && (await rows.count()) === total, [opened, await rows.count(), total]);
  const who = async (s) => (await panel.locator(`[data-candidate="${s.id}"]`).textContent()) ?? "";
  check("free speakers come first, with why", (await panel.locator("[data-candidate]").first().getAttribute("data-candidate")) === free.id && (await who(free)).includes("6:00 PM to 9:00 PM"));
  check("the others say why not", (await who(away)).includes("Away that day") && (await who(silent)).includes("Hasn’t shared free times"));
  await shot(page, "open-date");
  await panel.getByRole("button", { name: `Book Free ${run}` }).click();
  let talk = await until(async () => (await talks())[0]);
  check("Book holds the date", talk?.status === "held" && talk.speaker_id === free.id && talk.slot_date === first, talk);
  check("the panel moves on to the booking", (await seen(panel.getByText("Waiting for"))) && page.url().includes(`talk=${talk.id}`));
  check("and the list follows", (await seen(page.locator(`[data-event="${talk.id}"]`).getByText("Waiting for masjid"))) && (await page.locator("h1").textContent()) === `${total - 1} dates need a speaker`);
  await panel.getByRole("button", { name: "They said yes" }).click();
  check("They said yes confirms it", await until(async () => (await event(talk.id)).status === "confirmed"));
  check("then it offers the calendar file", (await seen(panel.getByText("The masjid said yes"))) && (await seen(panel.getByRole("link", { name: "Add to calendar" }))));
  await shot(page, "confirmed");

  // Changing, swapping, cancelling.
  await panel.getByRole("link", { name: "Change or swap the speaker" }).click();
  await panel.getByRole("button", { name: `Book Silent ${run} anyway` }).click();
  check("Book anyway changes the speaker", await until(async () => (await event(talk.id)).speaker_id === silent.id));
  const soon = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  const other = await must(db.from("events").insert({ masjid_id: masjid.id, speaker_id: free.id, title: `Class ${run}`, starts_at: `${soon}T15:00:00Z`, ends_at: `${soon}T16:00:00Z`, status: "confirmed", topic_id: topic.id }).select().single());
  await go(page, `${mine}&talk=${talk.id}&change=1`);
  await panel.getByRole("button", { name: `Swap with Free ${run}` }).click();
  check("Swap trades the speakers", await until(async () => (await event(talk.id)).speaker_id === free.id && (await event(other.id)).speaker_id === silent.id));
  await seen(panel.getByRole("button", { name: "Cancel talk" }));
  await panel.getByRole("button", { name: "Cancel talk" }).click();
  check("Cancel talk cancels", await until(async () => (await event(talk.id)).status === "cancelled"));
  await panel.getByRole("button", { name: "Put it back" }).click();
  check("Put it back asks the masjid again", await until(async () => (await event(talk.id)).status === "held"));
  await seen(panel.getByRole("button", { name: "Cancel talk" }));
  await page.keyboard.press("Escape");
  check("Esc closes the panel and keeps the filter", await until(async () => !(await panel.count()) && page.url().endsWith(mine)), page.url());

  // Things worth a look, and filters.
  const clash = await must(db.from("events").insert({ masjid_id: masjid.id, title: `Overlap ${run}`, outside_speaker: "Guest", starts_at: `${soon}T15:30:00Z`, ends_at: `${soon}T16:30:00Z`, status: "confirmed" }).select().single());
  await go(page, mine);
  check("an overlap is flagged on the row", (await page.locator(`[data-event="${clash.id}"]`).textContent()).includes("at that time"));
  await page.getByRole("link", { name: "Worth a look · 2" }).click();
  check("Worth a look shows only those", await until(async () => (await page.locator("[data-event]").count()) === 2 && !(await rows.count())));
  await page.getByRole("link", { name: /^Waiting for masjid/ }).click();
  check("Waiting for masjid shows only that", await until(async () => (await page.locator("[data-event]").count()) === 1 && page.url().includes("show=waiting")));
  await go(page, `/admin?masjid=${masjid.id}&topic=${topic.id}`);
  check("the topic filter works", (await page.locator("[data-event]").count()) === 1 && !(await rows.count()));

  // The month: drag to book, tap to open.
  await go(page, `${mine}&view=calendar&month=${nyDate(new Date(Date.now() + 17 * 864e5)).slice(0, 7)}`);
  const nextOpen = await page.locator(`[data-slot^="${slot.id}"]`).first().getAttribute("data-slot");
  await page.setViewportSize({ width: 1280, height: 1400 }); // The date has to be on screen to drop on it.
  // Many small moves, like a hand: one jump can end before the page knows what is being dragged.
  await page.locator(`[data-speaker="${free.id}"]`).hover(); await page.mouse.down();
  const drop = await page.locator(`[data-slot="${nextOpen}"]`).boundingBox();
  await page.mouse.move(drop.x + 40, drop.y + 20, { steps: 15 }); await page.mouse.move(drop.x + 45, drop.y + 25, { steps: 5 }); await page.mouse.up();
  check("dragging a speaker onto a date books it", await until(async () => (await talks()).some((t) => t.slot_date === nextOpen.slice(36) && t.speaker_id === free.id)));
  await go(page, `${mine}&view=calendar&month=${first.slice(0, 7)}`);
  await page.locator(`[data-event="${talk.id}"]`).getByRole("link").click();
  check("tapping a talk in the month opens it", await seen(panel.getByText("Waiting for")));
  await shot(page, "month");

  // Adding a talk.
  await go(page, "/admin/talks/new");
  check("Type, language and notes are tucked away", !(await page.locator("#t-kind").isVisible()));
  await page.locator("#t-masjid_id").selectOption(masjid.id); await page.locator("#t-date").fill(soon); await page.locator("#t-start").fill("06:00"); await page.locator("#t-title").fill(`Fajr ${run}`);
  await page.getByRole("button", { name: "Add talk" }).click();
  check("a new talk opens on the schedule", (await seen(panel.getByText(`Fajr ${run}`))) && (await talks()).some((t) => t.title === `Fajr ${run}` && t.kind === "lecture"));

  // Speakers.
  await go(page, "/admin/speakers");
  const line = page.getByRole("link", { name: `Free ${run}` });
  check("the speakers list shows free times and what's next", /6:00 PM to 9:00 PM/.test(await line.textContent()) && (await line.textContent()).includes(masjid.name), await line.textContent());
  await shot(page, "speakers", true);
  await line.click();
  await page.getByLabel(masjid.name).check();
  check("an organizer can choose a speaker's masjids", await until(async () => (await must(db.from("speaker_masjids").select("*").eq("speaker_id", free.id))).length === 1));
  await page.getByText("Add a time").click(); await page.getByLabel("Day").selectOption("2"); await page.getByRole("button", { name: "Add availability" }).click();
  check("and add a free time for them", await until(async () => (await must(db.from("speaker_availability").select("*").eq("speaker_id", free.id).eq("weekday", 2))).length === 1));
  await shot(page, "speaker", true);
  await page.getByLabel("Phone (admins only)").fill("555-0199"); await page.getByRole("button", { name: "Save changes" }).click();
  check("saving stays on their page", (await seen(page.getByText("Saved."))) && page.url().includes(free.id));

  // Masjids and their weekly times.
  await go(page, "/admin/masjids");
  check("a masjid with nobody to confirm says so", (await page.getByRole("link", { name: masjid.name }).textContent()).includes("Nobody yet"));
  await page.getByRole("link", { name: masjid.name }).click();
  const box = page.locator(`[data-masjid="${masjid.id}"]`);
  await box.getByLabel("Name").fill("Br. Yes"); await box.getByLabel("Email").fill(`yes-${run}@masjid.test`); await box.getByLabel("Can confirm bookings").check(); await box.getByRole("button", { name: "Add" }).click();
  check("a person is added there", (await seen(box.getByText("Br. Yes added."))) && (await seen(box.getByText(`yes-${run}@masjid.test`))));
  await shot(page, "masjid", true);
  await page.getByRole("link", { name: `Halaqa ${run}` }).click();
  await page.getByLabel("Start time").fill("20:00"); await page.getByRole("button", { name: "Save changes" }).click();
  check("a new weekly time moves its booked talks and says so", (await seen(page.getByText(/booked talks? moved to the new time/))) && page.url().includes(masjid.id));
  await page.getByRole("link", { name: "Add a weekly time" }).click();
  check("a new weekly time starts with this masjid", (await until(() => page.locator("#f-masjid_id").inputValue({ timeout: 5000 }).catch(() => ""))) === masjid.id, page.url());

  // Settings holds the rest.
  await go(page, "/admin/settings");
  for (const [name, path] of [["Topics", "/admin/topics"], ["Series", "/admin/series"], ["Topic log", "/admin/topic-log"], ["Islamic dates", "/admin/islamic-dates"]]) check(`Settings leads to ${name}`, (await page.locator(`main a[href="${path}"]`).count()) === 1);
  await shot(page, "settings", true);

  // On a phone the panel is a sheet.
  const phone = await open({ ...devices["iPhone 15"], defaultBrowserType: undefined });
  await go(phone, `${mine}`);
  await shot(phone, "phone-list");
  await phone.locator("li[data-slot]").first().getByRole("link").click();
  await seen(phone.locator("[data-panel]").getByText("Free then"));
  const fit = await phone.evaluate(() => { const r = document.querySelector("[data-panel]").getBoundingClientRect(); return { wide: document.documentElement.scrollWidth <= innerWidth, bottom: Math.round(r.bottom) === innerHeight, top: r.top > 60 }; });
  check("on a phone it is a sheet that fits", fit.wide && fit.bottom && fit.top, fit);
  await shot(phone, "phone-panel");
  await phone.getByRole("link", { name: "Close" }).click();
  check("and closes", await until(async () => !(await phone.locator("[data-panel]").count())));
  for (const p of ["/admin/speakers", `/admin/speakers/${free.id}`, "/admin/masjids", `/admin/masjids/${masjid.id}`, "/admin/settings", "/admin/talks/new"]) { await go(phone, p); check(`${p.replace(/[0-9a-f-]{36}/, "…")} fits a phone`, await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }
  check("no page errors", errors.length === 0, errors);
} catch (e) {
  failed++; console.error("STOPPED:", e);
} finally {
  await browser?.close();
  try { process.kill(-app.pid); } catch {}
  if (masjid) { await db.from("masjids").delete().eq("id", masjid.id); await db.from("outbox").delete().eq("masjid_id", masjid.id); await db.from("invites").delete().eq("masjid_id", masjid.id); }
  if (people.length) await db.from("speakers").delete().in("id", people.map((p) => p.id));
  if (topic) await db.from("topics").delete().eq("id", topic.id);
}
console.log(`${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
