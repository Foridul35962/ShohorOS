// Dashboards: every role loads its own dashboard; every other role is refused (role matrix).
import { group } from 'k6';
import { manifest, settings } from '../config/config.js';
import { get } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectError } from '../helpers/checks.js';
import { bootstrap, iterationNo, think, mergeAccounts } from '../helpers/session.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

const roles = () => {
  const u = manifest.users;
  return [
    { path: 'citizen', email: u.citizens[0].email },
    { path: 'moderator', email: u.moderators[0].email },
    { path: 'officer', email: u.officers.ROAD.email },
    { path: 'city-admin', email: u.admins[0].email },
    { path: 'contractor', email: u.contractors[0].email },
    { path: 'staff', email: u.staff.inProgress[0].email },
    { path: 'inspector', email: u.inspectors.inspection[0].email },
  ];
};

export function dashboardAccounts() {
  return mergeAccounts(roles().map((r) => r.email));
}

export function dashboardFlow(data) {
  const all = roles();
  group('dashboard: own dashboard for each role', () => {
    all.forEach((r) => {
      expectOk(get(`/dashboard/${r.path}`, { token: tokenOf(data, r.email) }), `GET /dashboard/${r.path}`, {
        validate: { 'non-empty data': (d) => d !== null && typeof d === 'object' },
      });
    });
  });
  think();
  group('dashboard: cross-role access is refused', () => {
    const n = iterationNo();
    all.forEach((caller, ci) => {
      // each iteration checks a rotating subset of the 42 forbidden combinations to keep load realistic
      all.forEach((target, ti) => {
        if (ci === ti || (ci + ti + n) % 3 !== 0) return;
        expectError(get(`/dashboard/${target.path}`, { token: tokenOf(data, caller.email), expect: [403] }), 403, `${caller.path} cannot open /dashboard/${target.path}`, { authz: true });
      });
    });
    expectError(get('/dashboard/citizen', { expect: [401] }), 401, 'unauthenticated dashboard', { authz: true });
  });
}

export const options = baseOptions('smoke', {
  dashboard: { executor: 'constant-vus', vus: settings.vus || 2, duration: settings.duration || '20s', exec: 'dashboardFlow' },
});
export function setup() {
  return bootstrap(dashboardAccounts());
}
export default function (data) {
  dashboardFlow(data);
}
export const handleSummary = makeHandleSummary('dashboard');
