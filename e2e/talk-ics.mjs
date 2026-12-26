// Tests for "Add to calendar" (release 0.2.0), from the locked test plan in docs/test-plan/.
// Every check starts with its plan ID. The unit tests (AC-R1-3, AC-R3-1, AC-R3-2,
// SEC-2) live in src/lib/talk-ics.test.ts and run with `npm test`.
//
//   npm run test:ics        (~3 minutes: it builds the app and serves it itself)
//
// It makes a production build against a TCP forwarder in front of the local
// Supabase (so SEC-4 can cut the app off from the database without stopping
// Supabase), serves it on TALK_ICS_PORT (default 4713, forwarder on the next
// port), loads the plan's test data into the LOCAL database, runs every
// automated test that needs a running app, then removes the test data.
// Local Supabase only. Never point it at the live site (see e2e/talk-ics-live.mjs for that).
import { chromium, webkit, devices } from "playwright";
import { execSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  check, db, eventCount, feedEvent, feedToken, fileAddress, fixtures, forwarder, http, instant, line, localEnv, people, portFree,
  prop, readLog, results, seed, signIn, startApp, talk, test, textProp, unfold, unseed, colourHelpers,
} from "./talk-ics-lib.mjs";

const PORT = Number(process.env.TALK_ICS_PORT ?? 4713);
const FWD = PORT + 1;
const MAILPIT = "http://127.0.0.1:55424";
const NOT_FOUND = "Talk not found.";
const JUL = talk("T-JUL");

// ---------------------------------------------------------------- set-up
for (const p of [PORT, FWD]) if (!(await portFree(p))) throw new Error(`port ${p} is busy: pick another with TALK_ICS_PORT`);
const { url: sbUrl } = localEnv();
const sbPort = Number(new URL(sbUrl).port);
const proxy = forwarder(FWD, sbPort);
await proxy.up();
let app;
let browsers = {};
const consoleLines = [];
const logFile = join(tmpdir(), `talk-ics-server-${Date.now()}.log`);
const stamp = Date.now();

