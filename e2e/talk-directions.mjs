// Run with `npm run test:directions` (e2e/talk-directions-run.mjs builds and serves both apps), or by hand with node e2e/talk-directions.mjs from the candidate checkout.
// Build/start candidate and base Next production servers with distinct BUILD_ID
// values and NEXT_PUBLIC_SUPABASE_URL pointing to the same loopback relay port.
// Keep .env.local unchanged; this runner uses it to reach the real local service.
// SEC-1 uses the existing loopback Supabase stack and its local Auth container.
// Pass TALK_DIRECTIONS_URL, TALK_DIRECTIONS_BUILD and TALK_DIRECTIONS_RELAY_PORT.
// For SEC-3 also pass TALK_DIRECTIONS_BASE_URL, TALK_DIRECTIONS_BASE_BUILD,
// TALK_DIRECTIONS_LOG and TALK_DIRECTIONS_BASE_LOG (the two Next stdout/stderr logs).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createPrivateKey, randomUUID, sign } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { freemem, machine, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { chromium, devices, webkit } from "playwright";
import { admin, db, feedToken, http, localEnv, people, signIn } from "./talk-ics-lib.mjs";

const mapOrigin = "https://maps.apple.com";
const mapUrl = mapOrigin + "/directions";
const street = "350 5th Ave";
const city = "New York";
const destination = `${street}, ${city}`;
const masjidName = "QA East Masjid";
const title = "QA_TITLE_17";
const speaker = "QA_SPEAKER_17";
const notes = "QA_NOTES_17";
const blank = " \t\n\u00a0";
const privateStreet = "17 QA Private Lane";
const privateCity = "QA Private City";
const longStreet = "12 " + "Oak Avenue ".repeat(15) + "Suite 8";
const literalStreet = "12 <b>QA</b> #4 & marker=QA_ADDRESS";
const runId = randomUUID();
const missingId = randomUUID();
const baseUrl = process.env.TALK_DIRECTIONS_BASE_URL;
const relayPort = Number(process.env.TALK_DIRECTIONS_RELAY_PORT);
const logPath = process.env.TALK_DIRECTIONS_LOG;
const baseLogPath = process.env.TALK_DIRECTIONS_BASE_LOG;
const { url: supabaseUrl, anon, service } = localEnv();
const app = loopbackUrl(process.env.TALK_DIRECTIONS_URL, "TALK_DIRECTIONS_URL");
const baseline = baseUrl ? loopbackUrl(baseUrl, "TALK_DIRECTIONS_BASE_URL") : null;
const browsers = {};
const sessions = {};
const cleanup = [];
let relay;
let missingRelationId;
let missingRelationReads = 0;
const providerRequests = new EventEmitter();
const fixtureTunnels = new Set();
let calendarWrites = 0;
const totals = { PASS: 0, FAIL: 0, "NOT RUN": 0 };
const profiles = [
  { name: "desktop Chromium", engine: "chromium" },
  { name: "desktop WebKit", engine: "webkit" },
  { name: "iPhone Safari", engine: "webkit", options: devices["iPhone 15"] },
  { name: "Android Chrome", engine: "chromium", options: devices["Pixel 7"] },
];
const addressCases = [
  { address: "  350 5th Ave  ", city: "  New York  ", expected: destination },
  { address: "  350 5th Ave  ", city: null, expected: street },
  { address: "  350 5th Ave  ", city: "", expected: street },
  { address: "  350 5th Ave  ", city: blank, expected: street },
  { address: "  12 شارع النور، Unit #4 & Co. + 5%  ", city: "  القاهرة  ", expected: "12 شارع النور، Unit #4 & Co. + 5%, القاهرة" },
];

function loopbackUrl(value, label) {
  const url = new URL(value);
  assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname), `${label} must be local HTTP`);
  return url.origin;
}

function record(status, name, detail = "") {
  totals[status]++;
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function test(name, fn) {
  try {
    await fn();
    record("PASS", name);
  } catch (error) {
    record("FAIL", name, error.message.split("\n").slice(0, 5).join(" "));
  }
}

// Keep every auth/data request real. For one fixture only, omit the relationship
// after a successful upstream read: events.masjid_id cannot be null in Postgres.
async function startFixtureRelay() {
  const port = relayPort;
  assert(Number.isInteger(port) && port >= 1024 && port <= 65535, "Supply a preflight-approved fixture relay port");
  const target = new URL(supabaseUrl);
  assert.notEqual(port, Number(target.port), "Fixture relay must use its own port");
  relay = createServer((incoming, outgoing) => {
    const upstream = new URL(incoming.url, target);
    if (upstream.origin !== target.origin) {
      outgoing.writeHead(400).end();
      return;
    }
    if (upstream.pathname.startsWith("/rest/v1/") && !["GET", "HEAD", "OPTIONS"].includes(incoming.method)) calendarWrites++;
    const omitRelation = missingRelationId && incoming.method === "GET"
      && upstream.pathname === "/rest/v1/events"
      && upstream.searchParams.get("id") === `eq.${missingRelationId}`;
    const headers = { ...incoming.headers, host: target.host };
    if (omitRelation) headers["accept-encoding"] = "identity";
    const proxy = httpRequest(upstream, { method: incoming.method, headers }, async (response) => {
      if (!omitRelation || response.statusCode !== 200) {
        outgoing.writeHead(response.statusCode, response.headers);
        response.pipe(outgoing);
        return;
      }
      try {
        const chunks = [];
        for await (const chunk of response) chunks.push(chunk);
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        const rows = Array.isArray(body) ? body : [body];
        assert(rows.length === 1 && rows[0].id === missingRelationId && rows[0].status === "confirmed");
        rows[0].masjid = null;
        rows[0].masjid_id = null;
        missingRelationReads++;
        outgoing.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
      } catch {
        outgoing.writeHead(502).end();
      }
    });
    proxy.on("error", () => outgoing.writeHead(502).end());
    incoming.pipe(proxy);
  });
  if (process.platform === "darwin") {
    const provider = await createProviderFixture();
    relay.on("connect", (incoming, socket, head) => {
      if (incoming.url !== "maps.apple.com:443") {
        socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
        return;
      }
      // A newly opened WebKit tab can send HTML before Playwright route hooks
      // attach. Terminate the test browser's tunnel here, never out to Apple.
      fixtureTunnels.add(socket);
      socket.on("close", () => fixtureTunnels.delete(socket));
      socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) socket.unshift(head);
      provider.emit("connection", socket);
    });
  }
  relay.listen(port, "127.0.0.1");
  await once(relay, "listening");
  console.log(`Fixture relay PID ${process.pid} listening on 127.0.0.1:${port}`);
}

