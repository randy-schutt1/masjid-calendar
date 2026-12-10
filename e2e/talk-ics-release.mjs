// The standing release checks of the "Add to calendar" test plan that run on
// this machine (docs/test-plan/release-checks.md and the scans in security.md).
//
//   node e2e/talk-ics-release.mjs [--skip-update]
//
// SEC-5 / SEC-6: dependency and secret scan. A scanner that is not installed
//   is reported NOT RUN and counts as a failure, never a pass.
// REL-1: npm test, lint and typecheck. (Pull request check runs: read with `gh`, not here.)
// REL-2: npm run test:update and npm run test:tour. (`./start.sh` and the control on the page: e2e/talk-ics.mjs.)
// REL-3: version, CHANGELOG, no migration, no new env var names, env files ignored.
//   Version and CHANGELOG are release-engineer's step, so these fail until then.
//   (The Vercel env var list needs the Vercel CLI: `vercel env ls`, read by release-engineer.)
// Local Supabase only. Ports 4713 and (UPDATE_PORT, default 3039) must be free.
import { execSync, spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";

let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const run = (cmd, timeout = 600) => {
  const r = spawnSync("bash", ["-c", `${homedir()}/.claude/skills/preflight/bin/with-timeout.sh ${timeout} ${cmd}`], { encoding: "utf8", maxBuffer: 1 << 28 });
  return { code: r.status, out: (r.stdout ?? "") + (r.stderr ?? "") };
};
const tail = (s, n = 2) => s.trim().split("\n").slice(-n).join(" | ");

// SEC-5, SEC-6
// SECURITY_SCAN overrides the path (the skill is not installed under ~/.claude/skills/build yet on every machine).
const scan = [process.env.SECURITY_SCAN, `${homedir()}/.claude/skills/build/bin/security-scan.sh`].filter(Boolean).find(existsSync);
if (!scan) {
  check("SEC-5 dependency scan (osv-scanner)", false, "NOT RUN: security-scan.sh not found");
  check("SEC-6 secret scan (gitleaks)", false, "NOT RUN: security-scan.sh not found");
} else {
  const r = run(`${scan} . docs/build/scans`, 1300);
  const lineFor = (w) => r.out.split("\n").find((l) => new RegExp(`^(PASS|FAIL|NOT RUN)\\s+${w}`).test(l)) ?? "";
  check("SEC-5 dependency scan (osv-scanner)", lineFor("deps").startsWith("PASS"), lineFor("deps") || tail(r.out));
  check("SEC-6 secret scan (gitleaks)", lineFor("secrets").startsWith("PASS"), lineFor("secrets") || tail(r.out));
}

// REL-1
for (const [name, cmd] of [["npm test", "npm test"], ["lint", "npm run lint"], ["typecheck", "npm run typecheck"]]) {
  const r = run(cmd, 600);
  check(`REL-1 ${name}: 0 failures`, r.code === 0, tail(r.out));
}

// REL-2
if (!process.argv.includes("--skip-update")) {
  const u = run("npm run test:update", 900);
  check("REL-2 npm run test:update: all checks pass", u.code === 0 && !/^FAIL/m.test(u.out), tail(u.out));
}
{
  // test:update leaves a finished production build in .next; serve it for the tour.
  const PORT = 4713;
  const server = spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { stdio: "ignore" });
  try {
    for (let i = 0; i < 100; i++) {
      if (await fetch(`http://127.0.0.1:${PORT}/version.json`).then((r) => r.ok).catch(() => false)) break;
      await sleep(200);
    }
    const t = run(`npm run test:tour -- http://127.0.0.1:${PORT}`, 900);
    check("REL-2 npm run test:tour: organizer and speaker, iPhone and desktop, pass", t.code === 0 && !/^FAIL/m.test(t.out), tail(t.out));
  } finally {
    server.kill("SIGTERM"); // only the process this script started
  }
}

// REL-3
{
  const version = JSON.parse(readFileSync("package.json", "utf8")).version;
  check("REL-3 package.json version is exactly 0.2.0", version === "0.2.0", version);
  const log = existsSync("CHANGELOG.md") ? readFileSync("CHANGELOG.md", "utf8") : "";
  check("REL-3 CHANGELOG.md has a dated 0.2.0 entry that mentions Add to calendar", /0\.2\.0[^\n]*\d{4}-\d{2}-\d{2}/.test(log) && /Add to calendar/.test(log), existsSync("CHANGELOG.md") ? "" : "no CHANGELOG.md");
  const mig = execSync("git diff origin/main --stat -- supabase/migrations", { encoding: "utf8" }).trim() + execSync("git status --porcelain supabase/migrations", { encoding: "utf8" }).trim();
  check("REL-3 supabase/migrations: 0 files added, changed or removed", mig === "", mig);
  const added = execSync("git diff origin/main -U0 -- src e2e next.config.ts", { encoding: "utf8" }).split("\n").filter((l) => /^\+/.test(l) && /process\.env\.([A-Z_]+)/.test(l) && !/e2e|loadEnvFile/.test(l));
  const names = new Set(added.flatMap((l) => [...l.matchAll(/process\.env\.([A-Z_]+)/g)].map((m) => m[1])));
  const known = new Set(["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_TIME_ZONE", "NEXT_PUBLIC_SITE_NAME", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_BUILD", "NODE_ENV", "BUILD_ID"]);
  const fresh = [...names].filter((n) => !known.has(n));
  check("REL-3 no new environment variable name in the code", fresh.length === 0, fresh.join(","));
  const ignored = spawnSync("git", ["check-ignore", ".env", ".env.local"], { encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean);
  check("REL-3 .env and .env.local are ignored by git", ignored.includes(".env.local") && ignored.includes(".env"), ignored.join(","));
}

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
