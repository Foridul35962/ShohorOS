// Citizen role: profile, dashboard, issue reporting (multipart + duplicate detection), listing/filtering,
// district isolation and forbidden-route checks.
import { group } from 'k6';
import { manifest, settings, capLanes } from '../config/config.js';
import { get, patch, post } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectError } from '../helpers/checks.js';
import { issueForm, uniqueCoord, image, textFile, randItem, categories } from '../helpers/data-generator.js';
import { bootstrap, laneIndex, iterationNo, think, emailsOf } from '../helpers/session.js';
import { isObjectId } from '../helpers/validation.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

export function citizenAccounts() {
  return emailsOf(manifest.users.citizens).concat(emailsOf(manifest.users.ctgCitizens));
}

//const MOCK = 'https://mock-cloudinary.local/';

export function citizenFlow(data) {
  const n = iterationNo();
  const citizens = manifest.users.citizens;
  const me = citizens[laneIndex() % citizens.length];
  const token = tokenOf(data, me.email);
  const issues = manifest.issues;

  group('citizen: profile and dashboard', () => {
    const r = expectOk(get('/auth/me', { token }), 'GET /auth/me', {
      validate: { 'is this citizen': (d) => d.email === me.email && d.role === 'citizen' && d.password === undefined },
    });
    expectOk(get('/dashboard/citizen', { token }), 'GET /dashboard/citizen');
    return r;
  });
  think();

  group('citizen: list, filter and paginate issues', () => {
    const list = expectOk(get('/issue/all-issues', { token }), 'GET /issue/all-issues', {
      validate: {
        'issues array': (d) => Array.isArray(d.issues),
        'pagination block': (d) => !!d.pagination && d.pagination.currentPage === 1,
      },
    });
    const cat = randItem(categories);
    expectOk(get('/issue/all-issues', { token, query: { category: cat }, name: 'GET /api/issue/all-issues?category' }), 'filter by category', {
      validate: { 'all match category': (d) => d.issues.every((i) => i.category === cat) },
    });
    expectOk(get('/issue/all-issues', { token, query: { status: 'REPORTED', page: 2 }, name: 'GET /api/issue/all-issues?status&page' }), 'filter by status + page 2', {
      validate: { 'all REPORTED': (d) => d.issues.every((i) => i.status === 'REPORTED') },
    });
    expectOk(get('/issue/all-issues', { token, query: { myIssue: 'true' }, name: 'GET /api/issue/all-issues?myIssue' }), 'my issues');
    expectError(get('/issue/all-issues', { token, query: { category: 'NOPE' }, expect: [400], name: 'GET /api/issue/all-issues?badcat' }), 400, 'invalid category');
    expectError(get('/issue/all-issues', { token, query: { priority: 3 }, expect: [401, 403], name: 'GET /api/issue/all-issues?priority' }), [401, 403], 'citizen cannot filter by priority', { authz: true });
    return list;
  });
  think();

  group('citizen: issue details and district isolation', () => {
    const id = issues.readIssueIds[n % issues.readIssueIds.length];
    expectOk(get(`/issue/public/${id}`, { token }), 'GET /issue/public/:id', {
      validate: {
        'has id and title': (d) => isObjectId(d._id) && typeof d.title === 'string',
        'citizen does not see priority': (d) => d.priority === null || d.priority === undefined,
        'no cloudinary publicId leaked': (d) => (d.image || []).every((x) => x.publicId === undefined),
      },
    });
    const ctgId = issues.ctgIssueIds[n % issues.ctgIssueIds.length];
    expectError(get(`/issue/public/${ctgId}`, { token, expect: [403], name: 'GET /api/issue/public/:id (other district)' }), 403, 'other-district issue is forbidden', { authz: true });
    expectError(get('/issue/public/not-an-id', { token, expect: [400] }), 400, 'malformed id');
    expectError(get('/issue/public/000000000000000000000001', { token, expect: [404] }), 404, 'unknown id');
  });
  think();

  // NOTE: successful issue creation uploads images to Cloudinary, which this live-backend suite must not call.
  // Only the negative cases below are exercised: they are rejected BEFORE any upload happens.
  group('citizen: report issue validation (rejected before upload)', () => {
    const coord = uniqueCoord(data.salt, n * 50 + laneIndex());
    expectError(post('/issue/create', { token, form: issueForm(coord, { images: 0 }), expect: [400], name: 'POST /api/issue/create (no image)' }), 400, 'create without image');
    const bad = issueForm(uniqueCoord(data.salt, n * 50 + 49), { category: 'NOPE' });
    expectError(post('/issue/create', { token, form: bad, expect: [400], name: 'POST /api/issue/create (bad category)' }), 400, 'create with invalid category');
    const wrongFile = issueForm(uniqueCoord(data.salt, n * 50 + 48));
    wrongFile.images = textFile();
    expectError(post('/issue/create', { token, form: wrongFile, expect: [400, 500], name: 'POST /api/issue/create (non-image)' }), [400, 500], 'create with non-image file');
  });
  think();


  group('citizen: forbidden routes', () => {
    [
      '/moderator/request-citizen', '/admin/all-member', '/contractor/issues', '/staff/all-allocated-project',
      '/officer/projects', '/inspector/allocated-project', '/dashboard/moderator', '/dashboard/city-admin',
    ].forEach((p) => expectError(get(p, { token, expect: [403] }), 403, `citizen forbidden ${p.split('/')[1]}`, { authz: true }));
    expectError(get('/issue/all-issues', { expect: [401] }), 401, 'no cookie is rejected', { authz: true });
  });
}

export const options = baseOptions('smoke', {
  citizen: { executor: 'constant-vus', vus: capLanes(settings.vus || 2), duration: settings.duration || '30s', exec: 'citizenFlow' },
});
export function setup() {
  return bootstrap(citizenAccounts());
}
export default function (data) {
  citizenFlow(data);
}
export const handleSummary = makeHandleSummary('citizen');
