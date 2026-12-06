// Mail/OTP and image-upload flows. They run only with K6_THIRD_PARTY=true and only after the preflight has proven that the
// backend talks to the FAKE Cloudinary / Brevo service (mocks/fake-services.mjs). One iteration runs one of these flows,
// rotating through them, so the weight of this scenario in a suite controls how much of the traffic they get.
import { group, sleep } from 'k6';
import { manifest } from '../config/config.js';
import { get, patch, post, del } from '../helpers/http.js';
import { PASSWORD, API } from '../config/config.js';
import { login, tokenOf, waitForMail } from '../helpers/auth.js';
import { expectOk, expectError, expectTrue } from '../helpers/checks.js';
import { takeFromPool } from '../helpers/pool.js';
import { issueForm, uniqueCoord, image, textFile, uniqueIdentity, randItem, futureISO, categories } from '../helpers/data-generator.js';
import { staleSeed } from '../utils/metrics.js';
import { laneIndex, think, iterationNo, emailsOf, mergeAccounts, dhakaToday } from '../helpers/session.js';

// last progress seen per project (per VU) so each update is >= the previous one and capped at 99
const lastProgress = {};

function lastPercentage(project) {
  const ups = (project && project.progressUpdates) || [];
  return ups.reduce((m, u) => Math.max(m, u.progressPercentage || 0), 0);
}

const REPORTS = [
  { result: 'PASSED', reinspectionRequired: 'false', findings: 'K6: work meets the specification.' },
  { result: 'NEEDS_REINSPECTION', reinspectionRequired: 'true', findings: 'K6: minor defects found.', correctionNote: 'K6: repaint the edge markings.' },
  { result: 'FAILED', reinspectionRequired: 'true', findings: 'K6: work does not meet the specification.', correctionNote: 'K6: redo the surface.' },
];


