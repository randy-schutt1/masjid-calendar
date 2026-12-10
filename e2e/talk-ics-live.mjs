// REL-4: after the deploy, the live site, signed out. Read-only requests plus one
// signed-out WebKit visit; it deploys nothing and needs no sign-in.
//
//   node e2e/talk-ics-live.mjs <real-talk-id> [--expect-build=<production deployment id>] [url]
//
// Step 3 of REL-4 (`node e2e/update-live.mjs`) makes an extra production
// deployment, so run it yourself after this (release-engineer does).
import { webkit } from "playwright";

const args = process.argv.slice(2);
const expect = args.find((a) => a.startsWith("--expect-build="))?.split("=")[1];
const positional = args.filter((a) => !a.startsWith("--"));
const talkId = positional.find((a) => /^[0-9a-f-]{36}$/i.test(a));
const url = positional.find((a) => /^https?:/.test(a)) ?? "https://masjid-calendar.vercel.app";
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
if (!talkId) {
  console.log("usage: node e2e/talk-ics-live.mjs <real-talk-id> [--expect-build=<id>] [url]");
  process.exit(2);
}

const v = await (await fetch(`${url}/version.json`, { cache: "no-store" })).json();
check("REL-4 /version.json shows the new build id", !!v.build && (!expect || v.build === expect), `${v.build}${expect ? ` (expected ${expect})` : " (no --expect-build given: compare by hand)"}`);

const browser = await webkit.launch();
try {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${url}/login`);
  await page.waitForTimeout(5000);
  const kept = await page.evaluate(async () => ({ sw: (await navigator.serviceWorker?.getRegistrations?.() ?? []).length, caches: (await caches.keys()).length }));
  check("REL-4 no service worker and no Cache Storage on the live sign-in page", kept.sw === 0 && kept.caches === 0, JSON.stringify(kept));
  for (const id of ["7a1c0000-0000-4000-8000-0000000000ff", "abc", talkId]) {
    const ctx = await browser.newContext({ acceptDownloads: true });
    const p = await ctx.newPage();
    let downloads = 0;
    p.on("download", () => downloads++);
    const bodies = [];
    p.on("response", async (r) => { try { if (/text|json|calendar/.test(r.headers()["content-type"] ?? "")) bodies.push(await r.text()); } catch {} });
    await p.goto(`${url}/talks/${id}/event.ics`).catch(() => {});
    await p.waitForLoadState("load");
    const onLogin = new URL(p.url()).pathname === "/login";
    const clean = bodies.every((b) => !b.includes("BEGIN:VCALENDAR"));
    check(`REL-4 signed out, file address for ${id === talkId ? "the real talk" : id}: sign-in page, no download, no calendar text`, onLogin && downloads === 0 && clean, p.url());
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
