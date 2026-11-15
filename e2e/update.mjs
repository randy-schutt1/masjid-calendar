// Proves an open copy of the app moves to a newly published build by itself
// (Workspace Principle 7): in WebKit on an iPhone profile, without closing the
// app, with one reload, never while something is typed, never a blank page.
//
//   node e2e/update.mjs            (builds and serves on port 3039; ~2 minutes)
//
// It rebuilds .next three times with different build names, restarting
// `next start` each time as a deployment would. Never point it at the live site.
import { webkit, devices } from "playwright";
import { execSync, spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const PORT = 3039;
const url = `http://localhost:${PORT}`;
let server;
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};

// The calendar is private, so the test signs in as a local test organizer the
// way a real one stays signed in: with the session cookies @supabase/ssr sets.
// Local Supabase only (it needs the service role key from .env.local).
async function signedInCookies() {
  process.loadEnvFile(".env.local");
  const { NEXT_PUBLIC_SUPABASE_URL: sbUrl, NEXT_PUBLIC_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service } = process.env;
  if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(sbUrl ?? "") || !service) throw new Error("needs the local Supabase from .env.local");
  const email = "e2e-organizer@masjid.test";
  const admin = createClient(sbUrl, service, { auth: { persistSession: false } });
  const created = await admin.auth.admin.createUser({ email, email_confirm: true });
  const user = created.data.user ?? (await admin.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === email);
  await admin.schema("masjid_calendar").from("organizers").upsert({ user_id: user.id, email, role: "organizer" });
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) throw link.error;
  const jar = [];
  const ssr = createServerClient(sbUrl, anon, { cookies: { getAll: () => [], setAll: (c) => jar.push(...c) } });
  const { error } = await ssr.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "magiclink" });
  if (error) throw error;
  return jar.map(({ name, value }) => ({ name, value, url }));
}

async function publish(build) {
  if (server) {
    server.kill("SIGTERM");
    await new Promise((r) => server.once("exit", r));
  }
  execSync("npx next build", { stdio: "pipe", env: { ...process.env, BUILD_ID: build } });
  server = spawn("npx", ["next", "start", "-p", String(PORT)], { stdio: "pipe", env: { ...process.env, BUILD_ID: build } });
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(`${url}/version.json`);
      if (res.ok && (await res.json()).build === build) return;
    } catch {}
    await sleep(200);
  }
  throw new Error(`server for ${build} did not come up`);
}

const browser = await webkit.launch();
const context = await browser.newContext({ ...devices["iPhone 14"] });
await context.addCookies(await signedInCookies());
const page = await context.newPage();
const runningBuild = () => page.locator('meta[name="app-build"]').getAttribute("content").catch(() => null);
const mark = () => page.evaluate(() => { window.sameLoad = true; });
const sameLoad = () => page.evaluate(() => window.sameLoad === true).catch(() => false);
const heading = () => page.locator("h1").first().textContent({ timeout: 8000 }).catch(() => null);
// What iOS does when a Home Screen app comes back from behind another app.
const toFront = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))).catch(() => {});
const until = async (test, ms = 10000) => {
  for (const end = Date.now() + ms; Date.now() < end; ) {
    if (await test()) return true;
    await sleep(200);
  }
  return false;
};

try {
  const stamp = Date.now();
  const [one, two, three] = ["one", "two", "three"].map((n) => `e2e-${n}-${stamp}`);

  await publish(one);
  await page.goto(url);
  await mark();
  check("first visit shows the app on the published build", (await heading()) !== null && (await runningBuild()) === one, await runningBuild());
  check("nothing of the app is kept on the device", await page.evaluate(async () => (await navigator.serviceWorker?.getRegistrations?.() ?? []).length === 0 && (await caches.keys()).length === 0));
  await toFront();
  await sleep(1500);
  check("brought to the front with nothing new: no reload", await sameLoad());

  await publish(two);
  await sleep(1000);
  check("a new build is published while the app is open: nothing changes by itself", (await sameLoad()) && (await runningBuild()) === one);
  await toFront();
  check("brought to the front: the new build takes over", await until(async () => (await runningBuild()) === two), await runningBuild());
  check("it reloaded once and is not blank", !(await sameLoad()) && (await heading()) !== null);
  await mark();
  await toFront();
  await sleep(1500);
  check("brought to the front again: no second reload", await sameLoad());

  // Something typed into a form must never be thrown away.
  await page.goto(`${url}/login`);
  await page.fill('input[name="email"]', "half-typed@");
  await mark();
  await publish(three);
  await toFront();
  await sleep(3000);
  check("with something typed into a form: no reload", (await sameLoad()) && (await page.inputValue('input[name="email"]')) === "half-typed@");
  await page.getByRole("link", { name: "Upcoming" }).click();
  await page.waitForURL(`${url}/`);
  await toFront();
  check("once the form is left: the new build takes over", await until(async () => (await runningBuild()) === three), await runningBuild());
  check("and the page is not blank", (await heading()) !== null);
} catch (e) {
  failed++;
  console.log("FAIL  ", e.message);
} finally {
  await browser.close();
  server?.kill("SIGTERM");
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