try {
  console.log("building and starting the app (production build)…");
  app = await startApp({ port: PORT, supabaseUrl: `http://127.0.0.1:${FWD}`, logFile, build: `talk-ics-${stamp}` });
  const base = app.url;
  await seed();
  browsers = { chromium: await chromium.launch(), webkit: await webkit.launch() };
  const S = {};
  for (const k of Object.keys(fixtures.people)) S[k] = await signIn(k, base);

  // ------------------------------------------------------------ helpers
  const noTour = (c) =>
    c.addInitScript(() => {
      try {
        for (const r of ["organizer", "speaker"]) for (const v of ["v1", "v2"]) localStorage.setItem(`masjid-calendar:tour:${r}:${v}`, "done");
      } catch {}
    });
  async function ctx(engine, session, opts = {}) {
    const c = await browsers[engine].newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, ...opts });
    await noTour(c);
    if (session) await c.addCookies(session.cookies);
    c.on("console", (m) => consoleLines.push(m.text()));
    c.on("page", (p) => p.on("console", (m) => consoleLines.push(m.text())));
    return c;
  }
  const control = (page) => page.getByRole("link", { name: "Add to calendar", exact: true });
  const anyControl = (page) => page.getByText("Add to calendar");
  async function open(page, talkId) {
    await page.goto(`${base}/talks/${talkId}`);
    await page.locator("h1").first().waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(300);
  }
  /** Runs `action`, and returns the download it started (null if none within `wait` ms). */
  async function download(page, action, wait = 6000) {
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: wait }).catch(() => null), action()]);
    return dl;
  }
  const readDownload = async (dl) => readFileSync(await dl.path(), "utf8");
  const focused = (page, loc) => loc.evaluate((el) => el === document.activeElement);
  // Keyboard focus for a measurement: Tab in Chromium, Option+Tab in WebKit (amended plan).
  async function keyboardFocus(page, loc) {
    const key = page.context().browser().browserType().name() === "webkit" ? "Alt+Tab" : "Tab";
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press(key);
      if (await focused(page, loc)) return key;
    }
    return null;
  }
  const twelve = (hm) => {
    const [h, m] = hm.split(":").map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  };
  const jul = await fileAddress(base, JUL.id, S.O);
  const addressFor = (t) => (jul ? jul.replace(JUL.id, t.id) : null);
  const get = (t, who, extra = {}) => http(addressFor(t) ?? `${base}/talks/${t.id}/event.ics`, { session: who ? S[who] : undefined, ...extra });
  const isNotFound = (r) => r.status === 404 && r.text === NOT_FOUND;
  const isSignInRedirect = (r) => [301, 302, 303, 307, 308].includes(r.status) && new URL(r.location ?? "/", base).pathname === "/login";
  const leaks = (text) => [JUL.title, "Yusuf Ahmed", "Masjid Al-Noor", "BEGIN:VCALENDAR"].filter((s) => text.includes(s));

  // ====================================================== AC-R1-1
  await test("AC-R1-1", async () => {
    const c = {};
    for (const who of ["O", "S", "S2", "U"]) c[who] = await ctx("chromium", S[who]);
    const rows = [
      ["O", "T-JUL"], ["O", "T-PAST"], ["S", "T-JUL"], ["S", "T-PAST"], ["S2", "T-JUL"],
    ];
    for (const [who, key] of rows) {
      const page = await c[who].newPage();
      await open(page, talk(key).id);
      const n = await control(page).count();
      const all = await anyControl(page).count();
      const text = n === 1 ? (await control(page).innerText()).trim() : null;
      check(`AC-R1-1 ${who} sees exactly 1 control named "Add to calendar" on ${key}`, n === 1 && all === 1 && text === "Add to calendar", `links=${n} texts=${all}`);
      if (key === "T-JUL" && who === "O") {
        const pos = await page.evaluate(() => {
          const h1 = document.querySelector("article h1") ?? document.querySelector("h1");
          const a = [...document.querySelectorAll("a,button")].find((e) => e.textContent.trim() === "Add to calendar");
          const hr = h1.getBoundingClientRect(), ar = a.getBoundingClientRect();
          const between = [...document.querySelectorAll("article *")].filter((e) => {
            if (e === h1 || e === a || e.contains(a) || a.contains(e) || e.contains(h1) || h1.contains(e)) return false;
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.top >= hr.bottom - 0.5 && r.bottom <= ar.top + 0.5;
          });
          return { below: ar.top >= hr.bottom - 0.5, between: between.length };
        });
        check("AC-R1-1 the control sits directly under the title (nothing between)", pos.below && pos.between === 0, JSON.stringify(pos));
      }
      await page.close();
    }
    for (const [who, key] of [["O", "T-CANCEL"], ["S", "T-CANCEL"], ["U", "T-JUL"]]) {
      const page = await c[who].newPage();
      await open(page, talk(key).id);
      const n = (await anyControl(page).count()) + (await page.getByRole("link", { name: "Add to calendar" }).count()) + (await page.getByRole("button", { name: "Add to calendar" }).count());
      check(`AC-R1-1 ${who} sees 0 controls on ${key}`, n === 0, `found ${n}`);
      await page.close();
    }
    for (const x of Object.values(c)) await x.close();
  });

  // ====================================================== AC-R1-2
  await test("AC-R1-2", async () => {
    const urls = {};
    for (const engine of ["chromium", "webkit"]) {
      const c = await ctx(engine, S.O);
      const page = await c.newPage();
      let count = 0;
      page.on("download", () => count++);
      await open(page, JUL.id);
      const here = page.url();
      // (a) click
      let dl = await download(page, () => control(page).click());
      check(`AC-R1-2 ${engine}: click gives 1 .ics download, page stays`, !!dl && dl.suggestedFilename().endsWith(".ics") && page.url() === here && c.pages().length === 1, dl?.suggestedFilename());
      if (dl) urls[`${engine}-click`] = dl.url();
      // (b) keyboard: Tab in Chromium; Option+Tab in WebKit (Safari's Tab reaches only form fields; amended plan)
      await open(page, JUL.id);
      const fwd = engine === "webkit" ? "Alt+Tab" : "Tab";
      const back = engine === "webkit" ? "Alt+Shift+Tab" : "Shift+Tab";
      let reached = false;
      for (let i = 0; i < 80 && !reached; i++) {
        await page.keyboard.press(fwd);
        reached = await focused(page, control(page));
      }
      dl = await download(page, () => page.keyboard.press("Enter"));
      check(`AC-R1-2 ${engine}: ${fwd} to the control, Enter gives 1 .ics download, page stays`, reached && !!dl && dl.suggestedFilename().endsWith(".ics") && page.url() === here && c.pages().length === 1, `reached=${reached}`);
      await page.keyboard.press(fwd);
      const left = !(await focused(page, control(page)));
      await page.keyboard.press(back);
      const returned = await focused(page, control(page));
      check(`AC-R1-2 ${engine}: focus leaves on ${fwd} and returns on ${back} (no trap)`, left && returned, `left=${left} back=${returned}`);
      // (c) pointer cancel
      await open(page, JUL.id);
      const before = count;
      const box = await control(page).boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 100, box.y + box.height / 2 + 100, { steps: 5 });
      await page.mouse.up();
      await page.waitForTimeout(1500);
      check(`AC-R1-2 ${engine}: press, move 100 px off and release gives 0 downloads`, count === before && page.url() === here, `downloads=${count - before}`);
      await c.close();
    }
    // iPhone tap
    {
      const c = await ctx("webkit", S.O, { ...devices["iPhone 14"] });
      const page = await c.newPage();
      await open(page, JUL.id);
      const here = page.url();
      const dl = await download(page, () => control(page).tap());
      check("AC-R1-2 iPhone profile: tap gives 1 .ics download, page stays", !!dl && dl.suggestedFilename().endsWith(".ics") && page.url() === here && c.pages().length === 1, dl?.suggestedFilename());
      if (dl) urls["iphone-tap"] = dl.url();
      await c.close();
    }
    // The address, as O and as S
    const cs = await ctx("chromium", S.S);
    const page = await cs.newPage();
    await open(page, JUL.id);
    const dl = await download(page, () => control(page).click());
    if (dl) urls["S-click"] = dl.url();
    await cs.close();
    const all = Object.values(urls);
    check("AC-R1-2 the address contains the talk's id", all.length >= 4 && all.every((u) => u.includes(JUL.id)), all[0]);
    check("AC-R1-2 O's and S's addresses are the same string", urls["chromium-click"] === urls["S-click"], `${urls["chromium-click"]} | ${urls["S-click"]}`);
    const secrets = [];
    for (const who of ["O", "S"]) {
      const s = S[who];
      secrets.push(s.email, s.userId, await feedToken(s), ...s.cookies.map((c) => c.value));
    }
    const hit = all.filter((u) => secrets.some((v) => v && [v, encodeURIComponent(v)].some((x) => u.includes(x))));
    check("AC-R1-2 the address holds no email, feed token, user id or cookie value", hit.length === 0 && all.every((u) => !/token=|@/.test(u)), hit[0]);
  });

  // ====================================================== AC-R1-4
  await test("AC-R1-4", async () => {
    check("AC-R1-4 the control's address is found from the page", !!jul, String(jul));
    const keys = ["T-JUL", "T-TBA", "T-MIN", "T-SPECIAL"];
    const o = {}, s = {};
    for (const k of keys) o[k] = await get(talk(k), "O");
    const tokenO = await feedToken(S.O);
    const feed = await http(`${base}/api/ical?token=${tokenO}`);
    const host = new URL(base).host;
    for (const k of keys) {
      const r = o[k];
      const ct = r.headers.get("content-type") ?? "";
      check(`AC-R1-4 ${k}: 200, text/calendar, no-store`, r.status === 200 && /^text\/calendar(;\s*charset=utf-8)?$/i.test(ct) && /no-store/.test(r.headers.get("cache-control") ?? ""), `${r.status} ${ct} ${r.headers.get("cache-control")}`);
      const fe = feedEvent(feed.text, `${talk(k).id}@${host}`);
      const mine = unfold(r.text).split("\r\n");
      for (const name of ["SUMMARY", "LOCATION", "DESCRIPTION"]) {
        check(`AC-R1-4 ${k}: ${name} equals the feed's character for character`, !!fe && line(mine, name) === line(fe, name) && (!!line(fe, name) || !line(mine, name)), fe ? "" : "talk not in feed");
      }
    }
    check("AC-R1-4 the address is http(s), not webcal", /^https?:\/\//.test(jul ?? "") && !/webcal/i.test(o["T-JUL"].text));
    {
      // AC-R1-3's own values for T-JUL (not derived from the feed): exactly 1 event, exactly these 4 notes lines.
      const raw = o["T-JUL"].text;
      const lines = textProp(raw, "DESCRIPTION").split("\n").filter((l) => l.trim() !== "");
      const urlLines = lines.filter((l) => /^https?:\/\//.test(l));
      const others = lines.filter((l) => !/^https?:\/\//.test(l)).sort();
      check("AC-R1-4 T-JUL: exactly 1 BEGIN:VEVENT and 1 END:VEVENT", eventCount(raw) === 1 && raw.split("\r\n").filter((l) => l === "END:VEVENT").length === 1);
      check("AC-R1-4 T-JUL: notes are exactly Sabr, Part of Ramadan Nights, Bring a notebook and the talk's address", lines.length === 4 && JSON.stringify(others) === JSON.stringify(["Bring a notebook", "Part of Ramadan Nights", "Sabr"]) && urlLines.length === 1 && urlLines[0].includes(JUL.id), JSON.stringify(lines));
      check("AC-R1-4 T-JUL: title, location and instants are the plan's", textProp(raw, "SUMMARY") === "Patience in Hardship — Yusuf Ahmed" && textProp(raw, "LOCATION") === "Masjid Al-Noor, 123 Main St, Springfield" && instant(prop(raw, "DTSTART")) === JUL.startUtc && instant(prop(raw, "DTEND")) === JUL.endUtc);
    }
    // The address line from the notes opens the same talk.
    const addr = textProp(o["T-JUL"].text, "DESCRIPTION").split("\n").find((l) => /^https?:\/\//.test(l));
    const toPage = addr && (await http(new URL(addr).pathname.startsWith("/") ? `${base}${new URL(addr).pathname}` : addr, { session: S.O }));
    check("AC-R1-4 the address line in the notes opens the talk page (200, shows the title)", toPage?.status === 200 && toPage.text.includes("Patience in Hardship"), `${addr} ${toPage?.status}`);
    // S gets the same file.
    s["T-JUL"] = await get(JUL, "S");
    const strip = (t) => t.split("\r\n").filter((l) => !/^(DTSTAMP|UID)/.test(l)).join("\r\n");
    check("AC-R1-4 O's and S's files are identical apart from DTSTAMP and UID", s["T-JUL"].status === 200 && strip(s["T-JUL"].text) === strip(o["T-JUL"].text));
    const secrets = [];
    for (const who of ["O", "S"]) secrets.push(S[who].email, S[who].userId, await feedToken(S[who]));
    const bodies = [...Object.values(o), s["T-JUL"]].map((r) => r.text);
    check("AC-R1-4 no file holds an email, feed token, user id or availability", bodies.every((b) => secrets.every((v) => !b.includes(v)) && !/availab/i.test(b)));
  });

  // ====================================================== AC-R1-5
  await test("AC-R1-5", async () => {
    const zones = ["America/New_York", "America/Los_Angeles", "Asia/Dubai"];
    for (const tz of zones) {
      const c = await ctx("chromium", S.O, { timezoneId: tz });
      const page = await c.newPage();
      for (const key of ["T-JUL", "T-JAN", "T-PAST"]) {
        const t = talk(key);
        await open(page, t.id);
        const when = await page.locator('dt:text-is("When")').locator("..").innerText();
        const [d1, h1] = t.local.start.split(" ");
        const h2 = t.local.end.split(" ")[1];
        const dateText = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" }).format(new Date(`${d1}T12:00:00Z`));
        check(`AC-R1-5 ${tz} ${key}: the page shows ${twelve(h1)} – ${twelve(h2)} on ${d1}`, when.includes(`${twelve(h1)} – ${twelve(h2)}`) && when.includes(dateText), when.replace(/\s+/g, " "));
        const dl = await download(page, () => control(page).click());
        const ics = dl ? await readDownload(dl) : "";
        check(`AC-R1-5 ${tz} ${key}: the file is ${t.startUtc} to ${t.endUtc} UTC`, instant(prop(ics, "DTSTART")) === t.startUtc && instant(prop(ics, "DTEND")) === t.endUtc, `${prop(ics, "DTSTART")} ${prop(ics, "DTEND")}`);
      }
      await c.close();
    }
  });

  // ====================================================== AC-R2-2
  await test("AC-R2-2", async () => {
    const talks = ["T-JUL", "T-PAST", "T-TBA", "T-JAN", "T-CANCEL", "T-DRAFT"];
    const visible = new Set(["T-JUL", "T-PAST", "T-TBA", "T-JAN"]);
    const notFoundBodies = new Set();
    let leaked = [];
    for (const who of ["O", "S", "S2", "U", null]) {
      for (const key of talks) {
        const r = await get(talk(key), who);
        const label = `AC-R2-2 ${who ?? "signed out"} → ${key}`;
        if (who && who !== "U") {
          const ok = visible.has(key) ? r.status === 200 && eventCount(r.text) === 1 : isNotFound(r);
          check(`${label}: ${visible.has(key) ? "200, 1 event" : "not found"}`, ok, `${r.status} ${r.text.slice(0, 40)}`);
        } else if (who === "U") {
          check(`${label}: not found`, isNotFound(r), `${r.status}`);
        } else {
          check(`${label}: sign-in page`, isSignInRedirect(r), `${r.status} ${r.location}`);
        }
        if (isNotFound(r)) notFoundBodies.add(r.text);
        if (r.status !== 200) leaked.push(...leaks(r.text));
      }
    }
    // Step 2: feed tokens do not unlock the file
    const tok = await feedToken(S.S);
    for (const [name, opts, suffix] of [["?token=", {}, `?token=${tok}`], ["x-feed-token header", { headers: { "x-feed-token": tok } }, ""]]) {
      const out = await http(`${addressFor(JUL)}${suffix}`, opts);
      check(`AC-R2-2 signed out with S's feed token (${name}): sign-in page`, isSignInRedirect(out), `${out.status}`);
      const asU = await http(`${addressFor(JUL)}${suffix}`, { ...opts, session: S.U });
      check(`AC-R2-2 U with S's feed token (${name}): not found`, isNotFound(asU), `${asU.status}`);
      for (const r of [out, asU]) if (r.status !== 200) leaked.push(...leaks(r.text));
    }
    check("AC-R2-2 no refused reply contains a test talk, speaker, masjid or calendar text", leaked.length === 0, leaked[0]);
    check("AC-R2-2 every not-found body is the same", notFoundBodies.size === 1 && [...notFoundBodies][0] === NOT_FOUND, [...notFoundBodies].join(" | "));
  });

  // ====================================================== AC-R2-3
  await test("AC-R2-3", async () => {
    const who = ["O-REVOKE", "S-DEACT", "S-UNLINK", "O"];
    const before = {};
    for (const w of who) before[w] = await get(JUL, w);
    check("AC-R2-3 before the changes all four get 200", who.every((w) => before[w].status === 200), who.map((w) => before[w].status).join(","));
    const d = db();
    try {
      await d.from("organizers").delete().eq("user_id", people["O-REVOKE"].userId);
      await d.from("speakers").update({ active: false }).eq("id", fixtures.speakers.bilal.id);
      await d.from("speakers").update({ email: "qa-other@masjid.test" }).eq("id", fixtures.speakers.hamza.id);
      const after = {};
      for (const w of who) after[w] = await get(JUL, w);
      for (const w of ["O-REVOKE", "S-DEACT", "S-UNLINK"]) check(`AC-R2-3 ${w} gets the not-found reply on the next request`, isNotFound(after[w]), `${after[w].status} ${after[w].text.slice(0, 30)}`);
      check("AC-R2-3 O still gets 200 with the title", after.O.status === 200 && textProp(after.O.text, "SUMMARY") === "Patience in Hardship — Yusuf Ahmed");
    } finally {
      await d.from("organizers").upsert({ user_id: people["O-REVOKE"].userId, email: people["O-REVOKE"].email, role: "organizer" });
      await d.from("speakers").update({ active: true }).eq("id", fixtures.speakers.bilal.id);
      await d.from("speakers").update({ email: fixtures.speakers.hamza.email }).eq("id", fixtures.speakers.hamza.id);
      await d.from("speakers").update({ user_id: people["S-UNLINK"].userId }).eq("id", fixtures.speakers.hamza.id);
    }
  });

  // ====================================================== AC-R2-4
  await test("AC-R2-4", async () => {
    const swap = (id) => jul.replace(JUL.id, id);
    const ids = [
      ["valid format, no such talk", "7a1c0000-0000-4000-8000-0000000000ff"], ["abc", "abc"], ["12345", "12345"], ["empty id", ""], ["%20", "%20"],
      ["quote-or", encodeURIComponent("' OR '1'='1")], ["id then sql comment", `${JUL.id}${encodeURIComponent("' --")}`], ["%00", "%00"],
      ["path traversal", "..%2F..%2Fetc%2Fpasswd"], ["script tag", encodeURIComponent("<script>alert(1)</script>")], ["2000 × a", "a".repeat(2000)],
    ];
    const bad = /BEGIN:VCALENDAR|<script>alert|PGRST|postgres|supabase|at .*\(.*:\d+:\d+\)|Error:/i;
    for (const [name, id] of ids) {
      let r = await http(swap(id), { session: S.O });
      if (name === "empty id") {
        // Amended plan: a 308 (the framework collapses the double slash) then a 404, no talk details at any step.
        const first = r;
        r = r.status === 308 ? await http(new URL(r.location, base).toString(), { session: S.O }) : r;
        const ok308 = first.status === 308 && r.status === 404 && !bad.test(first.text + r.text) && !leaks(first.text + r.text).length;
        check("AC-R2-4 empty id: 308 then 404, no talk details at any step", ok308 || isNotFound(first), `${first.status} -> ${r.status}`);
        continue;
      }
      const ok = (isNotFound(r) || (name === "2000 × a" && r.status === 414)) && !bad.test(r.text);
      check(`AC-R2-4 ${name}: not found, nothing internal`, ok, `${r.status} ${r.text.slice(0, 50)}`);
    }
    const up = await http(swap(JUL.id.toUpperCase()), { session: S.O });
    const same = up.status === 200 && textProp(up.text, "SUMMARY").startsWith("Patience in Hardship");
    check("AC-R2-4 upper-case id: T-JUL's file or not found, never another talk or a 5xx", same || isNotFound(up), `${up.status}`);
  });

  // ====================================================== SEC-1
  await test("SEC-1", async () => {
    const first = await get(JUL, "O");
    const anon = await get(JUL, null);
    const asU = await get(JUL, "U");
    check("SEC-1 no cookies right after O's request: sign-in page, no file", isSignInRedirect(anon) && !anon.text.includes("BEGIN:VCALENDAR"));
    check("SEC-1 U right after O's request: not found, no file", isNotFound(asU));
    check("SEC-1 O's response has no-store and no Age header", /no-store/.test(first.headers.get("cache-control") ?? "") && first.headers.get("age") === null, `${first.headers.get("cache-control")} age=${first.headers.get("age")}`);
    const evil = await get(JUL, "O", { headers: { origin: "https://evil.example" } });
    const pre = await get(JUL, "O", { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "GET" } });
    for (const [name, r] of [["Origin request", evil], ["OPTIONS preflight", pre]]) {
      const ao = r.headers.get("access-control-allow-origin"), cr = r.headers.get("access-control-allow-credentials");
      check(`SEC-1 ${name}: no allow-origin for evil.example, no * with credentials`, ao !== "https://evil.example" && !(ao === "*" && cr === "true"), `${ao} ${cr}`);
    }
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) {
      const r = await get(JUL, "O", { method: m });
      check(`SEC-1 ${m}: not a 2xx calendar file`, !(r.status >= 200 && r.status < 300 && /text\/calendar/.test(r.headers.get("content-type") ?? "")), `${r.status}`);
    }
    const page = await http(`${base}/talks/${JUL.id}`, { session: S.O });
    check("SEC-1 the talk page is unchanged afterwards", page.status === 200 && page.text.includes("Patience in Hardship") && page.text.includes("Yusuf Ahmed") && page.text.includes("Masjid Al-Noor"));
  });

  // ====================================================== SEC-3
  await test("SEC-3", async () => {
    for (const k of ["T-INJECT", "T-LONG", "T-SLASH"]) {
      const r = await get(talk(k), "O");
      const cd = r.headers.get("content-disposition") ?? "";
      const name = /filename="([^"\\]*)"/.exec(cd)?.[1] ?? "";
      const raw = [...r.headers.entries()].filter(([n]) => n === "content-disposition").length;
      check(`SEC-3 ${k}: 200, one Content-Disposition, safe .ics file name, no qa cookie`, r.status === 200 && raw === 1 && name.endsWith(".ics") && Buffer.byteLength(name) <= 255 && !/[\r\n/\\"]/.test(name) && !/(^|,|;)\s*qa=/.test(r.headers.get("set-cookie") ?? ""), `${r.status} ${cd}`);
      if (k === "T-LONG") check("SEC-3 T-LONG: the title is the full 300 characters then the speaker", textProp(r.text, "SUMMARY") === `${talk(k).title} — Yusuf Ahmed` && talk(k).title.length === 300);
    }
    const page = await http(`${base}/talks/${JUL.id}`, { session: S.O });
    const file = await get(JUL, "O");
    for (const h of ["content-security-policy", "strict-transport-security", "x-content-type-options", "referrer-policy", "x-frame-options", "permissions-policy"]) {
      const onPage = page.headers.get(h);
      if (onPage !== null) check(`SEC-3 ${h} on the file equals the page's`, file.headers.get(h) === onPage, `${file.headers.get(h)} vs ${onPage}`);
    }
    check("SEC-3 the file response has no X-Powered-By", file.headers.get("x-powered-by") === null, String(file.headers.get("x-powered-by")));
  });

  // ====================================================== A11Y-1
  await test("A11Y-1", async () => {
    // The app has one colour scheme only: nothing sets the .dark class (no theme provider; checked in src/), so no dark run.
    const runs = [
      ["desktop 1280x800 Chromium", "chromium", {}, { minH: 24, minW: 24 }],
      ["phone 375x812 WebKit", "webkit", { ...devices["iPhone 14"], viewport: { width: 375, height: 812 } }, { minH: 44, minW: 24 }],
    ];
    for (const [label, engine, opts, min] of runs) {
      const c = await ctx(engine, S.O, opts);
      const page = await c.newPage();
      await open(page, JUL.id);
      await page.evaluate(colourHelpers);
      const loc = control(page);
      const box = await loc.boundingBox();
      check(`A11Y-1 ${label}: target at least ${min.minW}×${min.minH} CSS px`, box.width >= min.minW && box.height >= min.minH, `${box.width.toFixed(1)}×${box.height.toFixed(1)}`);
      const probe = () =>
        loc.evaluate((el) => {
          const cs = getComputedStyle(el);
          const bg = window.__bgOf(el);
          const own = window.__rgb(cs.backgroundColor);
          const eff = own[3] > 0 ? window.__over(own, bg) : bg;
          const fg = window.__rgb(cs.color);
          const text = window.__over(fg, eff);
          const border = window.__rgb(cs.borderTopColor);
          const around = window.__bgOf(el.parentElement);
          const icon = el.querySelector("svg");
          const ic = icon ? window.__over(window.__rgb(getComputedStyle(icon).color), eff) : null;
          const size = parseFloat(cs.fontSize), weight = parseInt(cs.fontWeight, 10);
          return {
            text: window.__ratio(text, eff), large: size >= 24 || (size >= 18.66 && weight >= 700),
            boundary: window.__ratio(window.__over(border, around), around), boundaryAlpha: border[3],
            icon: ic ? window.__ratio(ic, eff) : null, size, effBg: eff, anim: el.getAnimations().length,
          };
        });
      const rest = await probe();
      await loc.hover().catch(() => {});
      await page.waitForTimeout(600);
      const hover = engine === "chromium" ? await probe() : rest;
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
      const need = (p) => (p.large ? 3 : 4.5);
      check(`A11Y-1 ${label}: text contrast at rest and on hover`, rest.text >= need(rest) && hover.text >= need(hover), `rest ${rest.text.toFixed(2)}, hover ${hover.text.toFixed(2)}`);
      check(`A11Y-1 ${label}: icon contrast at least 3:1 (the outline is not measured, amended plan)`, rest.icon === null || rest.icon >= 3, `icon ${rest.icon?.toFixed(2)}`);
      // focus
      await page.evaluate(() => window.scrollTo(0, 0));
      const clip = { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 8), width: box.width + 16, height: box.height + 16 };
      await page.mouse.move(0, 0);
      await page.waitForTimeout(300);
      const unfocused = await page.screenshot({ clip });
      const how = await keyboardFocus(page, loc);
      await page.waitForTimeout(400);
      const focusedShot = await page.screenshot({ clip });
      const onFocus = await probe();
      check(`A11Y-1 ${label}: text and icon contrast with the control focused`, (await focused(page, loc)) && onFocus.text >= need(onFocus) && (onFocus.icon === null || onFocus.icon >= 3), `via ${how}, text ${onFocus.text.toFixed(2)}, icon ${onFocus.icon?.toFixed(2)}`);
      const focusProbe = await loc.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { border: window.__rgb(cs.borderTopColor), shadow: cs.boxShadow, outline: `${cs.outlineStyle} ${cs.outlineWidth}`, bg: window.__bgOf(el.parentElement) };
      });
      const differs = !unfocused.equals(focusedShot);
      const ringRatio = await page.evaluate(({ b, bg }) => window.__ratio(window.__over(b, bg), bg), { b: focusProbe.border, bg: focusProbe.bg });
      check(`A11Y-1 ${label}: the focus indicator is visible (the area changes) with at least 3:1 contrast`, differs && ringRatio >= 3, `via ${how}, differs=${differs} border-vs-around ${ringRatio.toFixed(2)} shadow=${focusProbe.shadow}`);
      // not covered, at the top and the bottom edge
      for (const edge of ["start", "end"]) {
        await loc.evaluate((el, block) => el.scrollIntoView({ block }), edge);
        await keyboardFocus(page, loc).catch(() => {});
        const visible = await loc.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const pts = [[0.5, 0.5], [0.2, 0.5], [0.8, 0.5], [0.5, 0.2], [0.5, 0.8]].map(([x, y]) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y));
          return pts.some((e) => e && (e === el || el.contains(e)));
        });
        check(`A11Y-1 ${label}: control not covered at the ${edge === "start" ? "top" : "bottom"} edge`, visible);
      }
      // no animation
      await page.waitForTimeout(500);
      const a0 = await loc.evaluate((el) => el.getAnimations().length);
      await loc.hover().catch(() => {});
      await page.waitForTimeout(700);
      const a1 = await loc.evaluate((el) => el.getAnimations().length);
      await download(page, () => loc.click({ force: true }));
      await page.waitForTimeout(1000);
      const a2 = await loc.evaluate((el) => el.getAnimations().length);
      check(`A11Y-1 ${label}: no animation after load, after hover, 1 s after activation`, a0 === 0 && a1 === 0 && a2 === 0, `${a0},${a1},${a2}`);
      await c.close();
    }
  });

  // ====================================================== A11Y-2
  await test("A11Y-2", async () => {
    const runs = [
      ["320×640", { viewport: { width: 320, height: 640 } }],
      ["200 % zoom at 1280×800 (640×400 CSS px at 2×)", { viewport: { width: 640, height: 400 }, deviceScaleFactor: 2 }],
    ];
    for (const [label, opts] of runs) {
      const c = await ctx("chromium", S.O, opts);
      const page = await c.newPage();
      await open(page, JUL.id);
      const loc = control(page);
      const r = await loc.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const clip = el.scrollWidth > el.clientWidth + 1 || [...el.querySelectorAll("*")].some((x) => x.getBoundingClientRect().right > b.right + 1);
        return { text: el.textContent.trim(), inside: b.left >= 0 && b.right <= innerWidth, clip, hscroll: document.documentElement.scrollWidth > innerWidth, ellipsis: getComputedStyle(el).textOverflow === "ellipsis" };
      });
      check(`A11Y-2 ${label}: full text visible, not clipped, no sideways scrolling`, r.text === "Add to calendar" && r.inside && !r.clip && !r.hscroll && !r.ellipsis, JSON.stringify(r));
      const dl = await download(page, () => loc.click());
      check(`A11Y-2 ${label}: activating gives 1 .ics download`, !!dl && dl.suggestedFilename().endsWith(".ics"));
      await c.close();
    }
  });

  // ====================================================== PERF-1
  await test("PERF-1", async () => {
    for (const [label, opts] of [["1280×800", {}], ["375×812", { viewport: { width: 375, height: 812 } }]]) {
      const c = await ctx("chromium", S.O, opts);
      await c.addInitScript(() => {
        window.__cls = 0;
        new PerformanceObserver((l) => {
          for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
        }).observe({ type: "layout-shift", buffered: true });
        const find = () => [...document.querySelectorAll("a")].find((a) => a.textContent.trim() === "Add to calendar");
        const tick = () => {
          const el = find();
          // Streaming first puts content in a hidden holder, so wait until it is really on screen.
          if (el && el.checkVisibility() && el.getBoundingClientRect().width > 0) {
            const r = el.getBoundingClientRect();
            window.__first = { x: r.left, y: r.top + scrollY };
          } else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      const page = await c.newPage();
      await page.goto(`${base}/talks/${JUL.id}`);
      await page.waitForTimeout(5000);
      const r = await page.evaluate(() => {
        const el = [...document.querySelectorAll("a")].find((a) => a.textContent.trim() === "Add to calendar");
        const b = el.getBoundingClientRect();
        return { cls: window.__cls, first: window.__first, last: { x: b.left, y: b.top + scrollY } };
      });
      const moved = r.first ? Math.hypot(r.first.x - r.last.x, r.first.y - r.last.y) : NaN;
      check(`PERF-1 ${label}: layout shift at most 0.1`, r.cls <= 0.1, `CLS ${r.cls.toFixed(4)}`);
      check(`PERF-1 ${label}: the control's corner moves 0 px`, moved === 0, `moved ${moved}`);
      await c.close();
    }
  });

  // ====================================================== ED-1
  await test("ED-1", async () => {
    const d = db();
    const c = await ctx("chromium", S["S-DEACT"]);
    const page = await c.newPage();
    let downloads = 0;
    page.on("download", () => downloads++);
    const plain = async () => ((await page.locator("body").innerText()).trim());
    try {
      // 1. cancelled meanwhile
      await open(page, JUL.id);
      await d.from("events").update({ status: "cancelled" }).eq("id", JUL.id);
      await control(page).click();
      await page.waitForLoadState("load");
      await page.waitForTimeout(500);
      check("ED-1 step 1: talk cancelled meanwhile: no file, the plain text 'Talk not found.'", downloads === 0 && (await plain()) === NOT_FOUND, `downloads=${downloads} body=${(await plain()).slice(0, 60)}`);
      await d.from("events").update({ status: "confirmed" }).eq("id", JUL.id);
      // 2. deactivated meanwhile
      await open(page, JUL.id);
      await d.from("speakers").update({ active: false }).eq("id", fixtures.speakers.bilal.id);
      await control(page).click();
      await page.waitForLoadState("load");
      await page.waitForTimeout(500);
      check("ED-1 step 2: speaker deactivated meanwhile: no file, the plain text 'Talk not found.'", downloads === 0 && (await plain()) === NOT_FOUND, `downloads=${downloads} body=${(await plain()).slice(0, 60)}`);
      await d.from("speakers").update({ active: true }).eq("id", fixtures.speakers.bilal.id);
      // 3. cookies cleared meanwhile
      await open(page, JUL.id);
      await c.clearCookies();
      await control(page).click();
      await page.waitForLoadState("load");
      await page.waitForTimeout(800);
      const body = await page.content();
      check("ED-1 step 3: cookies cleared meanwhile: no file, the sign-in page, no talk details", downloads === 0 && new URL(page.url()).pathname === "/login" && !/BEGIN:VCALENDAR|Patience in Hardship/.test(body), `downloads=${downloads} ${page.url()}`);
    } finally {
      await d.from("events").update({ status: "confirmed" }).eq("id", JUL.id);
      await d.from("speakers").update({ active: true }).eq("id", fixtures.speakers.bilal.id);
      await c.close();
    }
  });

  // ====================================================== SEC-4
  await test("SEC-4", async () => {
    await proxy.down(); // the app loses its database; the local Supabase itself keeps running
    try {
      const r = await http(addressFor(JUL), { session: S.O, redirect: "follow" });
      const banned = ["ECONNREFUSED", "postgres", "supabase", "PGRST", "fetch failed", "BEGIN:VCALENDAR", "Patience in Hardship", "Yusuf Ahmed", "Masjid Al-Noor"].filter((s) => r.text.toLowerCase().includes(s.toLowerCase()));
      const onLogin = new URL(r.url).pathname === "/login" && r.status === 200;
      check("SEC-4 database unreachable: the sign-in page or the not-found reply, not a 5xx", onLogin || isNotFound(r), `${r.status} ${r.url}`);
      check("SEC-4 database unreachable: no talk details, no internal details in the body", banned.length === 0 && !/ECONNREFUSED|stack|at .*:\d+:\d+/.test(r.text), banned.join(","));
    } finally {
      await proxy.up();
    }
    const again = await get(JUL, "O");
    check("SEC-4 after the database is back the file is served again", again.status === 200);
  });

  // ====================================================== SEC-7
  await test("SEC-7", async () => {
    const tokens = [await feedToken(S.O), await feedToken(S.S)];
    const { service } = localEnv();
    const diff = (path) => execSync(`git diff origin/main -- ${path}`, { encoding: "utf8" }).trim();
    const pkg = JSON.parse(execSync("git show origin/main:package.json", { encoding: "utf8" }));
    const now = JSON.parse(readFileSync("package.json", "utf8"));
    const sameDeps = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"].every((k) => JSON.stringify(pkg[k] ?? {}) === JSON.stringify(now[k] ?? {}));
    check("SEC-7 package.json: 0 dependency entries added or changed", sameDeps);
    check("SEC-7 the lockfile is identical to origin/main", diff("package-lock.json") === "");
    const hits = [];
    const walk = (dir) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(js|css|html|json|map|txt|rsc)$/.test(f)) {
          const t = readFileSync(p, "utf8");
          for (const needle of [service, "service_role", ...tokens]) if (needle && t.includes(needle)) hits.push(`${p}: ${needle === service ? "service key" : needle.slice(0, 12)}`);
        }
      }
    };
    walk(".next/static");
    check("SEC-7 no service key, 'service_role' or feed token in the files browsers receive", hits.length === 0, hits[0]);
  });

  // ====================================================== AC-R2-1 (signs O out everywhere, so it goes last among O's tests)
  await test("AC-R2-1", async () => {
    const c = await ctx("chromium", null);
    const page = await c.newPage();
    let downloads = 0;
    const requested = [];
    const bodies = [];
    page.on("download", () => downloads++);
    page.on("request", (r) => requested.push(r.url()));
    page.on("response", async (r) => {
      try {
        if (/text|json|calendar/.test(r.headers()["content-type"] ?? "")) bodies.push(await r.text());
      } catch {}
    });
    const fileAddr = addressFor(JUL);
    // 1
    await page.goto(fileAddr);
    await page.waitForLoadState("load");
    const u1 = new URL(page.url());
    const hasUrlParam = [...u1.searchParams.values()].some((v) => v.includes(JUL.id) || /^(https?:)?\/\//.test(v) || v.includes("event.ics"));
    check("AC-R2-1 step 1: signed out lands on the sign-in page, no download, no return target", u1.pathname === "/login" && downloads === 0 && !hasUrlParam, page.url());
    check("AC-R2-1 step 1: no response in the chain has talk details or a calendar", bodies.every((b) => !/Patience in Hardship|Yusuf Ahmed|Masjid Al-Noor|BEGIN:VCALENDAR/.test(b)));
    // 2
    await page.goto(`${fileAddr}?next=${encodeURIComponent("https://evil.example/")}&redirect=${encodeURIComponent("//evil.example")}&returnTo=${encodeURIComponent("https://evil.example")}`);
    await page.waitForLoadState("load");
    const u2 = new URL(page.url());
    check("AC-R2-1 step 2: with injected return targets, the sign-in address has none", u2.pathname === "/login" && ![...u2.searchParams.values()].some((v) => /evil|event\.ics/.test(v)), page.url());
    const since = new Date();
    await page.getByLabel("Email").fill(S.O.email);
    await page.getByRole("button", { name: /Email me a sign-in link/ }).click();
    await page.getByText("Check your email").waitFor({ timeout: 15000 });
    let link = null;
    for (let i = 0; i < 40 && !link; i++) {
      const found = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent("to:" + S.O.email)}`)).json();
      const m = found.messages?.find((x) => new Date(x.Created) >= since);
      if (m) {
        const full = await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json();
        link = /https?:\/\/[^\s"'<>)]+\/auth\/v1\/verify\?[^\s"'<>)]+/.exec(full.Text + " " + full.HTML)?.[0].replace(/&amp;/g, "&") ?? null;
      }
      if (!link) await sleep(500);
    }
    check("AC-R2-1 step 2: the magic link arrived in Mailpit", !!link);
    if (link) {
      // The link goes through Supabase, which returns to the app with a one-time code.
      const verify = await fetch(link, { redirect: "manual" });
      const code = new URL(verify.headers.get("location") ?? "http://x/").searchParams.get("code");
      check("AC-R2-1 step 2: Supabase returned a one-time code", !!code, String(verify.status));
      if (code) {
        await page.goto(`${base}/auth/callback?code=${code}`);
        await page.waitForLoadState("load");
      }
    }
    const after = new URL(page.url());
    check("AC-R2-1 step 2: after sign-in the browser is on the app, not on the file; 0 downloads; nothing sent to evil.example", after.origin === base && !after.pathname.endsWith("event.ics") && downloads === 0 && !requested.some((u) => { try { return new URL(u).hostname === "evil.example"; } catch { return false; } }), page.url());
    // 3
    await open(page, JUL.id);
    const dl = await download(page, () => control(page).click());
    check("AC-R2-1 step 3: on the talk page the control gives 1 .ics download", !!dl && dl.suggestedFilename().endsWith(".ics"));
    // 4
    const copied = await c.cookies();
    await page.goto(`${base}/admin`);
    await page.getByRole("button", { name: /^Sign out$/ }).first().click();
    await page.waitForLoadState("load");
    await page.waitForTimeout(800);
    await page.goto(fileAddr);
    await page.waitForLoadState("load");
    check("AC-R2-1 step 4: after signing out the file address gives the sign-in page, no download", new URL(page.url()).pathname === "/login" && !(await page.content()).includes("BEGIN:VCALENDAR"));
    // 5
    const header = copied.filter((k) => k.name.startsWith("sb-")).map((k) => `${k.name}=${k.value}`).join("; ");
    const old = await http(fileAddr, { headers: { cookie: header } });
    check("AC-R2-1 step 5: the copied cookies of the ended session give no file (sign-in page or not found)", !old.text.includes("BEGIN:VCALENDAR") && (isSignInRedirect(old) || isNotFound(old)), `${old.status} ${old.location ?? old.text.slice(0, 40)}`);
    await c.close();
  });

  // ====================================================== SEC-8
  await test("SEC-8", async () => {
    const log = readLog(logFile);
    const all = log + "\n" + consoleLines.join("\n");
    const secrets = [...Object.values(S).flatMap((s) => [s.email, ...s.cookies.map((k) => k.value)])];
    for (const who of ["O", "S"]) secrets.push(await feedToken(S[who]).catch(() => null));
    const found = secrets.filter((v) => v && all.includes(v));
    check("SEC-8 server output and browser console: no email, feed token or session cookie", found.length === 0, found[0]?.slice(0, 12));
    check("SEC-8 server output and browser console: no string starting with eyJ", !/eyJ[A-Za-z0-9_-]{5,}/.test(all));
  });
} catch (e) {
  check("run (crashed)", false, String(e?.stack ?? e).split("\n").slice(0, 4).join(" | "));
} finally {
  for (const b of Object.values(browsers)) await b.close().catch(() => {});
  await unseed().catch((e) => console.log("clean-up problem:", e.message));
  await app?.stop();
  await proxy.down().catch(() => {});
}

// ---------------------------------------------------------------- plan IDs
// REL-1 step 2: every automated plan ID starts at least one test name.
const planIds = [
  "AC-R1-1", "AC-R1-2", "AC-R1-3", "AC-R1-4", "AC-R1-5", "AC-R2-1", "AC-R2-2", "AC-R2-3", "AC-R2-4", "AC-R3-1", "AC-R3-2",
  "ED-1", "SEC-1", "SEC-2", "SEC-3", "SEC-4", "SEC-5", "SEC-6", "SEC-7", "SEC-8", "A11Y-1", "A11Y-2", "PERF-1", "REL-1", "REL-2", "REL-3", "REL-4",
];
if (process.env.TALK_ICS_ONLY) {
  console.log(`\n(only ${process.env.TALK_ICS_ONLY}) ${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
  process.exit(results.some((r) => !r.ok) ? 1 : 0);
}
const sources = ["src/lib/talk-ics.test.ts", "e2e/talk-ics.mjs", "e2e/talk-ics-release.mjs", "e2e/talk-ics-live.mjs"].filter(existsSync).map((f) => readFileSync(f, "utf8")).join("\n");
const missing = planIds.filter((id) => !new RegExp(`["'\`]${id}[ "'\`]`).test(sources));
check("REL-1 each of the 27 automated plan IDs starts at least one test name", missing.length === 0, `missing: ${missing.join(", ")}`);

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed (${results.length} checks)`);
process.exit(failed ? 1 : 0);
