// Proves the LIVE site reaches an open copy by itself (Workspace Principle 7):
// opens the production URL in WebKit (iPhone profile), publishes a new
// production deployment with the Vercel CLI, brings the page to the front and
// checks it moved to the new build with one reload and is not blank.
//
//   node e2e/update-live.mjs https://masjid-calendar.vercel.app
//
// It really deploys to production (same code, new deployment id).
import { webkit, devices } from "playwright";
import { execSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const url = process.argv[2] ?? "https://masjid-calendar.vercel.app";
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const published = async () => (await (await fetch(`${url}/version.json`, { cache: "no-store" })).json()).build;

const browser = await webkit.launch();
const page = await (await browser.newContext({ ...devices["iPhone 14"] })).newPage();
const running = () => page.locator('meta[name="app-build"]').getAttribute("content").catch(() => null);
const sameLoad = () => page.evaluate(() => window.sameLoad === true).catch(() => false);
const toFront = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))).catch(() => {});
try {
  await page.goto(url);
  const before = await running();
  check("live page runs the published build", before === (await published()), before);
  check("nothing of the app is kept on the device", await page.evaluate(async () => (await navigator.serviceWorker?.getRegistrations?.() ?? []).length === 0 && (await caches.keys()).length === 0));
  await page.evaluate(() => { window.sameLoad = true; });

  console.log("…deploying a new production build");
  execSync("vercel deploy --prod --yes", { stdio: "pipe" });
  let next = before;
  for (let i = 0; i < 60 && next === before; i++) { await sleep(2000); next = await published(); }
  check("a new build is published", next !== before, next);
  check("the open page has not changed by itself", (await sameLoad()) && (await running()) === before);

  await toFront();
  let now = before;
  for (let i = 0; i < 50 && now !== next; i++) { await sleep(300); now = await running(); }
  check("brought to the front: the new build takes over", now === next, now);
  check("it reloaded and the page is not blank", !(await sameLoad()) && !!(await page.locator("h1").first().textContent({ timeout: 8000 }).catch(() => null)));
} catch (e) {
  failed++;
  console.log("FAIL  ", e.message);
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
