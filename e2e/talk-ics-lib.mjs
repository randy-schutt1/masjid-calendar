// Shared helpers for the "Add to calendar" tests (e2e/talk-ics.mjs).
// Local Supabase only: everything here uses the service role key from
// .env.local and refuses to run against anything but 127.0.0.1 / localhost.
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { spawn, execSync } from "node:child_process";
import { createWriteStream, readFileSync } from "node:fs";
import net from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import fixtures from "./fixtures/talk-ics.json" with { type: "json" };

export { fixtures };
export const talk = (key) => fixtures.talks.find((t) => t.key === key);

// ---------------------------------------------------------------- reporting
export const results = [];
export function check(name, ok, detail = "") {
  results.push({ name, ok: !!ok });
  const d = String(detail).replace(/\s+/g, " ").slice(0, 300);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${d ? "  — " + d : ""}`);
  return !!ok;
}
/** Run one plan test; a crash counts as a failure of that test, not of the whole run. */
export async function test(id, fn) {
  const only = process.env.TALK_ICS_ONLY?.split(",");
  if (only && !only.includes(id)) return;
  const before = results.length;
  try {
    await fn();
  } catch (e) {
    check(`${id} (crashed)`, false, String(e?.stack ?? e).split("\n").slice(0, 3).join(" | "));
  }
  if (results.length === before) check(`${id} (no checks ran)`, false);
}

// -------------------------------------------------------------- local config
export function localEnv() {
  process.loadEnvFile(".env.local");
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service } = process.env;
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url ?? "") || !service) throw new Error("needs the local Supabase from .env.local");
  return { url, anon, service };
}

let _admin;
export function admin() {
  if (!_admin) {
    const { url, service } = localEnv();
    _admin = createClient(url, service, { auth: { persistSession: false } });
  }
  return _admin;
}
export const db = () => admin().schema("masjid_calendar");

// ------------------------------------------------------------------ fixtures

async function must(p, what) {
  const { error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
}

export async function seed() {
  const d = db();
  await must(d.from("masjids").upsert(Object.values(fixtures.masjids).map((m) => ({ ...m, active: true }))), "masjids");
  await must(d.from("speakers").upsert(Object.values(fixtures.speakers).map((s) => ({ ...s, active: true, user_id: null }))), "speakers");
  await must(d.from("topics").upsert(Object.values(fixtures.topics)), "topics");
  await must(d.from("series").upsert(Object.values(fixtures.series)), "series");
  await must(
    d.from("events").upsert(
      fixtures.talks.map((t) => ({
        id: t.id,
        masjid_id: fixtures.masjids[t.masjid].id,
        speaker_id: t.speaker ? fixtures.speakers[t.speaker].id : null,
        topic_id: t.topic ? fixtures.topics[t.topic].id : null,
        series_id: t.series ? fixtures.series[t.series].id : null,
        title: t.title,
        starts_at: t.startUtc,
        ends_at: t.endUtc,
        status: t.status,
        notes: t.notes,
      })),
    ),
    "events",
  );
  // People: a sign-in for each; organizers get an organizers row, speakers are linked to their profile.
  for (const [key, p] of Object.entries(fixtures.people)) {
    const user = await ensureUser(p.email);
    people[key] = { ...p, key, userId: user.id };
    if (p.role) await must(d.from("organizers").upsert({ user_id: user.id, email: p.email, role: "organizer" }), `organizer ${key}`);
    if (p.speaker) await must(d.from("speakers").update({ user_id: user.id, active: true }).eq("id", fixtures.speakers[p.speaker].id), `link ${key}`);
  }
}

export const people = {};

async function ensureUser(email) {
  const a = admin();
  const created = await a.auth.admin.createUser({ email, email_confirm: true });
  if (created.data.user) return created.data.user;
  const all = await a.auth.admin.listUsers({ perPage: 1000 });
  const u = all.data.users.find((x) => x.email === email);
  if (!u) throw new Error(`could not create or find ${email}`);
  return u;
}

/** Removes everything seed() made, except the shared e2e organizer account. */
export async function unseed() {
  const d = db();
  const ids = (o) => Object.values(o).map((x) => x.id);
  await d.from("events").delete().in("id", fixtures.talks.map((t) => t.id));
  await d.from("series").delete().in("id", ids(fixtures.series));
  await d.from("topics").delete().in("id", ids(fixtures.topics));
  await d.from("speakers").delete().in("id", ids(fixtures.speakers));
  await d.from("masjids").delete().in("id", ids(fixtures.masjids));
  for (const [key, p] of Object.entries(fixtures.people)) {
    if (p.email === "e2e-organizer@masjid.test") continue;
    const u = people[key];
    if (u) {
      await d.from("organizers").delete().eq("user_id", u.userId);
      await admin().auth.admin.deleteUser(u.userId);
    }
  }
}

// ---------------------------------------------------------------- sessions
/**
 * A real sign-in for one test person (the same cookies @supabase/ssr sets).
 * Returns the cookies for a browser, a Cookie header for fetch, the access
 * token and the user id.
 */
export async function signIn(key, baseUrl) {
  const { url, anon } = localEnv();
  const p = people[key];
  const link = await admin().auth.admin.generateLink({ type: "magiclink", email: p.email });
  if (link.error) throw link.error;
  const jar = [];
  const ssr = createServerClient(url, anon, { cookies: { getAll: () => [], setAll: (c) => jar.push(...c) } });
  const { data, error } = await ssr.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "magiclink" });
  if (error) throw error;
  const named = new Map(jar.map(({ name, value }) => [name, value]));
  return {
    key,
    email: p.email,
    userId: p.userId,
    accessToken: data.session.access_token,
    cookies: [...named].map(([name, value]) => ({ name, value, url: baseUrl })),
    header: [...named].map(([n, v]) => `${n}=${v}`).join("; "),
  };
}

/** A person's private feed token (what /subscribe shows), read as that person. */
export async function feedToken(session) {
  const { url, anon } = localEnv();
  const as = createClient(url, anon, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${session.accessToken}` } } });
  const { data, error } = await as.schema("masjid_calendar").rpc("my_feed_token");
  if (error) throw error;
  return data;
}