async function createProviderFixture() {
  const directory = await mkdtemp(join(tmpdir(), "talk-directions-https-"));
  const keyPath = join(directory, "key.pem");
  const certPath = join(directory, "cert.pem");
  try {
    execFileSync("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-sha256", "-nodes", "-days", "1",
      "-keyout", keyPath, "-out", certPath, "-subj", "/CN=maps.apple.com",
      "-addext", "subjectAltName=DNS:maps.apple.com",
    ], { stdio: "ignore" });
    const [key, cert] = await Promise.all([readFile(keyPath), readFile(certPath)]);
    return createHttpsServer({ key, cert }, (request, response) => {
      providerRequests.emit("navigation", request);
      response.writeHead(200, { "content-type": "text/plain", "cache-control": "no-store" }).end(providerMarker);
    });
  } finally {
    await rm(directory, { recursive: true });
  }
}

async function setupBuild(url, expected) {
  assert(expected, "Supply the expected build identifier for each local server");
  const response = await fetch(`${url}/version.json`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).build, expected, "Local server build mismatch");
  console.log(`Build ${expected} on ${url}`);
}

async function query(request, label) {
  const { data, error } = await request;
  assert(!error, `${label}: ${error?.message}`);
  return data;
}

async function insert(table, row) {
  const id = randomUUID();
  const existing = await query(db().from(table).select("id").eq("id", id), `Check ${table} fixture ID`);
  assert.equal(existing.length, 0);
  await query(db().from(table).insert({ id, ...row }), `Insert ${table} fixture`);
  cleanup.push(() => query(db().from(table).delete().eq("id", id), `Delete run-owned ${table} fixture`));
  return id;
}

async function makeAccount(role) {
  const email = `directions-${role}-${runId}@masjid.test`;
  const { data, error } = await admin().auth.admin.createUser({ email, email_confirm: true });
  assert(!error, `Create a new disposable ${role} user: ${error?.message}`);
  const userId = data.user.id;
  cleanup.push(() => query(admin().auth.admin.deleteUser(userId), `Delete run-owned ${role} user`));
  people[role] = { email, userId };
  if (role === "organizer") {
    await query(db().from("organizers").insert({ user_id: userId, email, role }), "Invite run-owned organizer");
  }
}

let speakerId;
async function makeTalk(masjidId, status = "confirmed") {
  return insert("events", {
    masjid_id: masjidId, speaker_id: speakerId, title, status, notes,
    starts_at: "2027-07-15T23:00:00.000Z", ends_at: "2027-07-16T00:30:00.000Z",
  });
}

async function withAddress(address, savedCity) {
  const id = await insert("masjids", { name: masjidName, address, city: savedCity, active: true });
  return makeTalk(id);
}

const path = (id) => `/talks/${id}`;
const where = (page) => page.locator("dl > div").filter({ has: page.locator("dt").filter({ hasText: /^Where$/ }) });
const directions = (page) => page.getByRole("link", { name: "Directions", exact: true });
const storedLocation = (page) => where(page).locator("dd").nth(1);
const mapRequest = (request) => new URL(request.url()).hostname === "maps.apple.com";
const providerMarker = "QA controlled Apple Maps response";

async function observeProvider(context, handle = (route) => route.fulfill({ body: providerMarker })) {
  const attempts = [];
  context.on("request", (request) => {
    if (mapRequest(request)) attempts.push(request);
  });
  await context.route(`${mapOrigin}/**`, handle);
  return attempts;
}

async function openPage(profile, role, fn, options = {}) {
  const context = await browsers[profile.engine].newContext({ ...profile.options, ...options });
  try {
    const session = sessions[role];
    if (session) await context.addCookies(session.cookies);
    const page = await context.newPage();
    page.setDefaultTimeout(4500);
    await fn(page, context);
  } finally {
    await context.close();
  }
}

async function openTalk(page, id) {
  const response = await page.goto(app + path(id));
  await where(page).waitFor();
  return response;
}

async function linkOn(page) {
  const count = await directions(page).count();
  assert.equal(count, 1, "The authorized address-bearing talk must show exactly one Directions link");
  return directions(page);
}

function assertDestination(href, expected) {
  assert.equal(typeof href, "string", "No Apple Maps URL");
  assert.equal(href.split("?")[0], mapUrl);
  const url = new URL(href);
  assert.equal(url.hash, "");
  assert.deepEqual([...url.searchParams], [["destination", expected]]);
}

async function activate(page, action, expected = destination) {
  const [request] = await Promise.all([
    page.waitForRequest(mapRequest),
    action(),
  ]);
  assert(request.isNavigationRequest());
  assert.equal(request.frame(), page.mainFrame());
  assert.equal(request.redirectedFrom(), null);
  assertDestination(request.url(), expected);
  return request;
}

// Owner decision 3: on macOS, WebKit hands an ordinary click or Enter on a
// maps.apple.com link to the Maps app and sends no browser request. In WebKit
// the tests therefore assert the link's URL and that the activation is the
// browser's own: one trusted click that the page does not cancel, nothing sent
// anywhere but the link's URL, and no page errors. Chromium asserts navigation.
const isWebKit = (profile) => profile.engine === "webkit";

async function watchActivation(page, context) {
  const state = { clicks: [], requests: [], navigations: [], errors: [] };
  await page.exposeFunction("__recordClick", (click) => { state.clicks.push(click); });
  await page.addInitScript(() => {
    // Bubble phase on window: runs after every page handler, so defaultPrevented is final.
    window.addEventListener("click", (event) => {
      const anchor = event.target instanceof Element ? event.target.closest("a") : null;
      window.__recordClick({
        trusted: event.isTrusted,
        cancelled: event.defaultPrevented,
        href: anchor ? anchor.href : null,
        name: anchor ? anchor.textContent.trim() : null,
      });
    }, false);
  });
  // Every request the page or context starts, same-origin and non-navigation included.
  context.on("request", (request) => {
    state.requests.push(request.url());
  });
  page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) state.navigations.push(frame.url()); });
  page.on("pageerror", (error) => state.errors.push(error.message));
  return state;
}

