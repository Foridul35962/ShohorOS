import { Trend, Rate, Counter } from 'k6/metrics';

// Rates
export const authFailureRate = new Rate('auth_failure_rate'); // unexpected login failures
export const workflowFailureRate = new Rate('workflow_failure_rate'); // business workflow step failures
export const authzViolationRate = new Rate('authz_violation_rate'); // a forbidden request that was NOT rejected

// Counters
export const poolExhausted = new Counter('pool_exhausted'); // single-use seed pool ran out (iteration skipped)
export const staleSeed = new Counter('stale_seed_skips'); // inspections skipped: seed is from another Dhaka day
export const authRateLimited = new Counter('auth_rate_limited'); // logins answered 429 by the backend's limiter (not counted as failures)
export const workflowsCompleted = new Counter('workflows_completed');
export const knownInvalidToken500 = new Counter('known_issue_invalid_token_500'); // backend returns 500 for bad JWT
export const knownCrossDistrictOfficerRead = new Counter('known_issue_cross_district_officer_read'); // officer of another district can read a project (backend checks departmentId only)

// HTTP status distribution (counted for every API call made through helpers/http.js and the setup logins)
export const status2xx = new Counter('http_status_2xx');
export const status3xx = new Counter('http_status_3xx');
export const status4xx = new Counter('http_status_4xx');
export const status429 = new Counter('http_status_429'); // subset of 4xx: rate limiter rejections
export const status5xx = new Counter('http_status_5xx');
export const statusNetwork = new Counter('http_status_network_error'); // status 0: timeout / connection refused

export function recordStatus(res) {
  const s = res && res.status;
  if (!s) statusNetwork.add(1);
  else if (s < 300) status2xx.add(1);
  else if (s < 400) status3xx.add(1);
  else if (s < 500) { status4xx.add(1); if (s === 429) status429.add(1); }
  else status5xx.add(1);
}

// Trends (ms)
export const loginDuration = new Trend('login_duration', true);
export const lifecycleDuration = new Trend('workflow_lifecycle_duration', true);

const GROUPS = [
  'auth', 'issues', 'moderator', 'admin', 'contractor', 'staff', 'officer', 'inspector',
  'notifications', 'dashboard', 'upload', 'auctions', 'projects',
];
const trends = {};
GROUPS.forEach((g) => {
  trends[g] = new Trend(`api_duration_${g}`, true);
});

/** Record the duration of a response in the per-API-group trend. */
export function recordApi(group, res) {
  recordStatus(res);
  const t = trends[group];
  if (t && res && res.timings) t.add(res.timings.duration);
}
export const API_GROUPS = GROUPS;
