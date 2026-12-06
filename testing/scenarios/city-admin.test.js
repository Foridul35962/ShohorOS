// City admin role: member management, auctions (start / bids / select winner), monitoring.
import { group } from 'k6';
import { manifest, settings, capLanes } from '../config/config.js';
import { get, post, del } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectError, expectTrue } from '../helpers/checks.js';
import { takeFromPool } from '../helpers/pool.js';
import { futureISO, uniqueIdentity, randItem } from '../helpers/data-generator.js';
import { bootstrap, laneIndex, iterationNo, think, emailsOf } from '../helpers/session.js';
import { PASSWORD } from '../config/config.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

export function adminAccounts() {
  return emailsOf(manifest.users.admins).concat(emailsOf(manifest.users.ctgAdmins));
}

export function adminFlow(data) {
  const n = iterationNo();
  const admins = manifest.users.admins;
  const me = admins[laneIndex() % admins.length];
  const token = tokenOf(data, me.email);
  const ctgToken = tokenOf(data, manifest.users.ctgAdmins[0].email);

  group('admin: dashboard, members and auction listings', () => {
    expectOk(get('/auth/me', { token }), 'GET /auth/me', { validate: { 'role admin': (d) => d.role === 'city-admin' } });
    expectOk(get('/dashboard/city-admin', { token }), 'GET /dashboard/city-admin');
    expectOk(get('/admin/all-member', { token }), 'GET /admin/all-member');
    expectOk(get('/admin/all-member', { token, query: { role: 'inspector' }, name: 'GET /api/admin/all-member?role' }), 'members by role');
    expectOk(get('/admin/all-member', { token, query: { name: 'officer' }, name: 'GET /api/admin/all-member?name' }), 'members by name');
    expectError(get('/admin/all-member', { token, query: { role: 'citizen' }, expect: [400] }), 400, 'citizen is not a member role');
    expectError(get('/admin/all-member', { token, query: { page: 0 }, expect: [400] }), 400, 'invalid page');
    expectOk(get('/admin/all-auctions', { token }), 'GET /admin/all-auctions');
    expectOk(get('/admin/all-auctions', { token, query: { status: 'ACTIVE' }, name: 'GET /api/admin/all-auctions?status' }), 'auctions by status');
    expectOk(get('/admin/all-auctions', { token, query: { category: 'ROAD' }, name: 'GET /api/admin/all-auctions?category' }), 'auctions by category');
    expectError(get('/admin/all-auctions', { token, query: { status: 'NOPE' }, expect: [400] }), 400, 'invalid auction status');
  });
  think();

  group('admin: inspect issue, auction, bids and project', () => {
    const a = manifest.auctions.activeAuctions[n % manifest.auctions.activeAuctions.length];
    expectOk(get(`/admin/issue-details/${a.issueId}`, { token }), 'GET /admin/issue-details/:id');
    expectOk(get(`/admin/auction-details/${a.auctionId}`, { token }), 'GET /admin/auction-details/:id');
    expectOk(get(`/admin/auction-bits/${a.auctionId}`, { token }), 'GET /admin/auction-bits/:id');
    const p = manifest.projects.inProgress[n % manifest.projects.inProgress.length];
    expectOk(get(`/admin/project-monitor/${p.projectId}`, { token }), 'GET /admin/project-monitor/:id');
  });
  think();

  group('admin: start auction (single-use pool)', () => {
    const issueId = takeFromPool(manifest.issues.adminStartIssueIds, n);
    if (!issueId) return;
    expectOk(post(`/admin/start-auction/${issueId}`, { token, json: { deadline: futureISO(30 * 86400000) } }), 'POST /admin/start-auction/:id', {
      status: 201, validate: { 'auction ACTIVE': (d) => d.status === 'ACTIVE' },
    });
    expectError(post(`/admin/start-auction/${issueId}`, { token, json: { deadline: futureISO(30 * 86400000) }, expect: [400, 409], name: 'POST /api/admin/start-auction/:id (again)' }), [400, 409], 'auction cannot be started twice');
  });

  group('admin: select auction winner (single-use pool)', () => {
    const a = takeFromPool(manifest.auctions.awaitingAuctions, n);
    if (!a) return;
    const bidId = a.bidIds[n % a.bidIds.length];
    expectOk(post(`/admin/auction-winner/${a.auctionId}`, { token, json: { bidId } }), 'POST /admin/auction-winner/:id', { status: [200, 201] });
    expectError(post(`/admin/auction-winner/${a.auctionId}`, { token, json: { bidId }, expect: [400, 409], name: 'POST /api/admin/auction-winner/:id (again)' }), [400, 409], 'winner cannot be selected twice');
  });
  think();

  think();

  group('admin: validation and authorization negatives', () => {
    const issueId = manifest.issues.reportedIssueId;
    expectError(post(`/admin/start-auction/${issueId}`, { token, json: { deadline: futureISO(86400000) }, expect: [400] }), 400, 'only APPROVED issues can start an auction');
    expectError(post('/admin/start-auction/bad', { token, json: { deadline: futureISO(86400000) }, expect: [400] }), 400, 'malformed issue id');
    expectError(post(`/admin/start-auction/${issueId}`, { token, json: { deadline: new Date(Date.now() - 1000).toISOString() }, expect: [400] }), 400, 'past deadline');
    expectError(post(`/admin/start-auction/${issueId}`, { token: ctgToken, json: { deadline: futureISO(86400000) }, expect: [403] }), 403, 'other-district admin cannot start auction', { authz: true });
    expectError(get(`/admin/auction-details/${manifest.auctions.activeAuctions[0].auctionId}`, { token: ctgToken, expect: [403, 404] }), [403, 404], 'other-district admin cannot read auction', { authz: true });
    expectError(post('/admin/add-members', { token, json: { name: 'x', email: 'nope', phoneNumber: '1', password: '1', district: 'Dhaka', role: 'moderator' }, expect: [400] }), 400, 'invalid member payload');
    expectError(post('/admin/add-members', { token, json: { name: 'K6 Other', email: 'k6.other@test.shohoros.local', phoneNumber: '01711111111', password: PASSWORD, district: 'Chattogram', role: 'moderator' }, expect: [403] }), 403, 'cannot add member to another district', { authz: true });
    expectError(del(`/admin/member/${manifest.users.ctgModerators[0].id}`, { token, expect: [403] }), 403, 'cannot delete other-district member', { authz: true });
    ['/moderator/request-citizen', '/officer/projects', '/contractor/issues', '/dashboard/moderator'].forEach((p) =>
      expectError(get(p, { token, expect: [403] }), 403, `admin forbidden ${p}`, { authz: true }));
    expectError(get('/admin/all-member', { expect: [401] }), 401, 'unauthenticated', { authz: true });
  });
}

export const options = baseOptions('smoke', {
  admin: { executor: 'constant-vus', vus: capLanes(settings.vus || 2), duration: settings.duration || '20s', exec: 'adminFlow' },
});
export function setup() {
  return bootstrap(adminAccounts());
}
export default function (data) {
  adminFlow(data);
}
export const handleSummary = makeHandleSummary('city-admin');
