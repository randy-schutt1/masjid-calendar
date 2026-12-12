// Runs e2e/talk-directions.mjs (the 14 directions checks) from a clean checkout.
//
//   npm run test:directions        (a few minutes: it builds two copies of the app)
//
// 1. Builds this checkout (the candidate) and serves it on TALK_DIRECTIONS_PORT (default 4931).
// 2. Makes a temporary git worktree of the base ref (TALK_DIRECTIONS_BASE_REF, default origin/main),
//    clones node_modules into it with `cp -cR` (nothing is downloaded), copies .env.local,
//    builds it and serves it on TALK_DIRECTIONS_BASE_PORT (default 4935). SEC-3 compares the two.
// 3. Runs the checks with the loopback relay on TALK_DIRECTIONS_RELAY_PORT (default 4937).
// 4. Stops only the servers it started and removes the worktree, also when something fails.
// Local Supabase only (from .env.local), like the other suites.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { copyFileSync, createWriteStream, existsSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { portFree } from "./talk-ics-lib.mjs";

const root = resolve(import.meta.dirname, "..");
const num = (name, fallback) => Number(process.env[name] ?? fallback);
const PORT = num("TALK_DIRECTIONS_PORT", 4931);
const BASE_PORT = num("TALK_DIRECTIONS_BASE_PORT", 4935);
const RELAY_PORT = num("TALK_DIRECTIONS_RELAY_PORT", 4937);
const BASE_REF = process.env.TALK_DIRECTIONS_BASE_REF ?? "origin/main";
const stamp = Date.now();
const work = mkdtempSync(join(tmpdir(), "talk-directions-"));
const baseDir = join(work, "base");
const children = [];
let worktreeMade = false;
let code = 1;

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

function cleanup() {
  for (const c of children) {
    if (c.exitCode === null) {
      c.kill("SIGTERM");
      console.log(`stopped PID ${c.pid}`);
    }
  }
  if (worktreeMade) {
    try { git("worktree", "remove", "--force", baseDir); } catch (e) { console.error("worktree remove failed:", e.message); }
    try { git("worktree", "prune"); } catch {}
  }
  rmSync(work, { recursive: true, force: true });
}

function build(cwd, env, label) {
  console.log(`building ${label}…`);
  const r = spawnSync(process.execPath, [join(cwd, "node_modules/next/dist/bin/next"), "build"], { cwd, env, encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`${label} build failed:\n${(r.stdout ?? "").slice(-1500)}\n${(r.stderr ?? "").slice(-1500)}`);
}

async function serve(cwd, env, port, build, logFile, label) {
  const log = createWriteStream(logFile);
  const child = spawn(process.execPath, [join(cwd, "node_modules/next/dist/bin/next"), "start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd, env, stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });
  console.log(`started ${label} PID ${child.pid} on ${port}`);
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`http://localhost:${port}/version.json`);
      if (r.ok && (await r.json()).build === build) return;
    } catch {}
    await sleep(200);
  }
  throw new Error(`${label} did not come up on ${port} (see ${logFile})`);
}

process.on("SIGINT", () => { cleanup(); process.exit(130); });
process.on("SIGTERM", () => { cleanup(); process.exit(143); });

try {
  for (const [name, p] of [["TALK_DIRECTIONS_PORT", PORT], ["TALK_DIRECTIONS_BASE_PORT", BASE_PORT], ["TALK_DIRECTIONS_RELAY_PORT", RELAY_PORT]]) {
    if (!(await portFree(p))) throw new Error(`port ${p} is busy: pick another with ${name}`);
  }
  if (!existsSync(join(root, ".env.local"))) throw new Error("needs the local Supabase from .env.local");
  if (!existsSync(join(root, "node_modules"))) throw new Error("node_modules is missing: run npm ci first");

  // Base build: a temporary worktree, node_modules cloned (copy-on-write), never downloaded.
  git("rev-parse", "--verify", `${BASE_REF}^{commit}`);
  console.log(`preparing base ${BASE_REF} (${git("rev-parse", "--short", `${BASE_REF}^{commit}`)})…`);
  git("worktree", "add", "--detach", baseDir, BASE_REF);
  worktreeMade = true;
  execFileSync("cp", ["-cR", join(root, "node_modules"), join(baseDir, "node_modules")]);
  copyFileSync(join(root, ".env.local"), join(baseDir, ".env.local"));

  const relayUrl = `http://127.0.0.1:${RELAY_PORT}`;
  const candBuild = `directions-green-${stamp}`;
  const baseBuild = `directions-base-${stamp}`;
  const candEnv = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: relayUrl, BUILD_ID: candBuild };
  const baseEnv = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: relayUrl, BUILD_ID: baseBuild };
  build(root, candEnv, "candidate");
  build(baseDir, baseEnv, "base");
  const candLog = join(work, "candidate.log");
  const baseLog = join(work, "base.log");
  await serve(root, candEnv, PORT, candBuild, candLog, "candidate");
  await serve(baseDir, baseEnv, BASE_PORT, baseBuild, baseLog, "base");

  const tests = spawn(
    "/usr/bin/caffeinate",
    ["-i", join(homedir(), ".claude/skills/preflight/bin/with-timeout.sh"), "600", process.execPath, join(root, "e2e/talk-directions.mjs")],
    {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        TALK_DIRECTIONS_URL: `http://localhost:${PORT}`,
        TALK_DIRECTIONS_BUILD: candBuild,
        TALK_DIRECTIONS_BASE_URL: `http://localhost:${BASE_PORT}`,
        TALK_DIRECTIONS_BASE_BUILD: baseBuild,
        TALK_DIRECTIONS_LOG: candLog,
        TALK_DIRECTIONS_BASE_LOG: baseLog,
        TALK_DIRECTIONS_RELAY_PORT: String(RELAY_PORT),
      },
    },
  );
  code = await new Promise((res) => tests.on("exit", (c) => res(c ?? 1)));
} catch (e) {
  console.error(e.message ?? e);
  code = 1;
} finally {
  cleanup();
}
console.log(`test:directions exit ${code}`);
process.exit(code);
