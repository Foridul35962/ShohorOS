// Issues (read-only browsing across roles): citizen list/detail, contractor issue board, admin issue details, moderator queues.
import { group } from 'k6';
import { manifest, settings, capLanes } from '../config/config.js';
import { get } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectError } from '../helpers/checks.js';
import { randItem, categories } from '../helpers/data-generator.js';
import { bootstrap, iterationNo, think, mergeAccounts } from '../helpers/session.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

export function issuesAccounts() {
  const u = manifest.users;
  return mergeAccounts([u.citizens[0].email, u.citizens[1].email, u.contractors[0].email, u.admins[0].email, u.moderators[0].email]);
}

export function issuesFlow(data) {
  const n = iterationNo();
  const u = manifest.users;
  const ids = manifest.issues.readIssueIds;
  const id = ids[n % ids.length];
  const citizen = tokenOf(data, u.citizens[n % 2].email);
  const contractor = tokenOf(data, u.contractors[0].email);
  const admin = tokenOf(data, u.admins[0].email);
  const moderator = tokenOf(data, u.moderators[0].email);

  group('issues: citizen browsing', () => {
    expectOk(get('/issue/all-issues', { token: citizen }), 'GET /issue/all-issues', { validate: { 'pagination': (d) => !!d.pagination } });
    expectOk(get('/issue/all-issues', { token: citizen, query: { category: randItem(categories) }, name: 'GET /api/issue/all-issues?category' }), 'filter by category');
    expectOk(get('/issue/all-issues', { token: citizen, query: { status: 'APPROVED' }, name: 'GET /api/issue/all-issues?status' }), 'filter by status');
    expectOk(get('/issue/all-issues', { token: citizen, query: { myIssue: 'true' }, name: 'GET /api/issue/all-issues?myIssue' }), 'my issues');
    expectOk(get('/issue/all-issues', { token: citizen, query: { page: 1 + (n % 5) }, name: 'GET /api/issue/all-issues?page' }), 'paginate');
    expectOk(get(`/issue/public/${id}`, { token: citizen }), 'GET /issue/public/:id');
    expectError(get('/issue/public/bad', { token: citizen, expect: [400] }), 400, 'malformed issue id');
    expectError(get('/issue/public/000000000000000000000001', { token: citizen, expect: [404] }), 404, 'unknown issue');
    expectError(get(`/issue/public/${manifest.issues.ctgIssueIds[0]}`, { token: citizen, expect: [403] }), 403, 'other-district issue is refused', { authz: true });
  });
  think();

  group('issues: contractor board and admin details', () => {
    const a = manifest.auctions.activeAuctions[n % manifest.auctions.activeAuctions.length];
    expectOk(get('/contractor/issues', { token: contractor, query: { category: a.category }, name: 'GET /api/contractor/issues?category' }), 'contractor board by category');
    expectOk(get(`/contractor/issue/${a.issueId}`, { token: contractor }), 'GET /contractor/issue/:id');
    expectOk(get(`/admin/issue-details/${a.issueId}`, { token: admin }), 'GET /admin/issue-details/:id');
    expectOk(get('/moderator/request-citizen', { token: moderator }), 'moderator request queue');
  });
}

export const options = baseOptions('smoke', {
  issues: { executor: 'constant-vus', vus: settings.vus || 2, duration: settings.duration || '20s', exec: 'issuesFlow' },
});
export function setup() {
  return bootstrap(issuesAccounts());
}
export default function (data) {
  issuesFlow(data);
}
export const handleSummary = makeHandleSummary('issues');