function authMailFlows(data, n) {
  const pool = manifest.users.authTest;
  const citizen = manifest.users.citizens[0];

  group('auth: citizen registration with OTP (mock mailbox)', () => {
    if (n % 6 !== 0) return;
    const id = uniqueIdentity('k6citizen');
    const body = { name: 'K6 Citizen', email: id.email, password: PASSWORD, phoneNumber: id.phone, district: 'Dhaka' };
    expectError(post('/auth/citizen-regi', { json: Object.assign({}, body, { password: 'short' }), expect: [400], name: 'POST /api/auth/citizen-regi (weak password)' }), 400, 'weak password');
    expectError(post('/auth/citizen-regi', { json: Object.assign({}, body, { district: 'Atlantis' }), expect: [400], name: 'POST /api/auth/citizen-regi (bad district)' }), 400, 'unknown district');
    expectError(post('/auth/citizen-regi', { json: Object.assign({}, body, { email: citizen.email }), expect: [400, 429], name: 'POST /api/auth/citizen-regi (existing user)' }), [400, 429], 'already registered (429 once that e-mail hit the 10/30min authLimit)');
    if (!expectOk(post('/auth/citizen-regi', { json: body }), 'POST /auth/citizen-regi').ok) return;
    expectError(post('/auth/resend-otp', { json: { email: id.email, topic: 'nope' }, expect: [400], name: 'POST /api/auth/resend-otp (bad topic)' }), 400, 'invalid resend topic');
    const otp = waitForMail(id.email);
    if (!expectTrue(!!otp, 'registration OTP captured in mock mailbox')) return;
    sleep(0.5); // the backend sets coolDownMail:<email> only after sendBrevoMail() resolved
    expectError(post('/auth/resend-otp', { json: { email: id.email, topic: 'registrationCitizen' }, expect: [429], name: 'POST /api/auth/resend-otp (cooldown)' }), 429, 'OTP resend cooldown is enforced');
    expectError(post('/auth/citizen-regi-veri', { json: { email: id.email, otp: otp === '111111' ? '222222' : '111111' }, expect: [400], name: 'POST /api/auth/citizen-regi-veri (wrong otp)' }), 400, 'wrong OTP');
    expectError(post('/auth/citizen-regi-veri', { json: { email: id.email, otp: '12' }, expect: [400], name: 'POST /api/auth/citizen-regi-veri (short otp)' }), 400, 'OTP must be 6 digits');
    expectOk(post('/auth/citizen-regi-veri', { json: { email: id.email, otp } }), 'POST /auth/citizen-regi-veri', { status: 201 });
    // the account is only a pending request until a moderator accepts it
    expectError(post('/auth/login', { json: { email: id.email, password: PASSWORD }, expect: [404], name: 'POST /api/auth/login (pending citizen)' }), 404, 'pending citizen cannot log in yet');
  });
  think();

  group('auth: contractor registration with OTP (mock mailbox)', () => {
    if (n % 12 !== 3) return;
    const id = uniqueIdentity('k6contractor');
    const body = {
      companyName: `K6 Company ${id.phone}`, registrationNumber: `K6-REG-${id.phone}-${Date.now() % 100000}`, description: 'K6 generated company',
      address: { house: '12', street: 'Test Road', district: 'Dhaka', postalCode: '1207' },
      name: `K6 Contractor ${id.phone}`, email: id.email, password: PASSWORD, phoneNumber: id.phone,
    };
    expectError(post('/auth/contractor-regi', { json: Object.assign({}, body, { address: { house: '1' } }), expect: [400], name: 'POST /api/auth/contractor-regi (incomplete address)' }), 400, 'incomplete address');
    if (!expectOk(post('/auth/contractor-regi', { json: body }), 'POST /auth/contractor-regi').ok) return;
    const otp = waitForMail(id.email);
    if (!expectTrue(!!otp, 'contractor OTP captured in mock mailbox')) return;
    expectOk(post('/auth/contractor-regi-veri', { json: { email: id.email, otp } }), 'POST /auth/contractor-regi-veri', { status: 201 });
  });
  think();

  group('auth: forgot password (OTP -> verify -> reset)', () => {
    if (n % 10 !== 5) return;
    const acc = pool[(n + 11) % pool.length];
    expectError(post('/auth/forget-pass', { json: { email: `k6.ghost.${n}@test.shohoros.local` }, expect: [404], name: 'POST /api/auth/forget-pass (unknown user)' }), 404, 'forgot password for unknown user');
    expectError(post('/auth/reset-pass', { json: { email: acc.email, password: 'NewPassword123!' }, expect: [410, 401], name: 'POST /api/auth/reset-pass (not verified)' }), [410, 401], 'reset without verified OTP');
    if (!expectOk(post('/auth/forget-pass', { json: { email: acc.email } }), 'POST /auth/forget-pass').ok) return;
    const otp = waitForMail(acc.email);
    if (!expectTrue(!!otp, 'reset OTP captured in mock mailbox')) return;
    expectError(post('/auth/verify-forget-pass', { json: { email: acc.email, otp: otp === '111111' ? '222222' : '111111' }, expect: [400], name: 'POST /api/auth/verify-forget-pass (wrong otp)' }), 400, 'wrong reset OTP');
    expectOk(post('/auth/verify-forget-pass', { json: { email: acc.email, otp } }), 'POST /auth/verify-forget-pass');
    expectError(post('/auth/reset-pass', { json: { email: acc.email, password: 'short' }, expect: [400], name: 'POST /api/auth/reset-pass (weak password)' }), 400, 'weak new password');
    // reset to the same standard test password so the account stays usable for other suites
    expectOk(post('/auth/reset-pass', { json: { email: acc.email, password: PASSWORD } }), 'POST /auth/reset-pass');
    const again = login(acc.email, PASSWORD);
    expectTrue(!!again.token, 'login works after password reset');
    expectError(post('/auth/reset-pass', { json: { email: acc.email, password: PASSWORD }, expect: [410, 401], name: 'POST /api/auth/reset-pass (reuse)' }), [410, 401], 'reset session cannot be reused');
  });
  think();
}

function citizenUploadFlows(data, n) {
  const me = manifest.users.citizens[laneIndex() % manifest.users.citizens.length];
  const token = tokenOf(data, me.email);

  group('citizen: report issue (upload mock + duplicate detection)', () => {
    const coord = uniqueCoord(data.salt, n * 50 + laneIndex());
    const category = categories[n % categories.length];
    const res = post('/issue/create', { token, form: issueForm(coord, { category }), expect: [201] });
    const created = expectOk(res, 'POST /issue/create', {
      status: 201,
      validate: {
        'not duplicate': (d) => d.isDuplicate === false,
        'status REPORTED': (d) => d.issue.status === 'REPORTED',
        'image uploaded to mock cloudinary': (d) => d.issue.image && d.issue.image.length === 1 && String(d.issue.image[0].url).indexOf(MOCK) === 0,
      },
    });
    if (created.ok) {
      // same place + same category within 50 m => duplicate, not a second row
      const dup = post('/issue/create', { token, form: issueForm(coord, { category }), expect: [200, 201], name: 'POST /api/issue/create (duplicate)' });
      expectOk(dup, 'duplicate issue detection', { status: [200, 201], validate: { 'flagged duplicate': (d) => d.isDuplicate === true } });
      expectOk(get(`/issue/public/${created.body.data.issue._id}`, { token }), 'new issue readable', {
        validate: { 'status REPORTED': (d) => d.status === 'REPORTED' },
      });
    }
    expectError(post('/issue/create', { token, form: issueForm(coord, { images: 0 }), expect: [400], name: 'POST /api/issue/create (no image)' }), 400, 'create without image');
    const bad = issueForm(uniqueCoord(data.salt, n * 50 + 49), { category: 'NOPE' });
    expectError(post('/issue/create', { token, form: bad, expect: [400], name: 'POST /api/issue/create (bad category)' }), 400, 'create with invalid category');
    const wrongFile = issueForm(uniqueCoord(data.salt, n * 50 + 48));
    wrongFile.images = textFile();
    expectError(post('/issue/create', { token, form: wrongFile, expect: [400, 500], name: 'POST /api/issue/create (non-image)' }), [400, 500], 'create with non-image file');
  });
  think();

  group('citizen: profile picture upload', () => {
    if (n % 5 === 0) {
      expectOk(patch('/auth/change-profile-pic', { token, form: { profilePic: image('me.jpg') } }), 'PATCH /auth/change-profile-pic', {
        validate: { 'mock url returned': (d, b) => JSON.stringify(b).indexOf('mock-cloudinary.local') !== -1 },
      });
    }
  });
  think();
}

