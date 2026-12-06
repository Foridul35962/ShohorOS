// Auctions (read-only): admin listing/filters/details/bids and the contractor-side view of active auctions.
import { group } from 'k6';
import { manifest, settings } from '../config/config.js';
import { get } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectError } from '../helpers/checks.js';
import { bootstrap, iterationNo, think, mergeAccounts } from '../helpers/session.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

export function auctionsAccounts() {
  return mergeAccounts([manifest.users.admins[0].email, manifest.users.ctgAdmins[0].email, manifest.users.contractors[0].email]);
}

export function auctionsFlow(data) {
  const n = iterationNo();
  const admin = tokenOf(data, manifest.users.admins[0].email);
  const ctgAdmin = tokenOf(data, manifest.users.ctgAdmins[0].email);
  const contractor = tokenOf(data, manifest.users.contractors[0].email);
  const active = manifest.auctions.activeAuctions[n % manifest.auctions.activeAuctions.length];
  const awaiting = manifest.auctions.awaitingAuctions[n % manifest.auctions.awaitingAuctions.length];

  group('auctions: admin listings and filters', () => {
    ['ACTIVE', 'AWAITING_SELECTION', 'ENDED', 'WINNER_SELECTED'].forEach((s) =>
      expectOk(get('/admin/all-auctions', { token: admin, query: { status: s }, name: 'GET /api/admin/all-auctions?status' }), `all-auctions status=${s}`));
    expectOk(get('/admin/all-auctions', { token: admin, query: { category: active.category, page: 1 }, name: 'GET /api/admin/all-auctions?category' }), 'all-auctions by category');
    expectError(get('/admin/all-auctions', { token: admin, query: { status: 'NOPE' }, expect: [400] }), 400, 'invalid status');
  });
  think();
  group('auctions: details and bids', () => {
    expectOk(get(`/admin/auction-details/${active.auctionId}`, { token: admin }), 'GET /admin/auction-details/:id (active)');
    expectOk(get(`/admin/auction-bits/${active.auctionId}`, { token: admin }), 'GET /admin/auction-bits/:id (active)');
    expectOk(get(`/admin/auction-details/${awaiting.auctionId}`, { token: admin }), 'GET /admin/auction-details/:id (awaiting)');
    expectOk(get(`/admin/auction-bits/${awaiting.auctionId}`, { token: admin }), 'GET /admin/auction-bits/:id (awaiting)', {
      validate: { 'bids listed': (d) => JSON.stringify(d).length > 20 },
    });
    expectOk(get(`/contractor/issue/${active.issueId}`, { token: contractor }), 'contractor sees auctionable issue');
  });
  group('auctions: access control', () => {
    expectError(get(`/admin/auction-details/${active.auctionId}`, { token: ctgAdmin, expect: [403, 404] }), [403, 404], 'other-district admin cannot read auction', { authz: true });
    expectError(get(`/admin/auction-details/${active.auctionId}`, { token: contractor, expect: [403] }), 403, 'contractor cannot use admin auction route', { authz: true });
    expectError(get('/admin/auction-details/bad', { token: admin, expect: [400] }), 400, 'malformed auction id');
    expectError(get('/admin/all-auctions', { expect: [401] }), 401, 'unauthenticated', { authz: true });
  });
}

export const options = baseOptions('smoke', {
  auctions: { executor: 'constant-vus', vus: settings.vus || 2, duration: settings.duration || '20s', exec: 'auctionsFlow' },
});
export function setup() {
  return bootstrap(auctionsAccounts());
}
export default function (data) {
  auctionsFlow(data);
}
export const handleSummary = makeHandleSummary('auctions');
