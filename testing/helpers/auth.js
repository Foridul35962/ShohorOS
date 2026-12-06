import http from 'k6/http';
import crypto from 'k6/crypto';
import encoding from 'k6/encoding';
import { check, sleep } from 'k6';
import { API, BASE_URL, PASSWORD } from '../config/config.js';
import { environment } from '../config/environments.js';
import { extractToken } from './cookies.js';
import { parse } from './http.js';
import { authFailureRate, loginDuration, recordApi, recordStatus, authRateLimited } from '../utils/metrics.js';

/** POST /api/auth/login. Returns { res, token, user }. Counts toward auth_failure_rate when expectSuccess. */
export function login(email, password, expectSuccess) {
  const res = http.post(`${API}/auth/login`, JSON.stringify({ email, password: password || PASSWORD }), {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'POST /api/auth/login' },
    responseCallback: http.expectedStatuses(expectSuccess === false ? { min: 400, max: 499 } : 200),
  });
  recordApi('auth', res);
  loginDuration.add(res.timings.duration);
  const token = extractToken(res);
  const body = parse(res);
  if (res.status === 429 && expectSuccess !== false) {
    // The backend allows 10 auth actions per e-mail per 30 min (and 100 requests / 15 min / IP globally). Hitting it is the
    // limiter doing its job, not a failed login: count it separately.
    authRateLimited.add(1);
    return { res, token: null, user: null, rateLimited: true };
  }
  if (expectSuccess !== false) {
    const ok = check(res, {
      'login: 200': (r) => r.status === 200,
      'login: token cookie issued': () => !!token,
      'login: user in body, no password leaked': () => !!body && !!body.data && body.data.email === email && body.data.password === undefined,
    });
    authFailureRate.add(!ok);
  }
  return { res, token, user: body && body.data };
}

export function logout(token) {
  return http.get(`${API}/auth/logout`, {
    headers: token ? { Cookie: `token=${token}` } : {},
    tags: { name: 'GET /api/auth/logout' },
  });
}

/**
 * Logs in many accounts in parallel (batches of 20) and returns { email: token }.
 * Used in setup(): each account is logged in exactly ONCE per run (the backend limits logins to
 * 10 per email per 30 minutes), then the token is shared with all VUs.
 */
export function loginMany(emails, password) {
  const unique = emails.filter((e, i) => emails.indexOf(e) === i);
  const tokens = {};
  const failures = [];
  for (let i = 0; i < unique.length; i += 20) {
    const chunk = unique.slice(i, i + 20);
    const reqs = chunk.map((email) => ({
      method: 'POST',
      url: `${API}/auth/login`,
      body: JSON.stringify({ email, password: password || PASSWORD }),
      params: { headers: { 'Content-Type': 'application/json' }, tags: { name: 'POST /api/auth/login' } },
    }));
    const responses = http.batch(reqs);
    responses.forEach((res, idx) => {
      loginDuration.add(res.timings.duration);
      recordStatus(res);
      const token = extractToken(res);
      const ok = res.status === 200 && !!token;
      authFailureRate.add(!ok);
      if (ok) tokens[chunk[idx]] = token;
      else failures.push(`${chunk[idx]} -> HTTP ${res.status}`);
    });
  }
  if (failures.length) {
    if (failures.some((f) => f.indexOf('HTTP 429') !== -1)) {
      throw new Error(`[setup] ${failures.length} login(s) failed, e.g. ${failures[0]}. HTTP 429 = the backend rate limiter (global 100 req/15 min per IP, or 10 auth actions per e-mail per 30 min). Wait up to 30 minutes (the per-e-mail window) between many back-to-back runs, or raise the limits. See README "Rate limiting".`);
    }
    throw new Error(`[setup] ${failures.length} login(s) failed, e.g. ${failures.slice(0, 3).join('; ')}. Did you run "node testing/scripts/seed.mjs" against the SAME MongoDB your backend uses?`);
  }
  return tokens;
}

export function tokenOf(data, email) {
  const t = data && data.tokens && data.tokens[email];
  if (!t) throw new Error(`No token for ${email}: account was not logged in during setup()`);
  return t;
}

// ---- JWT forging (negative tests only) ----
const b64u = (o) => encoding.b64encode(JSON.stringify(o), 'rawurl');

/** HS256 JWT signed with the given secret. Mirrors the payload shape the backend issues. */
export function forgeJwt(payload, secret) {
  const h = b64u({ alg: 'HS256', typ: 'JWT' });
  const p = b64u(payload);
  const sig = crypto.hmac('sha256', secret || environment.tokenSecret, `${h}.${p}`, 'base64rawurl');
  return `${h}.${p}.${sig}`;
}

export function forgedClaims(user, extra) {
  const now = Math.floor(Date.now() / 1000);
  return Object.assign({ userId: user._id, role: user.role, district: user.district, iat: now, exp: now + 3600 }, extra || {});
}