function adminMailFlows(data, n) {
  const token = tokenOf(data, manifest.users.admins[laneIndex() % manifest.users.admins.length].email);

  group('admin: add member with OTP and remove it again', () => {
    if (n % 4 !== 0) return;
    const id = uniqueIdentity('k6member');
    const payload = { name: `K6 Member ${id.email.split('@')[0]}`, email: id.email, phoneNumber: id.phone, password: PASSWORD, district: 'Dhaka', role: 'moderator' };
    const add = expectOk(post('/admin/add-members', { token, json: payload }), 'POST /admin/add-members');
    if (!add.ok) return;
    const otp = waitForMail(id.email);
    if (!expectTrue(!!otp, 'OTP mail captured in the mock mailbox')) return;
    expectError(post('/admin/verify-member', { token, json: { email: id.email, otp: otp === '000000' ? '111111' : '000000' }, expect: [400], name: 'POST /api/admin/verify-member (wrong otp)' }), 400, 'wrong OTP rejected');
    expectOk(post('/admin/verify-member', { token, json: { email: id.email, otp } }), 'POST /admin/verify-member', { status: 201, validate: { 'role moderator': (d) => d.role === 'moderator' } });
    // remove exactly the member this iteration created (found by its unique name), never a seeded account
    const found = expectOk(get('/admin/all-member', { token, query: { name: payload.name }, name: 'GET /api/admin/all-member?name' }), 'created member is listed');
    const list = (found.body && found.body.data && (found.body.data.members || found.body.data.users)) || [];
    const mine = list.filter((m) => m.email === id.email)[0];
    if (expectTrue(!!mine, 'created member found by email')) {
      expectOk(del(`/admin/member/${mine._id}`, { token }), 'DELETE /admin/member/:id');
    }
  });
  think();
}

function contractorMailFlows(data, n) {
  const me = manifest.users.contractors[laneIndex() % manifest.users.contractors.length];
  const token = tokenOf(data, me.email);

  group('contractor: add staff with OTP', () => {
    if (n % 10 !== 0) return;
    const id = uniqueIdentity('k6staff');
    const body = { name: `K6 Staff ${id.email.split('@')[0]}`, email: id.email, phoneNumber: id.phone, password: PASSWORD, district: 'Dhaka' };
    if (!expectOk(post('/contractor/add-staff', { token, json: body }), 'POST /contractor/add-staff').ok) return;
    const otp = waitForMail(id.email);
    if (!expectTrue(!!otp, 'staff OTP mail captured in the mock mailbox')) return;
    expectError(post('/contractor/verify-add-staff', { token, json: { email: id.email, otp: otp === '000000' ? '111111' : '000000' }, expect: [400], name: 'POST /api/contractor/verify-add-staff (wrong otp)' }), 400, 'wrong OTP rejected');
    expectOk(post('/contractor/verify-add-staff', { token, json: { email: id.email, otp } }), 'POST /contractor/verify-add-staff', { status: [200, 201] });
    expectError(post('/contractor/add-staff', { token, json: Object.assign({}, body, { email: me.email }), expect: [400, 409], name: 'POST /api/contractor/add-staff (existing email)' }), [400, 409], 'existing email rejected');
  });
  think();
}

function moderatorMailFlows(data, n) {
  const token = tokenOf(data, manifest.users.moderators[laneIndex() % manifest.users.moderators.length].email);

  group('moderator: review citizen registration requests', () => {
    const id = takeFromPool(manifest.issues.citizenRequestIds, n);
    if (!id) return;
    if (n % 2 === 0) expectOk(post('/moderator/accept-citizen', { token, json: { requestId: id } }), 'POST /moderator/accept-citizen', { status: 201 });
    else expectOk(post('/moderator/reject-citizen', { token, json: { requestId: id, reason: 'K6: incomplete documents' } }), 'POST /moderator/reject-citizen');
  });
  think();

  group('moderator: review contractor requests', () => {
    const id = takeFromPool(manifest.issues.contractorRequestIds, n);
    if (!id) return;
    if (n % 2 === 0) expectOk(post('/moderator/accept-contractor', { token, json: { requestId: id } }), 'POST /moderator/accept-contractor', { status: 201 });
    else expectOk(post('/moderator/reject-contractor', { token, json: { requestId: id, reason: 'K6: license not verifiable' } }), 'POST /moderator/reject-contractor');
  });
  think();
}

