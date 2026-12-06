// Moderator role: review queues (citizens, contractor companies), accept/reject issues, authz and validation.
import { group } from 'k6';
import { manifest, settings, capLanes } from '../config/config.js';
import { get, post } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectError } from '../helpers/checks.js';
import { takeFromPool } from '../helpers/pool.js';
import { bootstrap, laneIndex, iterationNo, think, emailsOf } from '../helpers/session.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

export function moderatorAccounts() {
  return emailsOf(manifest.users.moderators).concat(emailsOf(manifest.users.ctgModerators));
}

export function moderatorFlow(data) {
  const n = iterationNo();
  const mods = manifest.users.moderators;
  const me = mods[laneIndex() % mods.length];
  const token = tokenOf(data, me.email);
  const ctgToken = tokenOf(data, manifest.users.ctgModerators[0].email);

  group('moderator: dashboard and review queues', () => {
    expectOk(get('/auth/me', { token }), 'GET /auth/me', { validate: { 'role moderator': (d) => d.role === 'moderator' } });
    expectOk(get('/dashboard/moderator', { token }), 'GET /dashboard/moderator');
    expectOk(get('/moderator/request-citizen', { token }), 'GET /moderator/request-citizen', {
      validate: { 'pagination': (d) => !!d.pagination && d.pagination.currentPage === 1 },
    });
    expectOk(get('/moderator/request-citizen', { token, query: { page: 2 }, name: 'GET /api/moderator/request-citizen?page' }), 'citizen requests page 2');
    expectOk(get('/moderator/request-constractor', { token }), 'GET /moderator/request-constractor', {
      validate: { 'pagination': (d) => !!d.pagination },
    });
  });
  think();

  group('moderator: moderate issues', () => {
    const id = takeFromPool(manifest.issues.moderationIssueIds, n);
    if (!id) return;
    if (n % 3 === 2) {
      expectOk(post('/moderator/reject-issue', { token, json: { issueId: id } }), 'POST /moderator/reject-issue');
    } else {
      expectOk(post('/moderator/accept-issue', { token, json: { issueId: id, priority: (n % 5) + 1 } }), 'POST /moderator/accept-issue', {
        validate: { 'echoes issue and priority': (d) => d.issueId === id && d.priority === (n % 5) + 1 },
      });
    }
  });
  think();


  think();

  group('moderator: validation and authorization negatives', () => {
    expectError(post('/moderator/accept-issue', { token, json: { issueId: manifest.issues.reportedIssueId, priority: 9 }, expect: [400] }), 400, 'invalid priority');
    expectError(post('/moderator/accept-issue', { token, json: { priority: 3 }, expect: [400] }), 400, 'missing issue id');
    expectError(post('/moderator/accept-issue', { token, json: { issueId: 'xyz', priority: 3 }, expect: [400] }), 400, 'malformed issue id');
    expectError(post('/moderator/accept-issue', { token, json: { issueId: '000000000000000000000001', priority: 3 }, expect: [404] }), 404, 'unknown issue');
    expectError(post('/moderator/reject-citizen', { token, json: { requestId: manifest.issues.citizenRequestIds[0] }, expect: [400] }), 400, 'reject needs reason');
    expectError(post('/moderator/accept-citizen', { token, json: { requestId: 'bad' }, expect: [400] }), 400, 'malformed request id');
    // other-district moderator must not be able to touch this district's pending issue
    expectError(post('/moderator/accept-issue', { token: ctgToken, json: { issueId: manifest.issues.reportedIssueId, priority: 2 }, expect: [404, 403] }), [404, 403], 'other-district moderator cannot accept', { authz: true });
    ['/admin/all-member', '/officer/projects', '/contractor/issues', '/dashboard/city-admin'].forEach((p) =>
      expectError(get(p, { token, expect: [403] }), 403, `moderator forbidden ${p}`, { authz: true }));
    expectError(post('/moderator/accept-issue', { json: { issueId: manifest.issues.reportedIssueId, priority: 2 }, expect: [401] }), 401, 'unauthenticated', { authz: true });
  });
}

export const options = baseOptions('smoke', {
  moderator: { executor: 'constant-vus', vus: capLanes(settings.vus || 2), duration: settings.duration || '20s', exec: 'moderatorFlow' },
});
export function setup() {
  return bootstrap(moderatorAccounts());
}
export default function (data) {
  moderatorFlow(data);
}
export const handleSummary = makeHandleSummary('moderator');
