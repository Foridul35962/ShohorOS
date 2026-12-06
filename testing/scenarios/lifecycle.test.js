// End-to-end civic workflow, one dedicated account chain per lane (VU), using only calls that need no third party:
// seeded REPORTED issue -> moderator accepts -> admin starts auction -> contractor bids -> deadline passes
// -> admin selects winner -> project PLANNED -> contractor starts it with a staff member -> project readable by
// contractor and staff. Steps that upload images to Cloudinary (progress update, submit, inspection report) and
// issue creation are NOT part of this suite because they would call a third-party service.
import { group, sleep } from 'k6';
import exec from 'k6/execution';
import { manifest, settings, capLanes } from '../config/config.js';
import { get, post, patch } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectTrue } from '../helpers/checks.js';
import { bidPayload, futureISO, poolItem } from '../helpers/data-generator.js';
import { workflowsCompleted, workflowFailureRate, lifecycleDuration, poolExhausted } from '../utils/metrics.js';
import { bootstrap, laneIndex, iterationNo, mergeAccounts } from '../helpers/session.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

const AUCTION_WINDOW_MS = Number(__ENV.K6_AUCTION_WINDOW_MS || 6000);

export function lifecycleAccounts() {
  const u = manifest.users;
  return mergeAccounts([u.moderators[0].email, u.admins[0].email], u.contractors.map((x) => x.email), u.staff.lifecycle.map((x) => x.email));
}

export function lifecycleFlow(data) {
  const lane = laneIndex();
  const n = iterationNo();
  const u = manifest.users;
  // A staff member can hold one unfinished project at a time, so every iteration of a lane uses the next staff member
  // that belongs to that lane's contractor (seeded as lifecycle[lane + LANES * k]).
  const staffRec = u.staff.lifecycle[lane + manifest.scale.lanes * exec.vu.iterationInScenario];
  if (!staffRec) { poolExhausted.add(1); return; }
  const t = {
    moderator: tokenOf(data, u.moderators[0].email),
    admin: tokenOf(data, u.admins[0].email),
    contractor: tokenOf(data, u.contractors[lane % u.contractors.length].email),
    staff: tokenOf(data, staffRec.email),
  };
  const staffId = staffRec.id;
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

  // reserved from the END of the seeded REPORTED pool (the moderator scenario consumes it from the front)
  const pool = manifest.issues.moderationIssueIds;
  issueId = poolItem(pool, pool.length - 1 - n);
  if (!issueId) { poolExhausted.add(1); return; }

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

  step('7 project is IN_PROGRESS for contractor and staff', () => {
    const p = expectOk(get(`/contractor/project/${projectId}`, { token: t.contractor }), 'lifecycle: project readable by contractor', {
      validate: { 'project started': (d) => JSON.stringify(d).indexOf('IN_PROGRESS') !== -1 },
    });
    const sp = expectOk(get(`/staff/project/${projectId}`, { token: t.staff }), 'lifecycle: project readable by assigned staff');
    return { ok: p.ok && sp.ok };
  });

  if (ok) {
    workflowsCompleted.add(1);
    workflowFailureRate.add(0);
    lifecycleDuration.add(Date.now() - started);
  }
}

export const options = baseOptions('smoke', {
  lifecycle: { executor: 'per-vu-iterations', vus: capLanes(settings.vus || 1), iterations: Number(__ENV.K6_LIFECYCLE_ITERATIONS || 2), maxDuration: '5m', exec: 'lifecycleFlow' },
});
export function setup() {
  return bootstrap(lifecycleAccounts());
}
export default function (data) {
  lifecycleFlow(data);
}
export const handleSummary = makeHandleSummary('lifecycle');
