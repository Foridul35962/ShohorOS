import { settings } from '../config/config.js';

// Initial, deliberately generous-but-meaningful thresholds. Override with K6_P95_MS / K6_P99_MS / K6_FAIL_RATE.
const PROFILES = {
  smoke: { p95: 1000, p99: 2000, fail: 0.01, checks: 0.98, auth: 0.01, wf: 0.05, dash: 2000 },
  load: { p95: 800, p99: 1500, fail: 0.01, checks: 0.95, auth: 0.01, wf: 0.05, dash: 1500 },
  stress: { p95: 2500, p99: 5000, fail: 0.05, checks: 0.90, auth: 0.05, wf: 0.15, dash: 4000 },
  spike: { p95: 3000, p99: 6000, fail: 0.10, checks: 0.85, auth: 0.10, wf: 0.20, dash: 5000 },
  soak: { p95: 800, p99: 1500, fail: 0.01, checks: 0.95, auth: 0.01, wf: 0.05, dash: 1500 },
  'role-based': { p95: 1200, p99: 2500, fail: 0.02, checks: 0.95, auth: 0.02, wf: 0.08, dash: 2000 },
};

export function thresholdsFor(profile) {
  const p = PROFILES[profile] || PROFILES.load;
  const p95 = settings.p95 || p.p95;
  const p99 = settings.p99 || p.p99;
  const fail = settings.failRate || p.fail;
  return {
    http_req_duration: [`p(95)<${p95}`, `p(99)<${p99}`],
    http_req_failed: [`rate<${fail}`],
    checks: [`rate>${p.checks}`],
    auth_failure_rate: [`rate<${p.auth}`],
    workflow_failure_rate: [`rate<${p.wf}`],
    authz_violation_rate: ['rate==0'], // a missing authorization check is always a failure
    api_duration_dashboard: [`p(95)<${p.dash}`],
    api_duration_auth: [`p(95)<${Math.max(p95, 1500)}`], // bcrypt login is CPU heavy by design
  };
}
