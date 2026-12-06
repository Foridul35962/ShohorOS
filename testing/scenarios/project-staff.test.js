// Project staff role: assigned projects, progress updates (multipart), submit work, resubmit after revision.
import { group } from 'k6';
import { manifest, settings, capLanes } from '../config/config.js';
import { get, patch } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectError } from '../helpers/checks.js';
import { takeFromPool } from '../helpers/pool.js';
import { image, textFile } from '../helpers/data-generator.js';
import { bootstrap, laneIndex, iterationNo, think, mergeAccounts } from '../helpers/session.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

const P = () => manifest.projects;

export function staffAccounts() {
  const emails = (l) => l.map((p) => p.staffEmail);
  return mergeAccounts(emails(P().inProgress), emails(P().readyToSubmit), emails(P().revision));
}

// last progress seen per project (per VU) so each update is >= the previous one and capped at 99
const lastProgress = {};

function lastPercentage(project) {
  const ups = (project && project.progressUpdates) || [];
  return ups.reduce((m, u) => Math.max(m, u.progressPercentage || 0), 0);
}

export function staffFlow(data) {
  const n = iterationNo();
  const mine = P().inProgress[laneIndex() % P().inProgress.length];
  const token = tokenOf(data, mine.staffEmail);

  group('staff: dashboard and allocated projects', () => {
    expectOk(get('/auth/me', { token }), 'GET /auth/me', { validate: { 'role project-staff': (d) => d.role === 'project-staff' } });
    expectOk(get('/dashboard/staff', { token }), 'GET /dashboard/staff');
    expectOk(get('/staff/all-allocated-project', { token }), 'GET /staff/all-allocated-project');
    expectError(get('/staff/all-allocated-project', { token, query: { category: 'NOPE' }, expect: [400] }), 400, 'invalid category filter');
    expectError(get('/staff/all-allocated-project', { token, query: { page: 0 }, expect: [400] }), 400, 'invalid page');
  });
  think();

  let current = 0;
  group('staff: project details', () => {
    const r = expectOk(get(`/staff/project/${mine.projectId}`, { token }), 'GET /staff/project/:id', {
      validate: { 'is this project': (d) => JSON.stringify(d).indexOf(mine.projectId) !== -1 },
    });
    const project = r.body && r.body.data && (r.body.data.project || r.body.data);
    current = Math.max(lastPercentage(project), lastProgress[mine.projectId] || 0);
  });

  think();


  group('staff: resubmit after revision (single-use pool)', () => {
    const p = takeFromPool(P().revision, n);
    if (!p) return;
    const t = tokenOf(data, p.staffEmail);
    expectOk(patch('/staff/resubmit-project', { token: t, json: { projectId: p.projectId } }), 'PATCH /staff/resubmit-project', { validate: { 'status WORK_SUBMITTED': (d) => d.status === 'WORK_SUBMITTED' } });
    expectError(patch('/staff/resubmit-project', { token: t, json: { projectId: p.projectId }, expect: [400], name: 'PATCH /api/staff/resubmit-project (again)' }), 400, 'cannot resubmit twice');
  });
  think();

  group('staff: validation and authorization negatives', () => {
    const f = (o) => Object.assign({ projectId: mine.projectId, description: 'K6 negative', progressPercentage: '99', images: image('n.jpg') }, o);
    expectError(patch('/staff/update-project', { token, form: f({ progressPercentage: '101' }), expect: [400] }), 400, 'progress > 100');
    expectError(patch('/staff/update-project', { token, form: f({ progressPercentage: '-1' }), expect: [400] }), 400, 'progress < 0');
    expectError(patch('/staff/update-project', { token, form: f({ progressPercentage: 'abc' }), expect: [400] }), 400, 'progress not numeric');
    expectError(patch('/staff/update-project', { token, form: f({ description: '' }), expect: [400] }), 400, 'empty description');
    expectError(patch('/staff/update-project', { token, form: f({ projectId: 'bad' }), expect: [400] }), 400, 'malformed project id');
    const noImg = f({}); delete noImg.images;
    expectError(patch('/staff/update-project', { token, form: noImg, expect: [400] }), 400, 'no image attached');
    expectError(patch('/staff/update-project', { token, form: f({ images: textFile() }), expect: [400, 500] }), [400, 500], 'non-image attachment');
    // submitting while progress is below 100% must be refused
    expectError(patch('/staff/submit-project', { token, form: { projectId: mine.projectId, description: 'too early', images: image('x.jpg') }, expect: [400] }), 400, 'submit before 100% progress');
    expectError(patch('/staff/resubmit-project', { token, json: { projectId: mine.projectId }, expect: [400] }), 400, 'resubmit when not in revision');
    // another staff member's project must be inaccessible
    const other = P().inProgress[(laneIndex() + 1) % P().inProgress.length];
    expectError(get(`/staff/project/${other.projectId}`, { token, expect: [403, 404] }), [403, 404], 'other staff project hidden', { authz: true });
    expectError(patch('/staff/update-project', { token, form: f({ projectId: other.projectId }), expect: [403, 404] }), [403, 404], 'cannot update other staff project', { authz: true });
    ['/moderator/request-citizen', '/admin/all-member', '/officer/projects', '/contractor/issues', '/inspector/allocated-project', '/dashboard/contractor'].forEach((p) =>
      expectError(get(p, { token, expect: [403] }), 403, `staff forbidden ${p}`, { authz: true }));
    expectError(get('/staff/all-allocated-project', { expect: [401] }), 401, 'unauthenticated', { authz: true });
  });
}

export const options = baseOptions('smoke', {
  staff: { executor: 'constant-vus', vus: capLanes(settings.vus || 2), duration: settings.duration || '20s', exec: 'staffFlow' },
});
export function setup() {
  return bootstrap(staffAccounts());
}
export default function (data) {
  staffFlow(data);
}
export const handleSummary = makeHandleSummary('project-staff');
