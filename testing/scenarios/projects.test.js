// Projects (read-only views by every role involved): contractor, staff, officer, admin, inspector.
import { group } from 'k6';
import { manifest, settings } from '../config/config.js';
import { get } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectError } from '../helpers/checks.js';
import { bootstrap, iterationNo, think, laneIndex, mergeAccounts } from '../helpers/session.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

export function projectsAccounts() {
  const p = manifest.projects.inProgress;
  return mergeAccounts(p.map((x) => x.contractorEmail), p.map((x) => x.staffEmail), [manifest.users.officers.ROAD.email, manifest.users.admins[0].email, manifest.users.inspectors.inspection[0].email]);
}

export function projectsFlow(data) {
  const p = manifest.projects.inProgress[(iterationNo() + laneIndex()) % manifest.projects.inProgress.length];
  const contractor = tokenOf(data, p.contractorEmail);
  const staff = tokenOf(data, p.staffEmail);
  const officer = tokenOf(data, manifest.users.officers.ROAD.email);
  const admin = tokenOf(data, manifest.users.admins[0].email);
  const inspector = tokenOf(data, manifest.users.inspectors.inspection[0].email);

  group('projects: contractor view', () => {
    expectOk(get('/contractor/all-projects', { token: contractor }), 'GET /contractor/all-projects', { validate: { 'pagination': (d) => !!d.pagination || Array.isArray(d.projects) } });
    expectOk(get(`/contractor/project/${p.projectId}`, { token: contractor }), 'GET /contractor/project/:id');
    expectOk(get('/contractor/all-staff', { token: contractor }), 'GET /contractor/all-staff');
  });
  group('projects: staff view', () => {
    expectOk(get('/staff/all-allocated-project', { token: staff }), 'GET /staff/all-allocated-project');
    expectOk(get(`/staff/project/${p.projectId}`, { token: staff }), 'GET /staff/project/:id');
  });
  think();
  group('projects: officer, admin, inspector views', () => {
    expectOk(get('/officer/projects', { token: officer }), 'GET /officer/projects');
    expectOk(get('/officer/projects', { token: officer, query: { status: 'IN_PROGRESS' }, name: 'GET /api/officer/projects?status' }), 'officer filter IN_PROGRESS');
    expectOk(get(`/admin/project-monitor/${p.projectId}`, { token: admin }), 'GET /admin/project-monitor/:id');
    expectOk(get('/inspector/allocated-project', { token: inspector }), 'GET /inspector/allocated-project');
  });
  group('projects: access control', () => {
    const otherC = manifest.users.contractors.filter((c) => c.email !== p.contractorEmail)[0];
    expectError(get(`/contractor/project/${p.projectId}`, { token: tokenOf(data, otherC.email), expect: [403, 404] }), [403, 404], 'other contractor cannot see project', { authz: true });
    expectError(get('/admin/project-monitor/bad', { token: admin, expect: [400] }), 400, 'malformed project id');
    expectError(get(`/admin/project-monitor/${p.projectId}`, { token: staff, expect: [403] }), 403, 'staff cannot use admin monitor', { authz: true });
  });
}

export const options = baseOptions('smoke', {
  projects: { executor: 'constant-vus', vus: settings.vus || 2, duration: settings.duration || '20s', exec: 'projectsFlow' },
});
export function setup() {
  return bootstrap(projectsAccounts());
}
export default function (data) {
  projectsFlow(data);
}
export const handleSummary = makeHandleSummary('projects');