// ---- preflight (runs in setup) ----
/**
 * Checks the live backend before any load is generated:
 *  - it answers on BASE_URL with the ShohorOS banner,
 *  - its global rate limiter (draft-8 `RateLimit-Policy` header) allows enough requests for a load test.
 * With the stock limit of 100 requests / 15 min / IP nearly every request would be answered with 429, so the run aborts
 * with an explanation (override with K6_ALLOW_RATE_LIMITED=true to test the limiter itself).
 */
export function preflight() {
  const res = http.get(`${BASE_URL}/`, { tags: { name: 'GET /' } });
  if (res.status === 0) throw new Error(`[preflight] ${BASE_URL} is not reachable. Is the backend running on that address?`);
  if (res.status === 429) throw new Error('[preflight] the backend is already answering 429 (global rate limiter exhausted). Wait 15 minutes or raise the limit; see README "Rate limiting".');
  if (res.status !== 200 || String(res.body).indexOf('shohorOS server is running') === -1) {
    throw new Error(`[preflight] ${BASE_URL}/ did not look like the ShohorOS backend (status ${res.status}).`);
  }
  const policy = res.headers['Ratelimit-Policy'] || res.headers['RateLimit-Policy'] || '';
  // draft-8 structured header: `"100-in-15min"; q=100; w=900; pk=:...:`  (older drafts: `100;w=900`)
  const q = /(?:^|;)\s*q\s*=\s*(\d+)/.exec(policy) || /^\s*(\d+)\s*;/.exec(policy);
  const w = /(?:^|;)\s*w\s*=\s*(\d+)/.exec(policy);
  const m = q && w ? [null, q[1], w[1]] : null;
  const limit = m ? Number(m[1]) : null;
  const windowSec = m ? Number(m[2]) : null;
  if (limit !== null && limit < environment.minRateLimit && !environment.allowRateLimited) {
    throw new Error(
      `[preflight] the backend allows only ${limit} requests per ${windowSec}s per IP (express-rate-limit in server/src/app.ts). ` +
        'A load test from this machine would be rejected with HTTP 429 almost immediately, so it was not started. ' +
        'Raise/disable the limit for your test deployment (see README, section "Rate limiting") or set K6_ALLOW_RATE_LIMITED=true to run anyway.'
    );
  }
  return { rateLimit: limit, windowSeconds: windowSec };
}

/** True when the Cookie-less token helper was configured with the backend JWT secret (negative tests only). */
export const hasTokenSecret = () => !!environment.tokenSecret;

// ---- fake Cloudinary / Brevo service (only with K6_THIRD_PARTY=true) ----
/** Latest OTP the backend "e-mailed" to `to`, read from the fake Brevo service (mocks/fake-services.mjs). */
export function waitForMail(to, tries) {
  for (let i = 0; i < (tries || 15); i++) {
    const r = http.get(`${environment.mockUrl}/__mock/mail?to=${encodeURIComponent(String(to).toLowerCase())}`, { tags: { name: 'GET /__mock/mail' } });
    const b = r.status === 200 ? r.json() : null;
    if (b && b.latest && b.latest.otp) return b.latest.otp;
    sleep(0.2);
  }
  return null;
}

function mockHealth() {
  const r = http.get(`${environment.mockUrl}/__mock/health`, { tags: { name: 'GET /__mock/health' } });
  if (r.status !== 200) {
    throw new Error(`[preflight] K6_THIRD_PARTY=true but the fake services are not reachable on ${environment.mockUrl}. Start testing/mocks/fake-services.mjs and publish its port on localhost (see README).`);
  }
  return r.json();
}

/**
 * Proves the backend really talks to the FAKE services before any mail/upload flow runs, so nothing can reach the real ones:
 *  - forget-pass for a spare seeded account must make a mail show up in the fake Brevo mailbox,
 *  - change-profile-pic for a spare seeded citizen must increase the fake Cloudinary upload counter.
 * If either does not happen the run aborts.
 */
export function thirdPartyPreflight(probeCitizenEmail, probeToken, probeMailEmail, imageFile) {
  const before = mockHealth();
  http.post(`${API}/auth/forget-pass`, JSON.stringify({ email: probeMailEmail }), { headers: { 'Content-Type': 'application/json' }, tags: { name: 'POST /api/auth/forget-pass (probe)' } });
  if (!waitForMail(probeMailEmail, 25)) {
    throw new Error('[preflight] the backend did not send its e-mail to the fake Brevo service. Set BREVO_API_URL on the test deployment (backend-patch/brevo-url.patch). Aborting so no mail flow runs against anything else.');
  }
  http.patch(`${API}/auth/change-profile-pic`, { profilePic: imageFile }, { headers: { Cookie: `token=${probeToken}` }, tags: { name: 'PATCH /api/auth/change-profile-pic (probe)' } });
  const after = mockHealth();
  if (after.uploads <= before.uploads) {
    throw new Error('[preflight] the backend did not upload to the fake Cloudinary service. Set CLOUDINARY_URL=cloudinary://k:s@fakecloud?upload_prefix=http://<mock-service>:9911 on the test deployment. Aborting so no upload flow runs.');
  }
  return after;
}