async function activateWebKit(page, state, action, link, expected = destination) {
  const href = await link.evaluate((element) => element.href);
  assertDestination(href, expected);
  const talkUrl = page.url();
  // The page's own navigation links prefetch after hydration. Let that settle so
  // every request recorded below was started after the activation, then keep all of them.
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  state.clicks.length = 0;
  state.requests.length = 0;
  state.navigations.length = 0;
  state.errors.length = 0;
  await action();
  await page.waitForTimeout(600);
  assert.equal(state.clicks.length, 1, "The activation must be exactly one click on the link");
  const [click] = state.clicks;
  assert.equal(click.trusted, true, "The click must be the browser's own, not a script's");
  assert.equal(click.cancelled, false, "The page cancelled the link activation");
  assert.equal(click.href, href);
  assert.equal(click.name, "Directions");
  const extra = state.requests.filter((url) => url !== href);
  assert.deepEqual(extra, [], `Request to a URL other than the link's: ${extra.join(", ")}`);
  assert.deepEqual(state.navigations.filter((url) => url !== href && url !== talkUrl), [], "Navigation to a URL other than the link's");
  assert.deepEqual(state.errors, []);
  return href;
}

// SEC-2 only: macOS WebKit hands this universal link to its native handler on a
// plain click. A standard new-tab gesture sends it through the loopback relay,
// where the effective request (method, host, headers, body, URL) is observed.
// The isolated context accepts the fixture certificate without changing system trust.
const webkitProxy = (profile) => profile.engine === "webkit" && process.platform === "darwin"
  ? { ignoreHTTPSErrors: true, proxy: { server: `http://127.0.0.1:${relayPort}`, bypass: "localhost,127.0.0.1" } }
  : {};

async function verifyProviderFixture(page) {
  const response = await page.goto(mapOrigin + "/");
  assert.equal(await response.text(), providerMarker, "Stop before sending fixture addresses: the HTTPS fixture is unreachable");
}

async function activateViaRelay(page, link, profile, expected = destination) {
  if (!webkitProxy(profile).proxy) {
    const request = await activate(page, () => link.click(), expected);
    await page.getByText(providerMarker).waitFor();
    return request.url();
  }
  const [[request]] = await Promise.all([
    once(providerRequests, "navigation", { signal: AbortSignal.timeout(4500) }),
    link.click({ modifiers: ["Meta"], noWaitAfter: true }),
  ]);
  assert.equal(request.method, "GET");
  assert.equal(request.headers.host, "maps.apple.com");
  assert.equal(request.headers.referer, undefined);
  assert.equal(request.headers["content-length"], undefined);
  const href = mapOrigin + request.url;
  assertDestination(href, expected);
  return href;
}

async function activateInBrowser(page, state, link, profile, expected = destination) {
  if (isWebKit(profile)) return activateWebKit(page, state, () => link.click({ noWaitAfter: true }), link, expected);
  const request = await activate(page, () => link.click(), expected);
  await page.getByText(providerMarker).waitFor();
  return request.url();
}

async function absent(page) {
  assert.equal(await directions(page).count(), 0);
  assert.equal(await page.locator('a[href*="maps.apple.com"], a[href^="maps:"], a[href*="google.com/maps"]').count(), 0);
}

function assertRedacted(payload, values, label) {
  assert(values.filter(Boolean).every((value) => !payload.includes(value)), `${label} contains a private value`);
}