function staffUploadFlows(data, n) {
  const mine = P().inProgress[laneIndex() % P().inProgress.length];
  const token = tokenOf(data, mine.staffEmail);
  let current = 0;
  {
    const r = get(`/staff/project/${mine.projectId}`, { token });
    const project = r.status === 200 ? (r.json().data.project || r.json().data) : null;
    current = Math.max(lastPercentage(project), lastProgress[mine.projectId] || 0);
  }

  group('staff: progress update with images', () => {
    if (n % 2 !== 0) return; // keeps the progressUpdates array from growing without bound in long runs
    const next = Math.min(99, current + 1 + (n % 3));
    lastProgress[mine.projectId] = next;
    expectOk(patch('/staff/update-project', {
      token,
      form: { projectId: mine.projectId, description: `K6 progress ${next}%`, progressPercentage: String(next), images: image('progress.jpg') },
    }), 'PATCH /staff/update-project', { validate: { 'update accepted': (d, b) => b.success === true } });
    // going backwards is not allowed
    expectError(patch('/staff/update-project', {
      token, form: { projectId: mine.projectId, description: 'K6 regress', progressPercentage: String(Math.max(0, next - 5)), images: image('p.jpg') }, expect: [400], name: 'PATCH /api/staff/update-project (regress)',
    }), 400, 'progress must not decrease');
  });
  think();

  group('staff: submit finished work (single-use pool)', () => {
    const p = takeFromPool(P().readyToSubmit, n);
    if (!p) return;
    const t = tokenOf(data, p.staffEmail);
    expectOk(patch('/staff/submit-project', { token: t, form: { projectId: p.projectId, description: 'K6 final submission', images: image('final.jpg') } }), 'PATCH /staff/submit-project', {
      validate: { 'success': (d, b) => b.success === true },
    });
    expectError(patch('/staff/submit-project', { token: t, form: { projectId: p.projectId, description: 'again', images: image('final.jpg') }, expect: [400, 409], name: 'PATCH /api/staff/submit-project (again)' }), [400, 409], 'cannot submit twice');
  });
  think();
}

function inspectorReportFlow(data, n) {


  group('inspector: details and report (single-use pool)', () => {
    const a = takeFromPool(manifest.inspections.assigned, n);
    if (!a) return;
    const token = tokenOf(data, a.inspectorEmail);
    expectOk(get(`/inspector/allocated-project-details/${a.projectId}`, { token }), 'GET /inspector/allocated-project-details/:id');
    // The backend only accepts a report on the scheduled visit day (Asia/Dhaka). Seeds are dated for the day they were created.
    if (data.seedDhakaDate !== dhakaToday()) {
      staleSeed.add(1);
      return;
    }
    const rep = REPORTS[n % REPORTS.length];
    const form = Object.assign({ projectId: a.projectId, images: image('inspection.jpg') }, rep);
    expectOk(patch('/inspector/set-report', { token, form }), `PATCH /inspector/set-report (${rep.result})`, { validate: { 'success': (d, b) => b.success === true } });
    expectError(patch('/inspector/set-report', { token, form: Object.assign({}, form, { images: image('again.jpg') }), expect: [400, 404, 409], name: 'PATCH /api/inspector/set-report (again)' }), [400, 404, 409], 'report cannot be filed twice');
  });
  think();
}

const MOCK = 'https://mock-cloudinary.local/';
const P = () => manifest.projects;

const FLOWS = [authMailFlows, citizenUploadFlows, adminMailFlows, contractorMailFlows, moderatorMailFlows, staffUploadFlows, inspectorReportFlow];

export function thirdPartyAccounts() {
  const P = manifest.projects;
  return mergeAccounts(
    manifest.users.authTest.map((u) => u.email), emailsOf(manifest.users.citizens), emailsOf(manifest.users.admins), emailsOf(manifest.users.contractors),
    emailsOf(manifest.users.moderators), P.inProgress.map((p) => p.staffEmail), P.readyToSubmit.map((p) => p.staffEmail),
    manifest.inspections.assigned.map((i) => i.inspectorEmail),
  );
}

export function thirdPartyFlow(data) {
  const n = iterationNo();
  FLOWS[n % FLOWS.length](data, n);
}
