// node testing/scripts/check.mjs -> verifies k6, the backend on BASE_URL, its rate limiter and that seeded files exist. Read-only.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const base = (process.env.K6_BASE_URL || "http://localhost:5000").replace(/\/+$/, "");
let bad = 0;
const line = (ok, msg) => { console.log(`${ok ? "[ok]  " : "[FAIL]"} ${msg}`); if (!ok) bad++; };

const k6 = spawnSync("k6", ["version"], { encoding: "utf8" });
line(k6.status === 0, k6.status === 0 ? k6.stdout.trim() : "k6 not found (https://grafana.com/docs/k6/latest/set-up/install-k6/)");
line(fs.existsSync(path.join(root, "testing", "config", "seed-manifest.json")), "seed manifest present (node testing/scripts/seed.mjs)");
if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(base)) line(false, `K6_BASE_URL must be localhost (got ${base})`);
try {
  const r = await fetch(`${base}/`, { signal: AbortSignal.timeout(5000) });
  const body = await r.text();
  line(r.status === 200 && body.includes("shohorOS server is running"), `backend answers on ${base} (status ${r.status})`);
  const pol = r.headers.get("ratelimit-policy");
  const lim = pol ? Number((/(?:^|;)\s*q\s*=\s*(\d+)/.exec(pol) || /^\s*(\d+)\s*;/.exec(pol) || [])[1]) || null : null;
  const min = Number(process.env.K6_MIN_RATE_LIMIT || 5000);
  line(lim === null || lim >= min, lim === null ? "no rate-limit header visible (limiter off or different config)" : `global rate limit: ${pol} (needs >= ${min} per window for load tests)`);
} catch (e) {
  line(false, `backend not reachable on ${base}: ${e.message}`);
}
process.exit(bad ? 1 : 0);
