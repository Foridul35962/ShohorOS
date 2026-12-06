// Authentication: login, cookie flags, invalid credentials, forged/expired tokens, logout,
// Registration / OTP / forgot-password are NOT exercised: they send e-mail through Brevo (no credentials, no real mail).
import http from 'k6/http';
import { group, check } from 'k6';
import { manifest, settings, capLanes, PASSWORD, API } from '../config/config.js';
import { get, post } from '../helpers/http.js';
import { login, tokenOf, forgeJwt, forgedClaims, hasTokenSecret } from '../helpers/auth.js';
import { tokenCookieAttributes, cookieCleared } from '../helpers/cookies.js';
import { expectOk, expectError, expectRejectedToken, expectTrue } from '../helpers/checks.js';
import { takeFromPool } from '../helpers/pool.js';
import { uniqueIdentity } from '../helpers/data-generator.js';
import { bootstrap, iterationNo, think, mergeAccounts } from '../helpers/session.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

// The backend allows 10 auth actions per e-mail per 30 minutes (Redis authLimit:<email>). Each authtest account is
// therefore used for at most LOGINS_PER_ACCOUNT fresh logins per run; after that the login steps are skipped.
const LOGINS_PER_ACCOUNT = 2;

const primaryRoleAccounts = () => {
  const u = manifest.users;
  return [u.citizens[0], u.moderators[0], u.officers.ROAD, u.admins[0], u.contractors[0], u.staff.inProgress[0], u.inspectors.inspection[0]];
};
const ROLE_OF = ['citizen', 'moderator', 'department-officer', 'city-admin', 'contractor', 'project-staff', 'inspector'];

export function authAccounts() {
  return mergeAccounts(primaryRoleAccounts().map((u) => u.email));
}

