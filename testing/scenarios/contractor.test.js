// Contractor role: browse auctionable issues, bid lifecycle (add/edit/withdraw/reset), start project, staff management.
import { group } from 'k6';
import { manifest, settings, capLanes, PASSWORD } from '../config/config.js';
import { get, post, patch } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectError, expectTrue } from '../helpers/checks.js';
import { takeFromPool } from '../helpers/pool.js';
import { bidPayload, futureISO, uniqueIdentity, categories, randItem } from '../helpers/data-generator.js';
import { bootstrap, laneIndex, iterationNo, think, emailsOf } from '../helpers/session.js';
import { isObjectId } from '../helpers/validation.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

export function contractorAccounts() {
  return emailsOf(manifest.users.contractors);
}

export function contractorFlow(data) {
  const n = iterationNo();
  const contractors = manifest.users.contractors;
  const C = contractors.length;
  const me = contractors[laneIndex() % C];
  const token = tokenOf(data, me.email);

  group('contractor: dashboard, issues and projects', () => {
    expectOk(get('/auth/me', { token }), 'GET /auth/me', { validate: { 'role contractor': (d) => d.role === 'contractor' } });
    expectOk(get('/dashboard/contractor', { token }), 'GET /dashboard/contractor');
    expectOk(get('/contractor/issues', { token }), 'GET /contractor/issues', { validate: { 'pagination': (d) => !!d.pagination } });
    expectOk(get('/contractor/issues', { token, query: { category: randItem(categories) }, name: 'GET /api/contractor/issues?category' }), 'issues by category');
    expectError(get('/contractor/issues', { token, query: { category: 'NOPE' }, expect: [400] }), 400, 'invalid category');
    expectError(get('/contractor/issues', { token, query: { district: 'Atlantis' }, expect: [400] }), 400, 'invalid district');
    const a = manifest.auctions.activeAuctions[n % manifest.auctions.activeAuctions.length];
    expectOk(get(`/contractor/issue/${a.issueId}`, { token }), 'GET /contractor/issue/:id');
    expectOk(get('/contractor/all-projects', { token }), 'GET /contractor/all-projects');
    expectOk(get('/contractor/all-projects', { token, query: { projectStatus: 'IN_PROGRESS' }, name: 'GET /api/contractor/all-projects?projectStatus' }), 'projects by status');
    expectError(get('/contractor/all-projects', { token, query: { projectStatus: 'NOPE' }, expect: [400] }), 400, 'invalid project status');
    const mine = manifest.projects.inProgress.filter((p) => p.contractorEmail === me.email)[0];
    if (mine) expectOk(get(`/contractor/project/${mine.projectId}`, { token }), 'GET /contractor/project/:id');
    expectOk(get('/contractor/all-staff', { token }), 'GET /contractor/all-staff');
    expectOk(get('/contractor/staff/staff', { token }), 'GET /contractor/staff/:name');
  });
  think();

  group('contractor: bid lifecycle', () => {
    // unique (contractor, auction) pair per iteration => a fresh bid every time (no 409)
    const bidder = contractors[n % C];
    const auction = manifest.auctions.activeAuctions[Math.floor(n / C) % manifest.auctions.activeAuctions.length];
    if (n >= C * manifest.auctions.activeAuctions.length) return; // all pairs used
    const t = tokenOf(data, bidder.email);
    const created = expectOk(post('/contractor/add-bid', { token: t, json: bidPayload(auction.auctionId, n) }), 'POST /contractor/add-bid', {
      status: 201, validate: { 'bid SUBMITTED': (d) => d.status === 'SUBMITTED' && isObjectId(d._id) },
    });
    if (!created.ok) return;
    const bidId = created.body.data._id;
    expectError(post('/contractor/add-bid', { token: t, json: bidPayload(auction.auctionId, n), expect: [409], name: 'POST /api/contractor/add-bid (duplicate)' }), 409, 'duplicate bid is rejected');
    expectOk(patch('/contractor/edit-bid', { token: t, json: { auctionId: auction.auctionId, bidId, proposedBudget: 85000, estimatedDurationDays: 9 } }), 'PATCH /contractor/edit-bid', {
      validate: { 'budget updated': (d) => d.proposedBudget === 85000 },
    });
    expectOk(patch('/contractor/withdrow-bid', { token: t, json: { auctionId: auction.auctionId, bidId } }), 'PATCH /contractor/withdrow-bid', { validate: { 'WITHDRAWN': (d) => d.status === 'WITHDRAWN' } });
    expectError(patch('/contractor/edit-bid', { token: t, json: { auctionId: auction.auctionId, bidId, proposedBudget: 80000 }, expect: [404], name: 'PATCH /api/contractor/edit-bid (withdrawn)' }), 404, 'withdrawn bid is not editable');
    expectOk(patch('/contractor/reset-bid', { token: t, json: { auctionId: auction.auctionId, bidId } }), 'PATCH /contractor/reset-bid', { validate: { 'back to SUBMITTED': (d) => d.status === 'SUBMITTED' } });
  });
  think();

  group('contractor: start project (single-use pool)', () => {
    const p = takeFromPool(manifest.projects.planned, n);
    if (!p) return;
    const t = tokenOf(data, p.contractorEmail);
    expectOk(patch('/contractor/start-project', { token: t, json: { projectId: p.projectId, staffId: p.staffId, startDate: futureISO(120000) } }), 'PATCH /contractor/start-project', {
      validate: { 'returns project and start date': (d) => d.projectId === p.projectId && !!d.startDate },
    });
    expectError(patch('/contractor/start-project', { token: t, json: { projectId: p.projectId, staffId: p.staffId, startDate: futureISO(120000) }, expect: [400], name: 'PATCH /api/contractor/start-project (again)' }), 400, 'project cannot be started twice');
  });

  think();

  group('contractor: validation and authorization negatives', () => {
    const a = manifest.auctions.activeAuctions[0].auctionId;
    expectError(post('/contractor/add-bid', { token, json: Object.assign(bidPayload(a, 1), { proposedBudget: 0 }), expect: [400] }), 400, 'zero budget');
    expectError(post('/contractor/add-bid', { token, json: Object.assign(bidPayload(a, 1), { workPlan: '   ' }), expect: [400] }), 400, 'empty work plan');
    expectError(post('/contractor/add-bid', { token, json: Object.assign(bidPayload(a, 1), { estimatedDurationDays: 0 }), expect: [400] }), 400, 'zero duration');
    expectError(post('/contractor/add-bid', { token, json: Object.assign(bidPayload('bad', 1)), expect: [400] }), 400, 'malformed auction id');
    expectError(post('/contractor/add-bid', { token, json: bidPayload('000000000000000000000001', 1), expect: [400] }), 400, 'unknown auction');
    expectError(patch('/contractor/start-project', { token, json: { projectId: manifest.projects.inProgress[0].projectId, staffId: manifest.projects.inProgress[0].staffId, startDate: futureISO(86400000 * 10) }, expect: [400, 404] }), [400, 404], 'start date beyond 3 days / not my project');
    expectError(patch('/contractor/start-project', { token, json: { projectId: 'bad' }, expect: [400] }), 400, 'start-project missing fields');
    // a contractor must not be able to touch another contractor's project
    const other = manifest.projects.inProgress.filter((p) => p.contractorEmail !== me.email)[0];
    if (other) expectError(get(`/contractor/project/${other.projectId}`, { token, expect: [403, 404] }), [403, 404], 'other contractor project is hidden', { authz: true });
    ['/moderator/request-citizen', '/admin/all-member', '/officer/projects', '/staff/all-allocated-project', '/inspector/allocated-project', '/dashboard/staff'].forEach((p) =>
      expectError(get(p, { token, expect: [403] }), 403, `contractor forbidden ${p}`, { authz: true }));
    expectError(get('/contractor/issues', { expect: [401] }), 401, 'unauthenticated', { authz: true });
  });
}

export const options = baseOptions('smoke', {
  contractor: { executor: 'constant-vus', vus: capLanes(settings.vus || 2), duration: settings.duration || '20s', exec: 'contractorFlow' },
});
export function setup() {
  return bootstrap(contractorAccounts());
}
export default function (data) {
  contractorFlow(data);
}
export const handleSummary = makeHandleSummary('contractor');
