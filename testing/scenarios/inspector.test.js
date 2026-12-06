// Inspector role: allocated inspections, details, inspection reports (PASSED / NEEDS_REINSPECTION / FAILED).
import { group } from 'k6';
import { manifest, settings, capLanes } from '../config/config.js';
import { get, patch } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectError } from '../helpers/checks.js';
import { takeFromPool } from '../helpers/pool.js';
import { image, textFile } from '../helpers/data-generator.js';
import { staleSeed } from '../utils/metrics.js';
import { bootstrap, laneIndex, iterationNo, think, mergeAccounts, emailsOf, dhakaToday } from '../helpers/session.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

export function inspectorAccounts() {
  return mergeAccounts(manifest.inspections.assigned.map((i) => i.inspectorEmail), emailsOf(manifest.users.inspectors.inspection));
}

const REPORTS = [
  { result: 'PASSED', reinspectionRequired: 'false', findings: 'K6: work meets the specification.' },
  { result: 'NEEDS_REINSPECTION', reinspectionRequired: 'true', findings: 'K6: minor defects found.', correctionNote: 'K6: repaint the edge markings.' },
  { result: 'FAILED', reinspectionRequired: 'true', findings: 'K6: work does not meet the specification.', correctionNote: 'K6: redo the surface.' },
];

export function inspectorFlow(data) {
  const n = iterationNo();
  const viewers = manifest.users.inspectors.inspection;
  const viewer = viewers[laneIndex() % viewers.length];
  const viewerToken = tokenOf(data, viewer.email);

  group('inspector: dashboard and assigned inspections', () => {
    expectOk(get('/auth/me', { token: viewerToken }), 'GET /auth/me', { validate: { 'role inspector': (d) => d.role === 'inspector' } });
    expectOk(get('/dashboard/inspector', { token: viewerToken }), 'GET /dashboard/inspector');
    expectOk(get('/inspector/allocated-project', { token: viewerToken }), 'GET /inspector/allocated-project');
    expectOk(get('/inspector/allocated-project', { token: viewerToken, query: { reviewed: 'false' }, name: 'GET /api/inspector/allocated-project?reviewed' }), 'filter reviewed=false');
    expectError(get('/inspector/allocated-project', { token: viewerToken, query: { category: 'NOPE' }, expect: [400] }), 400, 'invalid category');
    expectError(get('/inspector/allocated-project', { token: viewerToken, query: { reviewed: 'maybe' }, expect: [400] }), 400, 'invalid reviewed value');
    expectError(get('/inspector/allocated-project', { token: viewerToken, query: { page: 0 }, expect: [400] }), 400, 'invalid page');
  });
  think();

  // A successful PATCH /inspector/set-report uploads images to Cloudinary, so it is NOT exercised here (live backend,
  // no Cloudinary credentials). Only reads and rejected-before-upload negatives run.
  group('inspector: assigned project details', () => {
    const a = takeFromPool(manifest.inspections.assigned, n);
    if (!a) return;
    const token = tokenOf(data, a.inspectorEmail);
    expectOk(get(`/inspector/allocated-project-details/${a.projectId}`, { token }), 'GET /inspector/allocated-project-details/:id');
  });
  think();

  group('inspector: validation and authorization negatives', () => {
    // a project whose open inspection belongs to a different inspector
    const pid = manifest.inspections.assigned.filter((i) => i.inspectorEmail !== viewer.email)[0].projectId;
    const base = () => ({ projectId: pid, findings: 'K6 negative', result: 'PASSED', reinspectionRequired: 'false', images: image('n.jpg') });
    const bad = (o, label, codes) => expectError(patch('/inspector/set-report', { token: viewerToken, form: Object.assign(base(), o), expect: codes || [400] }), codes || 400, label);
    bad({ result: 'MAYBE' }, 'invalid result');
    bad({ findings: '' }, 'empty findings');
    bad({ projectId: 'bad' }, 'malformed project id');
    bad({ reinspectionRequired: 'perhaps' }, 'invalid reinspectionRequired');
    bad({ result: 'FAILED', reinspectionRequired: 'true' }, 'correction note required when re-inspection is required');
    // a report for an inspection that is not assigned to this inspector must not be possible
    expectError(patch('/inspector/set-report', { token: viewerToken, form: base(), expect: [403, 404] }), [403, 404], 'cannot report on another inspector inspection', { authz: true });
    expectError(get(`/inspector/allocated-project-details/${pid}`, { token: viewerToken, expect: [403, 404] }), [403, 404], 'other inspector project hidden', { authz: true });
    expectError(get('/inspector/allocated-project-details/bad', { token: viewerToken, expect: [400] }), 400, 'malformed id');
    ['/moderator/request-citizen', '/admin/all-member', '/officer/projects', '/contractor/issues', '/staff/all-allocated-project', '/dashboard/officer'].forEach((p) =>
      expectError(get(p, { token: viewerToken, expect: [403] }), 403, `inspector forbidden ${p}`, { authz: true }));
    expectError(get('/inspector/allocated-project', { expect: [401] }), 401, 'unauthenticated', { authz: true });
  });
}

export const options = baseOptions('smoke', {
  inspector: { executor: 'constant-vus', vus: capLanes(settings.vus || 2), duration: settings.duration || '20s', exec: 'inspectorFlow' },
});
export function setup() {
  return bootstrap(inspectorAccounts());
}
export default function (data) {
  inspectorFlow(data);
}
export const handleSummary = makeHandleSummary('inspector');