export function authFlow(data) {
  const n = iterationNo();
  const accounts = primaryRoleAccounts();
  const pool = manifest.users.authTest;
  const citizen = manifest.users.citizens[0];
  const secret = hasTokenSecret() ? undefined : null; // undefined => K6_TOKEN_SECRET; null => not configured

  group('auth: tokens issued for all 7 roles are valid', () => {
    accounts.forEach((acc, i) => {
      expectOk(get('/auth/me', { token: tokenOf(data, acc.email) }), `GET /auth/me (${ROLE_OF[i]})`, {
        validate: { 'role matches': (d) => d.role === ROLE_OF[i], 'no password in response': (d) => d.password === undefined, 'district present': (d) => typeof d.district === 'string' },
      });
    });
  });
  think();

  group('auth: fresh login, cookie flags and logout', () => {
    const idx = n % pool.length;
    if (Math.floor(n / pool.length) >= LOGINS_PER_ACCOUNT) {
      takeFromPool([], 0); // login budget for this run is used up
      return;
    }
    const acc = pool[idx];
    const r = login(acc.email, PASSWORD);
    if (r.rateLimited) return; // the backend's auth limiter answered 429 (counted in auth_rate_limited)
    const c = tokenCookieAttributes(r.res);
    check(r.res, {
      'cookie: httpOnly': () => c.httpOnly,
      'cookie: Secure': () => c.secure,
      'cookie: SameSite=None': () => c.sameSite === 'none',
      'cookie: max-age 10 days': () => c.maxAge === 864000,
    });
    if (!r.token) return;
    expectOk(get('/auth/me', { token: r.token }), 'GET /auth/me (fresh token)', { validate: { 'same user': (d) => d.email === acc.email } });
    const out = http.get(`${API}/auth/logout`, { headers: { Cookie: `token=${r.token}` }, tags: { name: 'GET /api/auth/logout' } });
    check(out, { 'logout: 200': (x) => x.status === 200, 'logout: cookie cleared': (x) => cookieCleared(x) });
  });
  think();

  group('auth: invalid credentials', () => {
    const acc = pool[(n + 7) % pool.length];
    expectError(post('/auth/login', { json: { email: `k6.nobody.${n}.${Date.now()}@test.shohoros.local`, password: PASSWORD }, expect: [404], name: 'POST /api/auth/login (unknown user)' }), 404, 'unknown user');
    // wrong password consumes the e-mail's limit, so use the reserved tail of the authtest pool and a low frequency
    if (n % 25 === 0) expectError(post('/auth/login', { json: { email: acc.email, password: 'WrongPassword1!' }, expect: [400, 429], name: 'POST /api/auth/login (wrong password)' }), [400, 429], 'wrong password (429 once the e-mail auth limit is used up)');
    expectError(post('/auth/login', { json: { email: `not-an-email-${n}-${Date.now()}`, password: PASSWORD }, expect: [400, 404], name: 'POST /api/auth/login (malformed email)' }), [400, 404], 'malformed email');
    expectError(post('/auth/login', { json: {}, expect: [400, 404, 429], name: 'POST /api/auth/login (empty body)' }), [400, 404, 429], 'missing credentials (429 once the shared authLimit:undefined key is exhausted)');
    const inj = post('/auth/login', { json: { email: { $ne: null }, password: { $ne: null } }, expect: [400, 404, 429, 500], name: 'POST /api/auth/login (operator injection)' });
    check(inj, { 'NoSQL operator injection does not log in': (r) => r.status !== 200 && !r.cookies.token });
  });

  group('auth: forged, expired and malformed tokens', () => {
    const u = { _id: citizen.id, role: 'citizen', district: 'Dhaka' };
    const now = Math.floor(Date.now() / 1000);
    if (secret !== null) expectRejectedToken(get('/auth/me', { token: forgeJwt(forgedClaims(u, { exp: now - 60 }), secret), expect: [401, 500] }), 'expired token');
    expectRejectedToken(get('/auth/me', { token: forgeJwt(forgedClaims(u), 'some-other-secret'), expect: [401, 500] }), 'bad signature');
    expectRejectedToken(get('/auth/me', { token: 'not.a.jwt', expect: [401, 500] }), 'garbage token');
    if (secret !== null) expectRejectedToken(get('/auth/me', { token: `${forgeJwt(forgedClaims(u), secret).split('.').slice(0, 2).join('.')}.`, expect: [401, 500] }), 'unsigned token (empty signature)');
    if (secret !== null) expectError(get('/auth/me', { token: forgeJwt(forgedClaims(u, { userId: undefined }), secret), expect: [401] }), 401, 'valid signature but no userId', { authz: true });
    if (secret !== null) expectError(get('/auth/me', { token: forgeJwt(forgedClaims(u, { role: 'superadmin' }), secret), expect: [401] }), 401, 'valid signature but unknown role', { authz: true });
    if (secret !== null) expectError(get('/auth/me', { token: forgeJwt(forgedClaims(u, { district: undefined }), secret), expect: [403] }), 403, 'valid signature but no district', { authz: true });
    if (secret !== null) expectError(get('/auth/me', { token: forgeJwt(forgedClaims(u, { userId: 'not-an-object-id' }), secret), expect: [401] }), 401, 'valid signature but malformed userId', { authz: true });
    // privilege escalation: a citizen's id with an admin role claim signed with a wrong key must never reach admin routes
    expectRejectedToken(get('/admin/all-member', { token: forgeJwt(forgedClaims({ _id: citizen.id, role: 'city-admin', district: 'Dhaka' }), 'attacker-secret'), expect: [401, 500] }), 'forged admin token');
    // header-based auth is not supported: the Authorization header alone must not authenticate
    const h = http.get(`${API}/auth/me`, { headers: { Authorization: `Bearer ${tokenOf(data, citizen.email)}` }, responseCallback: http.expectedStatuses(401), tags: { name: 'GET /api/auth/me (bearer header only)' } });
    check(h, { 'Authorization header alone is rejected (401)': (r) => r.status === 401 });
    expectError(get('/auth/me', { expect: [401] }), 401, 'no token', { authz: true });
  });
  think();



}

export const options = baseOptions('smoke', {
  auth: { executor: 'constant-vus', vus: capLanes(settings.vus || 2), duration: settings.duration || '30s', exec: 'authFlow' },
});
export function setup() {
  return bootstrap(authAccounts());
}
export default function (data) {
  authFlow(data);
}
export const handleSummary = makeHandleSummary('auth');
