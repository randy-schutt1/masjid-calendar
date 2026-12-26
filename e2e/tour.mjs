// Proves the first-visit tour works for organizers and speakers, in WebKit on an
// iPhone profile and on a desktop window: it starts by itself once, every step
// highlights its element (going to the right page first) with the card fully on
// screen, it never comes back after Done, and the guide can start it again.
//
//   node e2e/tour.mjs [url]       (default http://localhost:3038 — run ./start.sh first)
//
// Local Supabase only (it signs in with the service role key). Never the live site.
import { webkit, devices } from "playwright";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { signedInCookies } from "./sign-in.mjs";
import { TOURS, tourSeenKey } from "../src/lib/tour.ts";

const url = process.argv[2] ?? "http://localhost:3038";
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};

const browser = await webkit.launch();

async function run(role, device, label) {
  const context = await browser.newContext(device);
  await context.addCookies(await signedInCookies(url, role));
  const page = await context.newPage();
  const dialog = page.getByRole("dialog");
  const steps = TOURS[role];
  try {
    await page.goto(role === "speaker" ? `${url}/me` : `${url}/admin`);
    await dialog.waitFor({ timeout: 15000 });
    check(`${label}: starts by itself on a first visit`, (await dialog.locator("h2").textContent()) === steps[0].title);

    let allFit = true, allLit = true, allPaths = true;
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      await page.waitForFunction((t) => document.querySelector('[role="dialog"] h2')?.textContent === t, step.title, { timeout: 15000 });
      if (step.path && new URL(page.url()).pathname !== step.path) {
        allPaths = false;
        console.log(`        step ${i} is on ${page.url()}, expected ${step.path}`);
      }
      // Let the scroll and the highlight settle: wait until the card stops moving.
      for (let last = "", n = 0; n < 40; n++) {
        const now = await page.evaluate(() => JSON.stringify(document.querySelector('[role="dialog"]')?.getBoundingClientRect()) + scrollY);
        if (now === last) break;
        last = now;
        await page.waitForTimeout(150);
      }
      const r = await page.evaluate((target) => {
        const card = document.querySelector('[role="dialog"]').getBoundingClientRect();
        const fits = card.left >= 0 && card.top >= 0 && card.right <= innerWidth && card.bottom <= innerHeight;
        if (!target) return { fits, lit: true };
        const el = [...document.querySelectorAll(`[data-tour="${target}"]`)].find((e) => e.getClientRects().length);
        const ring = document.querySelector("[data-tour-overlay] [aria-hidden]");
        if (!el || !ring) return { fits, lit: false, why: el ? "no highlight" : "element missing" };
        const a = el.getBoundingClientRect(), b = ring.getBoundingClientRect();
        // The highlight surrounds the element, and the element is on screen.
        const lit = b.left <= a.left + 1 && b.top <= a.top + 1 && b.right >= a.right - 1 && b.bottom >= a.bottom - 1 && a.bottom > 0 && a.top < innerHeight;
        return { fits, lit, why: lit ? "" : "highlight not around element" };
      }, step.target ?? null);
      if (!r.fits) {
        allFit = false;
        console.log(`        step ${i} “${step.title}”: card runs off screen`);
      }
      if (!r.lit) {
        allLit = false;
        console.log(`        step ${i} “${step.title}”: ${r.why}`);
      }
      if (i === 1) await page.screenshot({ path: join(tmpdir(), `tour-${role}-${label.includes("iPhone") ? "phone" : "desktop"}.png`) });
      await dialog.getByRole("button", { name: i === 0 ? "Show me around" : i === steps.length - 1 ? "Done" : "Next" }).click();
    }
    check(`${label}: each step goes to its page`, allPaths);
    check(`${label}: each step highlights its element`, allLit);
    check(`${label}: the card stays on screen at every step`, allFit);
    await page.waitForTimeout(300);
    check(`${label}: Done closes it and remembers`, (await dialog.count()) === 0 && (await page.evaluate((k) => localStorage.getItem(k), tourSeenKey(role))) === "done");

    await page.goto(role === "speaker" ? `${url}/me` : `${url}/admin`);
    await page.waitForTimeout(1500);
    check(`${label}: not shown again on the next visit`, (await dialog.count()) === 0);

    const account = await page.getByRole("link", { name: role === "speaker" ? "My account" : "Admin view" }).getAttribute("href");
    check(`${label}: the account button leads to the right page`, account === (role === "speaker" ? "/me" : "/admin"), account);

    await page.goto(`${url}/guide`);
    await page.getByRole("button", { name: "Take the tour" }).click();
    await dialog.waitFor({ timeout: 5000 });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    check(`${label}: the guide starts it again, and Esc ends it`, (await dialog.count()) === 0);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${label}: ${e.message.split("\n")[0]}`);
  } finally {
    await context.close();
  }
}

try {
  for (const role of ["organizer", "speaker"]) {
    await run(role, devices["iPhone 14"], `${role}, iPhone`);
    await run(role, { viewport: { width: 1280, height: 800 } }, `${role}, desktop`);
  }
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
