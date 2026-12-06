// Department officer role: project listing, available inspectors, inspector allocation, department isolation.
import { group } from 'k6';
import { manifest, settings, capLanes } from '../config/config.js';
import { get, post } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectError } from '../helpers/checks.js';
import { takeFromPool } from '../helpers/pool.js';
import { futureISO } from '../helpers/data-generator.js';
import { bootstrap, laneIndex, iterationNo, think, emailsOf } from '../helpers/session.js';
import { baseOptions } from '../utils/options.js';
import { knownCrossDistrictOfficerRead } from '../utils/metrics.js';
import { check } from 'k6';
import { makeHandleSummary } from '../utils/report.js';

const deptCodes = () => Object.keys(manifest.users.officers);

export function officerAccounts() {
  return deptCodes().map((c) => manifest.users.officers[c].email).concat([manifest.users.ctgOfficer.email]);
}

export function officerFlow(data) {
  const n = iterationNo();
  const codes = deptCodes();
  const code = codes[laneIndex() % codes.length];
  const me = manifest.users.officers[code];
  const token = tokenOf(data, me.email);

  group('officer: dashboard and project listing', () => {
    expectOk(get('/auth/me', { token }), 'GET /auth/me', { validate: { 'role officer': (d) => d.role === 'department-officer' } });
    expectOk(get('/dashboard/officer', { token }), 'GET /dashboard/officer');
    expectOk(get('/officer/projects', { token }), 'GET /officer/projects', {
      validate: { 'projects array': (d) => Array.isArray(d.projects), 'pagination': (d) => !!d.pagination },
    });
    expectOk(get('/officer/projects', { token, query: { status: 'WORK_SUBMITTED' }, name: 'GET /api/officer/projects?status' }), 'filter by status');
    expectOk(get('/officer/projects', { token, query: { search: 'road' }, name: 'GET /api/officer/projects?search' }), 'search projects');
    expectError(get('/officer/projects', { token, query: { status: 'NOPE' }, expect: [400] }), 400, 'invalid status filter');
    expectOk(get('/officer/available-inspector', { token }), 'GET /officer/available-inspector', {
      validate: { 'array of inspectors': (d) => Array.isArray(d) },
    });
    expectOk(get('/officer/available-inspector', { token, query: { name: 'inspector' }, name: 'GET /api/officer/available-inspector?name' }), 'search inspectors');
  });
  think();

  group('officer: allocate inspector (single-use pool)', () => {
    const p = takeFromPool(manifest.projects.awaitingInspection, n);
    if (!p) return;
    const owner = manifest.users.officers[p.category];
    const ownerToken = tokenOf(data, owner.email);
    expectOk(get(`/officer/project/${p.projectId}`, { token: ownerToken }), 'GET /officer/project/:id');
    // wrong department must be refused (use another department's officer)
    const other = codes.filter((c) => c !== p.category)[0];
    expectError(get(`/officer/project/${p.projectId}`, { token: tokenOf(data, manifest.users.officers[other].email), expect: [400, 403, 404] }), [400, 403, 404], 'other department cannot read project', { authz: true });
    expectError(post('/officer/allocate-inspector', { token: tokenOf(data, manifest.users.officers[other].email), json: { projectId: p.projectId, inspectorId: p.inspectorId, date: futureISO(3600000) }, expect: [400, 403, 404] }), [400, 403, 404], 'other department cannot allocate', { authz: true });
    expectOk(post('/officer/allocate-inspector', { token: ownerToken, json: { projectId: p.projectId, inspectorId: p.inspectorId, date: futureISO(3600000) } }), 'POST /officer/allocate-inspector', { status: [200, 201] });
    expectError(post('/officer/allocate-inspector', { token: ownerToken, json: { projectId: p.projectId, inspectorId: p.inspectorId, date: futureISO(3600000) }, expect: [409, 400], name: 'POST /api/officer/allocate-inspector (again)' }), [409, 400], 'second allocation is rejected');
  });
  think();

  group('officer: validation and authorization negatives', () => {
    const pid = manifest.projects.inProgress[0].projectId;
    const insp = manifest.users.inspectors.allocate[0].id;
    expectError(post('/officer/allocate-inspector', { token, json: { projectId: 'bad', inspectorId: insp, date: futureISO(3600000) }, expect: [400] }), 400, 'malformed project id');
    expectError(post('/officer/allocate-inspector', { token, json: { projectId: pid, inspectorId: insp, date: 'not-a-date' }, expect: [400] }), 400, 'malformed date');
    expectError(post('/officer/allocate-inspector', { token, json: { projectId: pid, inspectorId: insp, date: new Date(Date.now() - 86400000).toISOString() }, expect: [400] }), 400, 'date in the past');
    expectError(post('/officer/allocate-inspector', { token, json: { inspectorId: insp }, expect: [400] }), 400, 'missing fields');
    expectError(get('/officer/project/000000000000000000000001', { token, expect: [404] }), 404, 'unknown project');
    // KNOWN FINDING: the backend compares only the officer's departmentId (departments are global), so an officer
    // of another district with the same department can read this project. Recorded, not asserted as a violation.
    const ctg = tokenOf(data, manifest.users.ctgOfficer.email);
    const cross = get(`/officer/project/${pid}`, { token: ctg, expect: [200, 400, 403, 404], name: 'GET /api/officer/project/:id (other district)' });
    if (cross.status === 200) knownCrossDistrictOfficerRead.add(1);
    check(cross, { 'other-district officer: no 5xx': (r) => r.status < 500 });
    ['/moderator/request-citizen', '/admin/all-member', '/contractor/issues', '/staff/all-allocated-project', '/inspector/allocated-project'].forEach((p) =>
      expectError(get(p, { token, expect: [403] }), 403, `officer forbidden ${p}`, { authz: true }));
    expectError(get('/officer/projects', { expect: [401] }), 401, 'unauthenticated', { authz: true });
  });
}

export const options = baseOptions('smoke', {
  officer: { executor: 'constant-vus', vus: capLanes(settings.vus || 2), duration: settings.duration || '20s', exec: 'officerFlow' },
});
export function setup() {
  return bootstrap(officerAccounts());
}
export default function (data) {
  officerFlow(data);
}
export const handleSummary = makeHandleSummary('department-officer');
