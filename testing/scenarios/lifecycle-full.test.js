// FULL end-to-end civic workflow (needs K6_THIRD_PARTY=true + fake Cloudinary/Brevo), one dedicated account chain per lane (VU):
// citizen reports issue -> moderator accepts -> admin starts auction -> contractor bids -> deadline passes
// -> admin selects winner -> contractor starts project -> staff reports progress (100%) and submits
// -> officer allocates inspector -> inspector files PASSED report -> project COMPLETED / issue RESOLVED.
import { group, sleep } from 'k6';
import { manifest, settings, capLanes } from '../config/config.js';
import { get, post, patch } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectTrue } from '../helpers/checks.js';
import { issueForm, uniqueCoord, image, bidPayload, futureISO } from '../helpers/data-generator.js';
import { workflowsCompleted, workflowFailureRate, lifecycleDuration, staleSeed } from '../utils/metrics.js';
import { bootstrap, laneIndex, iterationNo, mergeAccounts, dhakaToday } from '../helpers/session.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

const MOCK_URL_PREFIX = 'https://mock-cloudinary.local/';
const AUCTION_WINDOW_MS = Number(__ENV.K6_AUCTION_WINDOW_MS || 6000);

export function lifecycleFullAccounts() {
  const u = manifest.users;
  return mergeAccounts(u.citizens.map((x) => x.email), [u.moderators[0].email, u.admins[0].email, u.officers.ROAD.email],
    u.contractors.map((x) => x.email), u.staff.lifecycle.map((x) => x.email), u.inspectors.lifecycle.map((x) => x.email));
}