// -------------------------------------------------------------------- http
/** One request, never following redirects; headers and body as plain values. */
export async function http(url, { session, headers = {}, method = "GET", redirect = "manual" } = {}) {
  const h = { ...headers };
  if (session?.header) h.cookie = session.header;
  const res = await fetch(url, { method, headers: h, redirect });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, location: res.headers.get("location"), url: res.url };
}

/** The address behind the "Add to calendar" control on a talk page, read from the page's own markup. */
export async function fileAddress(base, talkId, session) {
  const page = await http(`${base}/talks/${talkId}`, { session });
  for (const m of page.text.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
    if (!/Add to calendar/.test(m[2].replace(/<[^>]+>/g, ""))) continue;
    const href = /href="([^"]*)"/.exec(m[1])?.[1];
    if (href) return new URL(href.replace(/&amp;/g, "&"), base).toString();
  }
  return null;
}

// ------------------------------------------------------------ calendar text
export const unfold = (ics) => ics.replace(/\r\n[ \t]/g, "");
export const unescapeText = (v) => v.replace(/\\([\\;,nN])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
export function prop(ics, name) {
  const line = unfold(ics).split("\r\n").find((l) => l.startsWith(name + ":") || l.startsWith(name + ";"));
  return line ? line.slice(line.indexOf(":") + 1) : undefined;
}
export const textProp = (ics, name) => unescapeText(prop(ics, name) ?? "");
export const instant = (v) => {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(v ?? "");
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.000Z` : null;
};
export const eventCount = (ics) => ics.split("\r\n").filter((l) => l === "BEGIN:VEVENT").length;
/** The VEVENT of a feed with the given UID, as unfolded lines. */
export function feedEvent(feed, uid) {
  const lines = unfold(feed).split("\r\n");
  const at = lines.indexOf(`UID:${uid}`);
  if (at < 0) return null;
  const start = lines.lastIndexOf("BEGIN:VEVENT", at);
  return lines.slice(start, lines.indexOf("END:VEVENT", at) + 1);
}
export const line = (lines, name) => lines?.find((l) => l.startsWith(name + ":"));

// ------------------------------------------------------------- app + proxy
export const portFree = (port) =>
  new Promise((res) => {
    const s = net.createServer();
    s.once("error", () => res(false));
    s.once("listening", () => s.close(() => res(true)));
    s.listen(port, "127.0.0.1");
  });

/** A TCP forwarder in front of the local Supabase API, so a test can cut the app off from the database without stopping Supabase. */
export function forwarder(listenPort, targetPort) {
  const sockets = new Set();
  let server;
  const track = (s) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
  };
  return {
    up: () =>
      new Promise((resolve) => {
        server = net.createServer((client) => {
          const target = net.connect(targetPort, "127.0.0.1");
          track(client);
          track(target);
          client.on("error", () => target.destroy());
          target.on("error", () => client.destroy());
          client.pipe(target);
          target.pipe(client);
        });
        server.listen(listenPort, "127.0.0.1", resolve);
      }),
    down: () =>
      new Promise((resolve) => {
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      }),
  };
}

/**
 * Builds the app (a production build, as on Vercel) pointing at `supabaseUrl`
 * and serves it. Server output goes to `logFile` (SEC-8 reads it).
 */
export async function startApp({ port, supabaseUrl, logFile, build }) {
  const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: supabaseUrl, BUILD_ID: build };
  execSync("npx next build", { stdio: "pipe", env, maxBuffer: 1 << 28 });
  const log = createWriteStream(logFile);
  const child = spawn("npx", ["next", "start", "-p", String(port), "-H", "127.0.0.1"], { env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });
  // "localhost", because that is the host name Next builds its own addresses from.
  const url = `http://localhost:${port}`;
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`${url}/version.json`);
      if (r.ok && (await r.json()).build === build) return { url, pid: child.pid, stop: () => stop(child) };
    } catch {}
    await sleep(200);
  }
  child.kill("SIGTERM");
  throw new Error("the app did not come up");
}

function stop(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null) return resolve();
    child.once("exit", () => resolve());
    child.kill("SIGTERM"); // only the process this run started
    setTimeout(resolve, 5000);
  });
}

export const readLog = (file) => readFileSync(file, "utf8");

// -------------------------------------------------------------- colour maths
/** Browser-side helpers (serialised into the page): colour to sRGB through a canvas, contrast ratio. */
export const colourHelpers = `
  window.__rgb = (css) => {
    const c = document.createElement("canvas"); c.width = c.height = 1;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.clearRect(0, 0, 1, 1); x.fillStyle = "#000"; x.fillStyle = css; x.fillRect(0, 0, 1, 1);
    const d = x.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255];
  };
  window.__lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  window.__ratio = (a, b) => { const [x, y] = [window.__lum(a), window.__lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  window.__over = (fg, bg) => [0, 1, 2].map((i) => Math.round(fg[i] * fg[3] + bg[i] * (1 - fg[3])));
  window.__bgOf = (el) => {
    let bg = [255, 255, 255];
    const chain = []; for (let e = el; e; e = e.parentElement) chain.push(e);
    for (const e of chain.reverse()) { const c = window.__rgb(getComputedStyle(e).backgroundColor); if (c[3] > 0) bg = window.__over(c, bg); }
    return bg;
  };
`;