async function expiredFixture() {
  const session = await signIn("organizer", app);
  assert.equal(new URL(supabaseUrl).origin, "http://127.0.0.1:55421", "SEC-1 requires the isolated Masjid Calendar Auth service");
  assert.equal(session.cookies.length, 1, "Expected the disposable sign-in to fit one SSR cookie");
  const [cookie] = session.cookies;
  assert(cookie.value.startsWith("base64-"), "Expected a base64url SSR session");
  const data = JSON.parse(Buffer.from(cookie.value.slice("base64-".length), "base64url"));
  assert(data.access_token === session.accessToken && Boolean(data.refresh_token), "Expected this fixture's Auth session in its cookie");

  const [header, payload] = session.accessToken.split(".");
  const { alg, kid } = JSON.parse(Buffer.from(header, "base64url"));
  const claims = JSON.parse(Buffer.from(payload, "base64url"));
  assert(alg === "ES256" && kid && claims.sub === session.userId, "Expected ES256 claims for the disposable organizer");
  // Backdate only the disposable viewer's existing claims. Read the running
  // local Auth container's key into memory. Never log or persist key material.
  let configuredKeys;
  try {
    configuredKeys = JSON.parse(execFileSync("docker", [
      "exec", "supabase_auth_masjid-calendar", "printenv", "GOTRUE_JWT_KEYS",
    ], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  } catch {
    assert.fail("Could not read the isolated Auth JWT key setting");
  }
  const keys = Array.isArray(configuredKeys) ? configuredKeys : configuredKeys.keys;
  const signingJwk = keys?.find((key) => key.kid === kid && key.kty === "EC" && key.d);
  assert(Boolean(signingJwk), "No matching local private signing key for the disposable test session");
  const expired = Math.floor(Date.now() / 1000) - 120;
  const body = Buffer.from(JSON.stringify({ ...claims, iat: expired - 3600, exp: expired })).toString("base64url");
  const unsigned = `${header}.${body}`;
  const signature = sign("sha256", Buffer.from(unsigned), {
    key: createPrivateKey({ key: signingJwk, format: "jwk" }),
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  const expiredToken = `${unsigned}.${signature}`;
  const auth = createClient(supabaseUrl, anon, { auth: { persistSession: false } }).auth;
  const { error: expiry } = await auth.getUser(expiredToken);
  assert(expiry?.code === "bad_jwt" && /expir/i.test(expiry.message), "Real local Auth did not reject the signed JWT as expired");

  const { error: revoke } = await admin().auth.admin.signOut(session.accessToken, "local");
  assert(!revoke, "Could not revoke the disposable session's refresh token");
  const { error: refresh } = await auth.refreshSession({ refresh_token: data.refresh_token });
  assert(refresh?.code === "refresh_token_not_found" || refresh?.code === "refresh_token_already_used",
    "Real local Auth did not reject the revoked refresh token");
  const value = "base64-" + Buffer.from(JSON.stringify({
    ...data, access_token: expiredToken, expires_at: expired,
  })).toString("base64url");
  return {
    cookies: [{ ...cookie, value, expires: Math.floor(Date.now() / 1000) + 600 }],
    privateValues: [expiredToken, value, data.refresh_token],
  };
}

async function assertDenied(page, role, id, markers) {
  const response = await page.goto(app + path(id));
  await page.waitForLoadState("load");
  if (role === "uninvited") {
    await page.getByRole("heading", { name: "Welcome", exact: true }).waitFor();
  } else {
    assert.equal(new URL(page.url()).pathname, "/login");
    await page.getByRole("textbox", { name: "Email" }).waitFor();
  }
  await absent(page);
  assertRedacted((await response.text()) + (await page.content()), markers, "Denied page");
  if (role !== "uninvited") {
    assertRedacted((await http(app + path(id))).text, markers, "Signed-out redirect body");
  }
  return response;
}

const geolocationProbe = () => {
  window.calendarGeolocationCalls = 0;
  for (const method of ["getCurrentPosition", "watchPosition"]) {
    const original = Geolocation.prototype[method];
    Geolocation.prototype[method] = function (...args) {
      if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
        window.calendarGeolocationCalls++;
        void window.qaCalendarGeolocation();
      }
      return original.apply(this, args);
    };
  }
};

async function appStorage(page, context) {
  return {
    browser: await context.storageState({ indexedDB: true }),
    session: await page.evaluate(() => ({ ...sessionStorage })),
    caches: await page.evaluate(() => caches.keys()),
    workers: await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
  };
}

async function keyboardReach(page, link, key) {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press(key);
    if (await link.evaluate((element) => element === document.activeElement)) return;
  }
  assert.fail("Directions was not reached by keyboard navigation");
}

try {
  await startFixtureRelay();
  await setupBuild(app, process.env.TALK_DIRECTIONS_BUILD);
  if (baseline) await setupBuild(baseline, process.env.TALK_DIRECTIONS_BASE_BUILD);
  for (const role of ["organizer", "speaker", "uninvited"]) await makeAccount(role);
  speakerId = await insert("speakers", {
    full_name: speaker, active: true, email: people.speaker.email, user_id: people.speaker.userId,
  });
  const masjidId = await insert("masjids", { name: masjidName, address: street, city, active: true });
  const standard = await makeTalk(masjidId);
  const cancelled = await makeTalk(masjidId, "cancelled");
  const draft = await makeTalk(masjidId, "draft");
  assert.equal((await query(db().from("events").select("id").eq("id", missingId), "Missing talk control")).length, 0);
  for (const role of Object.keys(people)) sessions[role] = await signIn(role, app);
  const token = await feedToken(sessions.organizer);
  assert(token, "Need a disposable feed token comparison value");
  const credentials = [service, token, ...Object.values(sessions).flatMap((s) => [s.accessToken, ...s.cookies.map((c) => c.value)])];
  const privateDetails = [title, speaker, notes, masjidName, street, city, mapOrigin];
  const markers = [...credentials, ...privateDetails];
  browsers.chromium = await chromium.launch();
  browsers.webkit = await webkit.launch();

  await test("AC-R1-1 Shows the one Directions link under Where for both roles and states", async () => {
    for (const role of ["organizer", "speaker"]) {
      for (const id of [standard, cancelled]) {
        await openPage(profiles[0], role, async (page) => {
          await openTalk(page, id);
          const link = await linkOn(page);
          assert.equal(await where(page).getByRole("link", { name: "Directions", exact: true }).count(), 1);
          assert.deepEqual(await where(page).locator("dd").allTextContents(), [masjidName, destination, "Directions"]);
          const boxes = await Promise.all([where(page).locator("dd").first(), storedLocation(page), link].map((loc) => loc.boundingBox()));
          assert(boxes[0].y < boxes[1].y && boxes[1].y < boxes[2].y, "Incorrect visual order in Where");
          assert.equal(await page.getByRole("link", { name: "Add to calendar" }).count(), id === standard ? 1 : 0);
        });
      }
    }
  });

  await test("AC-R1-2 Omits Directions for no masjid and missing, empty and whitespace-only streets", async () => {
    const relationless = await makeTalk(masjidId);
    missingRelationId = relationless;
    try {
      await openPage(profiles[0], "organizer", async (page) => {
        await openTalk(page, relationless);
        assert.equal(await where(page).locator("dd").first().innerText(), "—");
        await absent(page);
      });
      assert(missingRelationReads > 0, "Missing relation fixture did not reach the talk page");
    } finally {
      missingRelationId = undefined;
    }
    for (const address of [null, "", blank]) {
      const id = await withAddress(address, city);
      await openPage(profiles[0], "organizer", async (page) => {
        await openTalk(page, id);
        assert((await storedLocation(page).innerText()).includes(city));
        await absent(page);
      });
    }
  });

  await test("AC-R2-1 Opens the real Apple Maps web directions view in both desktop browsers", async () => {
    const failures = [];
    for (const profile of profiles.slice(0, 2)) {
      try {
        await openPage(profile, "organizer", async (page, context) => {
          if (isWebKit(profile)) await observeProvider(context);
          const webkitState = isWebKit(profile) ? await watchActivation(page, context) : null;
          await openTalk(page, standard);
          const link = await linkOn(page);
          assertDestination(await link.getAttribute("href"), destination);
          if (webkitState) {
            await activateWebKit(page, webkitState, () => link.click({ noWaitAfter: true }), link);
            await openTalk(page, standard);
            await keyboardReach(page, await linkOn(page), "Alt+Tab");
            await activateWebKit(page, webkitState, () => page.keyboard.press("Enter"), await linkOn(page));
            return;
          }
          await activate(page, () => link.click({ noWaitAfter: true }));
          await page.waitForURL((url) => url.origin === mapOrigin, { timeout: 15000 });
          const consent = page.getByRole("button", { name: /accept|agree|continue/i });
          if (await consent.count() === 1 && await consent.isVisible()) await consent.click();
          await page.getByRole("heading", { name: "Directions", exact: true }).waitFor({ timeout: 20000 });
          const to = page.getByPlaceholder("To", { exact: true });
          await to.waitFor();
          assert.match(await to.inputValue(), /350 5th Ave|Empire State Building/i);
          await page.getByRole("radio", { name: "Drive", exact: true }).waitFor();
        });
      } catch (error) {
        failures.push(`${profile.name}: ${error.message.split("\n")[0]}`);
      }
    }
    assert.equal(failures.length, 0, failures.join(" | "));
  });

  await test("AC-R2-2 Opens the identical encoded destination for all four browser profiles", async () => {
    const activationErrors = [];
    for (const fixture of addressCases) {
      const id = await withAddress(fixture.address, fixture.city);
      let shared;
      for (const profile of profiles) {
        await openPage(profile, "organizer", async (page, context) => {
          await observeProvider(context);
          const state = isWebKit(profile) ? await watchActivation(page, context) : null;
          await openTalk(page, id);
          const link = await linkOn(page);
          const href = await link.getAttribute("href");
          assertDestination(href, fixture.expected);
          shared ??= href;
          assert.equal(href, shared, profile.name);
          try {
            const observed = await activateInBrowser(page, state, link, profile, fixture.expected);
            assert.equal(observed, shared, profile.name);
          } catch (error) {
            activationErrors.push(`${profile.name}: ${error.message.split("\n")[0]}`);
          }
        });
      }
    }
    assert.equal(activationErrors.length, 0, activationErrors.join(" | "));
  });

  await test("AC-R3-1 Protects denied and unavailable talks", async () => {
    const id = await withAddress(privateStreet, privateCity);
    await openPage(profiles[0], "organizer", async (page) => {
      await openTalk(page, id);
      await linkOn(page);
      assertDestination(await directions(page).getAttribute("href"), `${privateStreet}, ${privateCity}`);
    });
    for (const role of ["signed-out", "uninvited"]) {
      await openPage(profiles[0], role, (page) => assertDenied(page, role, id, [privateStreet, privateCity, mapOrigin]));
    }
    for (const unavailable of [draft, missingId]) {
      await openPage(profiles[0], "organizer", async (page) => {
        await page.goto(app + path(unavailable));
        await page.waitForLoadState("load");
        await absent(page);
      });
    }
  });

  await test("AC-R3-2 Shares only the destination after user activation", async () => {
    await openPage(profiles[0], "organizer", async (page, context) => {
      let calls = 0;
      await context.exposeBinding("qaCalendarGeolocation", () => calls++);
      await context.addInitScript(geolocationProbe);
      const attempts = await observeProvider(context);
      const directionsRequests = [];
      page.on("request", (request) => {
        if (mapRequest(request) || /\/directions(?:[/?#]|$)/i.test(request.url())) directionsRequests.push(request);
      });
      await openTalk(page, standard);
      const link = await linkOn(page);
      assert.equal(await storedLocation(page).innerText(), destination);
      assert(await link.isVisible());
      await link.scrollIntoViewIfNeeded();
      await link.hover();
      await link.focus();
      await delay(2000);
      assert.equal(attempts.length, 0);
      assert.equal(directionsRequests.length, 0);
      assert.deepEqual(await page.evaluate(async () => [
        (await navigator.permissions.query({ name: "geolocation" })).state, window.calendarGeolocationCalls,
      ]), ["prompt", 0]);
      const request = await activate(page, () => link.click());
      await page.getByText(providerMarker).waitFor();
      const headers = await request.allHeaders();
      assert(!("referer" in headers));
      assert(!("cookie" in headers));
      assert(!("authorization" in headers));
      assert.equal(request.postData(), null);
      assertRedacted(JSON.stringify([request.url(), request.postData(), headers]), [
        ...credentials, app, standard, masjidId, speakerId, title, speaker, notes, masjidName,
        ...Object.values(people).map((person) => person.userId),
      ], "Apple Maps handoff");
      assert.equal(calls, 0);
    });
  });

  await test("ED-1 Handles a delayed, offline and repeated handoff without app retention", async () => {
    let control;
    await openPage(profiles[0], "organizer", async (page, context) => {
      await openTalk(page, standard);
      control = await appStorage(page, context);
    });
    for (const scenario of ["delay", "offline", "repeat"]) {
      await openPage(profiles[0], "organizer", async (page, context) => {
        const writes = [];
        const attempts = await observeProvider(context, async (route) => {
          if (scenario === "delay" || scenario === "repeat") await delay(5000);
          await route.fulfill({ body: providerMarker }).catch((error) => {
            if (scenario !== "repeat") throw error;
          });
        });
        page.on("request", (request) => {
          if ([app, supabaseUrl].includes(new URL(request.url()).origin) && !["GET", "HEAD", "OPTIONS"].includes(request.method())) {
            writes.push(request);
          }
        });
        await openTalk(page, standard);
        const initialWrites = calendarWrites;
        const link = await linkOn(page);
        const href = await link.getAttribute("href");
        if (scenario === "offline") {
          await context.unroute(`${mapOrigin}/**`);
          await context.setOffline(true);
          const failed = page.waitForEvent("requestfailed", { predicate: mapRequest });
          await activate(page, () => link.click({ noWaitAfter: true }));
          await failed;
          assert(attempts[0].failure(), "Offline provider request succeeded");
          await context.setOffline(false);
          await context.route(`${mapOrigin}/**`, (route) => route.fulfill({ body: providerMarker }));
          await openTalk(page, standard);
          await activate(page, () => link.click());
        } else if (scenario === "repeat") {
          await link.scrollIntoViewIfNeeded();
          const box = await link.boundingBox();
          const requested = page.waitForRequest(mapRequest);
          await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2, { delay: 80 });
          await requested;
        } else {
          const start = performance.now();
          await activate(page, () => link.click({ noWaitAfter: true }));
          await page.getByText(providerMarker).waitFor({ timeout: 10000 });
          assert(performance.now() - start >= 5000);
        }
        await page.getByText(providerMarker).waitFor({ timeout: 10000 });
        assert(attempts.length > 0 && attempts.length <= (scenario === "delay" ? 1 : 2));
        for (const request of attempts) {
          assert(request.isNavigationRequest());
          assert.equal(request.url(), href);
          assertDestination(request.url(), destination);
        }
        await page.goBack().catch(() => null);
        if (page.url() !== app + path(standard)) await openTalk(page, standard);
        await where(page).waitFor();
        assert.equal(await (await linkOn(page)).getAttribute("href"), href);
        assert.deepEqual(await appStorage(page, context), control);
        assert.equal(writes.length, 0, "Browser sent an application write during the handoff");
        assert.equal(calendarWrites, initialWrites, "Server sent an application write during the handoff");
      });
    }
  });

  await test("ED-2 Preserves all 175 street characters with location denied in both time zones", async () => {
    const id = await withAddress(longStreet, city);
    assert.equal(longStreet.length, 175);
    let previous;
    for (const timezoneId of ["America/New_York", "Pacific/Auckland"]) {
      await openPage(profiles[0], "organizer", async (page, context) => {
        let locationCalls = 0;
        await context.exposeBinding("qaCalendarGeolocation", () => locationCalls++);
        await context.addInitScript(geolocationProbe);
        const cdp = await context.newCDPSession(page);
        const { targetInfo } = await cdp.send("Target.getTargetInfo");
        assert(targetInfo.browserContextId, "Need isolated Chromium permission context");
        await cdp.send("Browser.setPermission", {
          permission: { name: "geolocation" }, setting: "denied", origin: app,
          browserContextId: targetInfo.browserContextId,
        });
        const requests = [];
        page.on("request", (request) => {
          if (!mapRequest(request) && !request.url().startsWith(app + "/")) requests.push(request);
        });
        await observeProvider(context);
        await openTalk(page, id);
        assert.equal(await storedLocation(page).innerText(), `${longStreet}, ${city}`);
        assert.equal(await page.evaluate(async () => (await navigator.permissions.query({ name: "geolocation" })).state), "denied");
        const link = await linkOn(page);
        const request = await activate(page, () => link.click(), `${longStreet}, ${city}`);
        await page.getByText(providerMarker).waitFor();
        previous ??= request.url();
        assert.equal(request.url(), previous);
        assert.equal(locationCalls, 0);
        assert.equal(requests.length, 0, "Calendar sent a separate outbound request");
        assert.equal(request.postData(), null);
        assert(!("referer" in await request.allHeaders()));
      }, { timezoneId });
    }
  });

  await test("SEC-1 Keeps warm page data and row reads scoped to invited viewers", async () => {
    const authorized = await http(app + path(standard), { session: sessions.organizer });
    assert.equal(authorized.status, 200);
    assert(authorized.text.includes(street) && authorized.text.includes(masjidName));
    await Promise.all(["uninvited", "signed-out"].map((role) =>
      openPage(profiles[0], role, (page) => assertDenied(page, role, standard, privateDetails)),
    ));
    for (const role of ["organizer", "uninvited", "signed-out"]) {
      const access = sessions[role]?.accessToken;
      const client = createClient(supabaseUrl, anon, {
        auth: { persistSession: false },
        global: { headers: access ? { Authorization: `Bearer ${access}` } : {} },
      }).schema("masjid_calendar");
      for (const [table, id, field, expected] of [
        ["events", standard, "title", title], ["masjids", masjidId, "address", street],
      ]) {
        const data = await query(client.from(table).select(field).eq("id", id), `RLS read ${table}`);
        assert.deepEqual(data, role === "organizer" ? [{ [field]: expected }] : []);
      }
    }
    // A disposable second sign-in keeps logout from invalidating the test's main session.
    sessions.logout = await signIn("organizer", app);
    await openPage(profiles[0], "logout", async (page, context) => {
      await context.addInitScript(() => localStorage.setItem("masjid-calendar:tour:organizer:v2", "done"));
      await openTalk(page, standard);
      await page.goto(app + "/admin");
      await page.getByRole("button", { name: "Sign out", exact: true }).first().click();
      await page.waitForURL((url) => url.pathname === "/");
      await assertDenied(page, "signed-out", standard, privateDetails);
    });
    sessions.expired = await expiredFixture();
    await openPage(profiles[0], "expired", async (page) => {
      const requestUrl = app + path(standard);
      const markers = [...privateDetails, ...sessions.expired.privateValues];
      const response = await assertDenied(page, "signed-out", standard, markers);
      const original = response.request().redirectedFrom();
      assert(original?.url() === requestUrl, "The real talk request must be the source of the sign-in redirect");
      const headers = await original.allHeaders();
      const [fixture] = sessions.expired.cookies;
      assert(headers.cookie?.split("; ").includes(`${fixture.name}=${fixture.value}`),
        "The expired, unrefreshable session cookie did not reach the talk request");
      const redirect = await original.response();
      assert(redirect && redirect.status() >= 300 && redirect.status() < 400, "Expected the real protected talk to redirect");
      assertRedacted(JSON.stringify(await redirect.allHeaders()), markers, "Expired session redirect headers");
      const rawRedirect = await http(requestUrl, { session: { header: `${fixture.name}=${fixture.value}` } });
      assert.equal(new URL(rawRedirect.location, app).pathname, "/login");
      assertRedacted(rawRedirect.text + JSON.stringify([...rawRedirect.headers]), markers, "Expired session raw redirect");
    });
  });

  await test("SEC-2 Renders stored punctuation literally and sends only one destination", async () => {
    const id = await withAddress(literalStreet, city);
    const activationErrors = [];
    for (const profile of [profiles[0], ...profiles.slice(2)]) {
      await openPage(profile, "organizer", async (page, context) => {
        const proxy = webkitProxy(profile).proxy;
        if (proxy) await verifyProviderFixture(page);
        const attempts = proxy ? null : await observeProvider(context);
        await openTalk(page, id);
        assert.equal(await storedLocation(page).innerText(), `${literalStreet}, ${city}`);
        assert.equal(await storedLocation(page).locator("*").count(), 0);
        const link = await linkOn(page);
        try {
          await activateViaRelay(page, link, profile, `${literalStreet}, ${city}`);
          if (attempts) {
            assert.equal(attempts.length, 1);
            assert.equal(attempts[0].postData(), null);
          }
        } catch (error) {
          activationErrors.push(`${profile.name}: ${error.message.split("\n")[0]}`);
        }
      }, webkitProxy(profile));
    }
    assert.equal(activationErrors.length, 0, activationErrors.join(" | "));
  });

  if (baseline && logPath && baseLogPath) {
    await test("SEC-3 Matches base response security and keeps identities out of referrer and app logs", async () => {
      const headerNames = [
        "cache-control", "age", "content-security-policy", "strict-transport-security",
        "x-frame-options", "x-content-type-options", "referrer-policy", "permissions-policy",
        "cross-origin-opener-policy", "cross-origin-resource-policy", "x-powered-by",
      ];
      const baseLogStart = await readFile(baseLogPath, "utf8");
      const candidateLogStart = await readFile(logPath, "utf8");
      for (const role of ["organizer", "uninvited", "signed-out"]) {
        const options = { session: sessions[role] };
        const before = await http(baseline + path(standard), options);
        const after = await http(app + path(standard), options);
        assert.equal(after.status, before.status);
        for (const name of headerNames) assert.equal(after.headers.get(name), before.headers.get(name), `${role}: ${name}`);
        if (after.text.includes(street)) {
          assert.equal(role, "organizer");
          assert.match(after.headers.get("cache-control") ?? "", /private|no-store/);
          assert.doesNotMatch(after.headers.get("cache-control") ?? "", /\bpublic\b|s-maxage/);
          assert.equal(after.headers.get("age"), null);
        } else {
          assert.notEqual(role, "organizer");
          assertRedacted(after.text, privateDetails, "Denied candidate response");
        }
      }
      const baseRoutine = (await readFile(baseLogPath, "utf8")).slice(baseLogStart.length);
      const candidateRoutine = (await readFile(logPath, "utf8")).slice(candidateLogStart.length);
      for (const [index, marker] of markers.entries()) {
        assert.equal(candidateRoutine.includes(marker), baseRoutine.includes(marker), `Routine log exposure marker ${index} differs from base`);
      }
      await openPage(profiles[0], "organizer", async (page, context) => {
        await observeProvider(context);
        await openTalk(page, standard);
        const link = await linkOn(page);
        const before = await readFile(logPath, "utf8");
        const request = await activate(page, () => link.click());
        assert(!("referer" in await request.allHeaders()));
        await page.getByText(providerMarker).waitFor();
        const after = await readFile(logPath, "utf8");
        assert(after.startsWith(before), "Application logs rotated during the test");
        assertRedacted(after.slice(before.length), markers, "Directions application logs");
      });
    });
  } else {
    record("NOT RUN", "SEC-3 Base and candidate response/header comparison", "Set the base build URL and both server log paths");
  }

  await test("SEC-5 Keeps service and fixture values out of served client artifacts and signed-out replies", async () => {
    const assetRoot = ".next/static";
    for (const file of await readdir(assetRoot, { recursive: true, withFileTypes: true })) {
      if (file.isFile() && /\.(js|css|html|json|map|txt|rsc)$/.test(file.name)) {
        const text = await readFile(join(file.parentPath, file.name), "utf8");
        assertRedacted(text, [...credentials, street, privateStreet, privateCity, masjidName, title, speaker, notes], "Public client artifact");
      }
    }
    const response = await http(app + path(standard));
    assert.equal(new URL(response.location, app).pathname, "/login");
    assertRedacted(response.text + JSON.stringify([...response.headers]), markers, "Signed-out redirect");
    const login = await http(new URL(response.location, app));
    assertRedacted(login.text + JSON.stringify([...login.headers]), markers, "Signed-out login page");
  });

  await test("A11Y-1 Exposes a link name, logical keyboard order, Enter, and a 320 px tap target", async () => {
    const activationErrors = [];
    for (const profile of profiles.slice(0, 2)) {
      await openPage(profile, "organizer", async (page, context) => {
        const attempts = await observeProvider(context);
        const state = isWebKit(profile) ? await watchActivation(page, context) : null;
        await openTalk(page, standard);
        let link = await linkOn(page);
        const tree = await where(page).ariaSnapshot();
        assert.match(tree, /Where[\s\S]+QA East Masjid[\s\S]+350 5th Ave, New York[\s\S]+link "Directions"/);
        const next = page.getByRole("link", { name: speaker, exact: true });
        const key = profile.engine === "webkit" ? "Alt+Tab" : "Tab";
        for (const nearEdge of [false, true]) {
          if (nearEdge) {
            await link.evaluate((element) => element.scrollIntoView({ block: "end" }));
            await where(page).getByRole("link", { name: masjidName }).focus();
          }
          await keyboardReach(page, link, key);
          assert(await link.evaluate((element) => {
            const bounds = element.getBoundingClientRect();
            const x = bounds.left + bounds.width / 2;
            const y = Math.min(innerHeight - 1, Math.max(0, bounds.top + bounds.height / 2));
            return element.contains(document.elementFromPoint(x, y));
          }), "Focused Directions target is obscured");
          await page.keyboard.press(key);
          assert(await next.evaluate((element) => element === document.activeElement));
          await page.keyboard.press(`Shift+${key}`);
          assert(await link.evaluate((element) => element === document.activeElement));
          try {
            if (state) await activateWebKit(page, state, () => page.keyboard.press("Enter"), link);
            else {
              await activate(page, () => page.keyboard.press("Enter"));
              await page.getByText(providerMarker).waitFor();
            }
          } catch (error) {
            activationErrors.push(`${profile.name}, ${nearEdge ? "viewport edge" : "normal"} Enter: ${error.message.split("\n")[0]}`);
          }
          await openTalk(page, standard);
          link = await linkOn(page);
        }
        assert(attempts.length <= 2, "A keyboard activation generated multiple handoffs");
      });
    }
    for (const profile of [profiles[2], profiles[3]]) await openPage(profile, "organizer", async (page, context) => {
      const attempts = await observeProvider(context);
      const state = isWebKit(profile) ? await watchActivation(page, context) : null;
      await openTalk(page, standard);
      assert.equal(await page.evaluate(() => innerWidth), 320);
      const link = await linkOn(page);
      const { width, height } = await link.boundingBox();
      assert(width >= 44 && height >= 44, "Directions target is smaller than the approved 44 px mockup");
      assert.match(await link.evaluate((element) => getComputedStyle(element).textDecorationLine), /underline/);
      try {
        if (state) await activateWebKit(page, state, () => link.tap(), link);
        else {
          await activate(page, () => link.tap());
          assert.equal(attempts.length, 1);
        }
      } catch (error) {
        activationErrors.push(`${profile.name} 320 px touch: ${error.message.split("\n")[0]}`);
      }
    }, { viewport: { width: 320, height: 640 } });
    const addressless = await withAddress(null, city);
    for (const role of ["organizer", "uninvited", "signed-out"]) {
      await openPage(profiles[0], role, async (page) => {
        await page.goto(app + path(role === "organizer" ? addressless : standard));
        await absent(page);
        assert.doesNotMatch(await page.locator("body").ariaSnapshot(), /link "Directions"/);
        const visited = new Set();
        for (let i = 0; i < 40; i++) {
          await page.keyboard.press("Tab");
          const focus = await page.evaluate(() => ({
            index: [...document.querySelectorAll("*")].indexOf(document.activeElement),
            text: document.activeElement.textContent.trim(),
            href: document.activeElement.getAttribute("href"),
          }));
          assert.notEqual(focus.text, "Directions");
          assert(!focus.href?.includes(mapOrigin));
          if (visited.has(focus.index)) break;
          visited.add(focus.index);
        }
      });
    }
    assert.equal(activationErrors.length, 0, activationErrors.join(" | "));
  });

  await test("PERF-1 Measures talk-page LCP, INP, and CLS on five cold loads per profile", async () => {
    console.log(`PERF-1 Chromium ${browsers.chromium.version()} on ${machine()}, ${Math.round(totalmem() / 2 ** 30)} GiB RAM (${Math.round(freemem() / 2 ** 20)} MiB free)`);
    for (const mobile of [false, true]) {
      const samples = [];
      for (let load = 0; load < 5; load++) {
        await openPage(mobile ? profiles[3] : profiles[0], "organizer", async (page, context) => {
          await context.addInitScript(() => {
            const metrics = { lcp: null, interactions: [], shifts: [] };
            window.qaVitals = metrics;
            new PerformanceObserver((list) => {
              metrics.lcp = list.getEntries().at(-1).startTime;
            }).observe({ type: "largest-contentful-paint", buffered: true });
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                if (entry.interactionId || entry.entryType === "first-input") metrics.interactions.push(entry.duration);
              }
            }).observe({ type: "event", buffered: true, durationThreshold: 16 });
            new PerformanceObserver((list) => {
              metrics.interactions.push(...list.getEntries().map((entry) => entry.duration));
            }).observe({ type: "first-input", buffered: true });
            new PerformanceObserver((list) => {
              metrics.shifts.push(...list.getEntries().filter((entry) => !entry.hadRecentInput).map(({ startTime, value }) => [startTime, value]));
            }).observe({ type: "layout-shift", buffered: true });
          });
          const cdp = await context.newCDPSession(page);
          await cdp.send("Network.enable");
          await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
          if (mobile) {
            await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
            await cdp.send("Network.emulateNetworkConditions", {
              offline: false, latency: 150, downloadThroughput: 1600000 / 8, uploadThroughput: 750000 / 8,
            });
          }
          const requests = [];
          page.on("request", (request) => {
            if (mapRequest(request) || /\/directions(?:[/?#]|$)/i.test(request.url())) requests.push(request);
          });
          await observeProvider(context);
          await openTalk(page, standard);
          assert.equal(await storedLocation(page).innerText(), destination);
          const link = await linkOn(page);
          await storedLocation(page).click();
          await page.waitForFunction(() => window.qaVitals.lcp !== null && window.qaVitals.interactions.length > 0);
          assert.equal(requests.length, 0);
          const snapshot = await page.evaluate(() => window.qaVitals);
          await activate(page, () => link.click({ noWaitAfter: true }));
          await page.getByText(providerMarker).waitFor();
          assert(snapshot?.lcp !== null && snapshot?.interactions.length > 0, "Missing LCP or INP measurement");
          let cls = 0;
          let windowStart = -Infinity;
          let previous = -Infinity;
          let current = 0;
          for (const [time, score] of snapshot.shifts) {
            if (time - previous >= 1000 || time - windowStart >= 5000) {
              windowStart = time;
              current = 0;
            }
            previous = time;
            current += score;
            cls = Math.max(cls, current);
          }
          samples.push([snapshot.lcp, Math.max(...snapshot.interactions), cls]);
        }, mobile ? { viewport: { width: 390, height: 844 } } : {});
      }
      const p75 = (column) => samples.map((values) => values[column]).sort((a, b) => a - b)[3];
      const [lcp, inp, cls] = [p75(0), p75(1), p75(2)];
      console.log(`PERF-1 ${mobile ? "390×844, 4× CPU, 150 ms, 1.6 Mbit/s down, 750 kbit/s up" : "desktop, unthrottled"}: p75 LCP ${lcp} ms, INP ${inp} ms, CLS ${cls}`);
      assert(lcp <= 2500 && inp <= 200 && cls <= 0.1, "Talk-page Web Vitals exceed the locked thresholds");
    }
  });
} finally {
  const closed = await Promise.allSettled(Object.values(browsers).map((browser) => browser.close()));
  for (const failure of closed.filter((result) => result.status === "rejected")) record("FAIL", "Browser teardown", failure.reason.message);
  if (relay?.listening) {
    relay.close();
    relay.closeAllConnections();
    for (const socket of fixtureTunnels) socket.destroy();
    await once(relay, "close");
  }
  for (const release of cleanup.reverse()) {
    try {
      await release();
    } catch (error) {
      record("FAIL", "Synthetic fixture teardown", error.message);
    }
  }
}

console.log(`Directions browser checks: ${totals.PASS} passed, ${totals.FAIL} failed, ${totals["NOT RUN"]} unavailable`);
process.exitCode = totals.FAIL || totals["NOT RUN"] ? 1 : 0;