export function lifecycleFullFlow(data) {
  const lane = laneIndex();
  const n = iterationNo();
  const u = manifest.users;
  const t = {
    citizen: tokenOf(data, u.citizens[lane % u.citizens.length].email),
    moderator: tokenOf(data, u.moderators[0].email),
    admin: tokenOf(data, u.admins[0].email),
    officer: tokenOf(data, u.officers.ROAD.email),
    contractor: tokenOf(data, u.contractors[lane % u.contractors.length].email),
    staff: tokenOf(data, u.staff.lifecycle[lane % u.staff.lifecycle.length].email),
    inspector: tokenOf(data, u.inspectors.lifecycle[lane % u.inspectors.lifecycle.length].email),
  };
  const staffId = u.staff.lifecycle[lane % u.staff.lifecycle.length].id;
  const inspectorId = u.inspectors.lifecycle[lane % u.inspectors.lifecycle.length].id;
  const started = Date.now();
  let ok = true;
  const step = (label, fn) => {
    if (!ok) return;
    let res;
    group(`lifecycle: ${label}`, () => { res = fn(); });
    if (!res || !res.ok) { ok = false; workflowFailureRate.add(1); }
    return res;
  };
  let issueId, auctionId, bidId, projectId;

  const created = step('1 citizen reports issue', () => expectOk(
    post('/issue/create', { token: t.citizen, form: issueForm(uniqueCoord(data.salt, 100000 + n * 50 + lane), { category: 'ROAD', title: `K6 lifecycle ${n}` }) }),
    'lifecycle: create issue', { status: 201, validate: { 'not duplicate': (d) => d.isDuplicate === false } }));
  if (created && created.ok) issueId = created.body.data.issue._id;

  step('2 moderator accepts', () => expectOk(post('/moderator/accept-issue', { token: t.moderator, json: { issueId, priority: 3 } }), 'lifecycle: accept issue'));

  const auction = step('3 admin starts auction', () => expectOk(
    post(`/admin/start-auction/${issueId}`, { token: t.admin, json: { deadline: futureISO(AUCTION_WINDOW_MS) } }), 'lifecycle: start auction', { status: 201 }));
  if (auction && auction.ok) auctionId = auction.body.data._id || auction.body.data.auctionId;

  const bid = step('4 contractor bids', () => expectOk(post('/contractor/add-bid', { token: t.contractor, json: bidPayload(auctionId, n) }), 'lifecycle: add bid', { status: 201 }));
  if (bid && bid.ok) bidId = bid.body.data._id;

  if (ok) sleep(AUCTION_WINDOW_MS / 1000 + 1.5); // wait for the auction deadline to pass

  step('5 admin selects winner', () => expectOk(post(`/admin/auction-winner/${auctionId}`, { token: t.admin, json: { bidId } }), 'lifecycle: select winner', { status: [200, 201] }));

  const planned = step('6a contractor finds planned project', () => {
    const r = expectOk(get('/contractor/all-projects', { token: t.contractor, query: { projectStatus: 'PLANNED' }, name: 'GET /api/contractor/all-projects?projectStatus' }), 'lifecycle: list planned projects');
    if (r.ok) {
      const d = r.body.data;
      const list = d.projects || d.data || d;
      const mine = (Array.isArray(list) ? list : []).filter((p) => JSON.stringify(p).indexOf(issueId) !== -1)[0];
      projectId = mine && (mine._id || mine.projectId);
      r.ok = expectTrue(!!projectId, 'lifecycle: planned project linked to the issue');
    }
    return r;
  });

  step('6b contractor starts project', () => expectOk(
    patch('/contractor/start-project', { token: t.contractor, json: { projectId, staffId, startDate: futureISO(120000) } }), 'lifecycle: start project'));

  step('7 staff reports progress to 100%', () => {
    expectOk(patch('/staff/update-project', { token: t.staff, form: { projectId, description: 'K6 halfway', progressPercentage: '50', images: image('p1.jpg') } }), 'lifecycle: progress 50');
    const r = expectOk(patch('/staff/update-project', { token: t.staff, form: { projectId, description: 'K6 done', progressPercentage: '100', images: image('p2.jpg') } }), 'lifecycle: progress 100');
    return r;
  });

  step('8 staff submits work', () => expectOk(patch('/staff/submit-project', { token: t.staff, form: { projectId, description: 'K6 submit', images: image('s.jpg') } }), 'lifecycle: submit work'));

  // inspection is only accepted on the scheduled Dhaka calendar day
  const visit = new Date(Date.now() + 90000);
  const sameDay = new Date(visit.getTime() + 6 * 3600000).toISOString().slice(0, 10) === dhakaToday();
  step('9 officer allocates inspector', () => expectOk(
    post('/officer/allocate-inspector', { token: t.officer, json: { projectId, inspectorId, date: visit.toISOString() } }), 'lifecycle: allocate inspector', { status: [200, 201] }));

  if (ok && !sameDay) { staleSeed.add(1); return; } // crossed midnight in Dhaka: the report would be refused by design

  step('10 inspector files PASSED report', () => expectOk(
    patch('/inspector/set-report', { token: t.inspector, form: { projectId, findings: 'K6: all good', result: 'PASSED', reinspectionRequired: 'false', images: image('i.jpg') } }), 'lifecycle: inspection PASSED'));

  step('11 project completed and issue resolved', () => {
    const p = expectOk(get(`/contractor/project/${projectId}`, { token: t.contractor }), 'lifecycle: project readable', {
      validate: { 'project COMPLETED': (d) => JSON.stringify(d).indexOf('COMPLETED') !== -1 },
    });
    const i = expectOk(get(`/issue/public/${issueId}`, { token: t.citizen }), 'lifecycle: issue readable', { validate: { 'issue RESOLVED': (d) => d.status === 'RESOLVED' } });
    return { ok: p.ok && i.ok };
  });

  if (ok) {
    workflowsCompleted.add(1);
    workflowFailureRate.add(0);
    lifecycleDuration.add(Date.now() - started);
  }
}

export const options = baseOptions('smoke', {
  lifecycle: { executor: 'per-vu-iterations', vus: capLanes(settings.vus || 1), iterations: Number(__ENV.K6_LIFECYCLE_ITERATIONS || 2), maxDuration: '5m', exec: 'lifecycleFullFlow' },
});
export function setup() {
  return bootstrap(lifecycleFullAccounts());
}
export default function (data) {
  lifecycleFullFlow(data);
}
export const handleSummary = makeHandleSummary('lifecycle');
