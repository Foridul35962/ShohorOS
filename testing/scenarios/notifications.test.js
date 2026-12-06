// Notifications: list/paginate, unread count, mark read (single-use unread ids), read-all, delete, ownership isolation.
import { group } from 'k6';
import { manifest, settings, capLanes } from '../config/config.js';
import { get, patch, del } from '../helpers/http.js';
import { tokenOf } from '../helpers/auth.js';
import { expectOk, expectError } from '../helpers/checks.js';
import { takeFromPool } from '../helpers/pool.js';
import { bootstrap, iterationNo, think, mergeAccounts, emailsOf } from '../helpers/session.js';
import { baseOptions } from '../utils/options.js';
import { makeHandleSummary } from '../utils/report.js';

const citizens = () => manifest.users.citizens;
const ids = (email) => manifest.notifications.byUser[email] || [];
// seeds: index % 3 === 0 -> already read, others unread
const unreadIds = (email) => ids(email).filter((_, i) => i % 3 !== 0);
const readIds = (email) => ids(email).filter((_, i) => i % 3 === 0);

export function notificationAccounts() {
  return mergeAccounts(emailsOf(citizens()), emailsOf(manifest.users.moderators), emailsOf(manifest.users.admins), emailsOf(manifest.users.contractors));
}

export function notificationFlow(data) {
  const n = iterationNo();
  const L = citizens().length;
  const me = citizens()[n % L];
  const k = Math.floor(n / L); // how many times this citizen was used in this run
  const token = tokenOf(data, me.email);
  const other = citizens()[(n + 1) % L];

  group('notifications: list, pagination and unread count', () => {
    expectOk(get('/notification/all', { token }), 'GET /notification/all', {
      validate: { 'pagination present': (d) => !!d.pagination || Array.isArray(d.notifications) },
    });
    expectOk(get('/notification/all', { token, query: { page: 2 }, name: 'GET /api/notification/all?page' }), 'GET /notification/all?page=2');
    expectOk(get('/notification/all', { token, query: { page: 999 }, name: 'GET /api/notification/all?page' }), 'page beyond the end is empty, not an error');
    expectOk(get('/notification/unread-count', { token }), 'GET /notification/unread-count');
    ['moderators', 'admins', 'contractors'].forEach((g) => {
      const u = manifest.users[g][n % manifest.users[g].length];
      expectOk(get('/notification/all', { token: tokenOf(data, u.email) }), `GET /notification/all (${g})`);
    });
  });
  think();

  group('notifications: mark one as read (single-use unread ids)', () => {
    const list = unreadIds(me.email);
    const id = takeFromPool(list, k);
    if (!id) return;
    expectOk(patch(`/notification/read/${id}`, { token }), 'PATCH /notification/read/:id');
    expectError(patch(`/notification/read/${id}`, { token, expect: [404], name: 'PATCH /api/notification/read/:id (again)' }), 404, 'already read notification');
  });

  group('notifications: delete one (single-use read ids)', () => {
    const list = readIds(me.email);
    const id = takeFromPool(list, k);
    if (!id) return;
    expectOk(del(`/notification/delete/${id}`, { token }), 'DELETE /notification/delete/:id');
    expectError(del(`/notification/delete/${id}`, { token, expect: [404], name: 'DELETE /api/notification/delete/:id (again)' }), 404, 'already deleted');
  });

  group('notifications: read all', () => {
    // moderators' notifications are not used by any other step, so read-all is safe to repeat
    const mod = manifest.users.moderators[n % manifest.users.moderators.length];
    expectOk(patch('/notification/read-all', { token: tokenOf(data, mod.email) }), 'PATCH /notification/read-all');
    expectOk(get('/notification/unread-count', { token: tokenOf(data, mod.email) }), 'unread count after read-all', {
      validate: { 'unread is 0': (d) => d === 0 },
    });
  });
  think();

  group('notifications: validation and ownership negatives', () => {
    const foreign = unreadIds(other.email)[0];
    expectError(patch('/notification/read/bad', { token, expect: [400] }), 400, 'malformed id (read)');
    expectError(del('/notification/delete/bad', { token, expect: [400] }), 400, 'malformed id (delete)');
    expectError(patch('/notification/read/000000000000000000000001', { token, expect: [404] }), 404, 'unknown notification (read)');
    expectError(del('/notification/delete/000000000000000000000001', { token, expect: [404] }), 404, 'unknown notification (delete)');
    // another user's notification must be invisible to me
    expectError(patch(`/notification/read/${foreign}`, { token, expect: [404] }), 404, 'cannot read another user notification', { authz: true });
    expectError(del(`/notification/delete/${foreign}`, { token, expect: [404] }), 404, 'cannot delete another user notification', { authz: true });
    expectError(get('/notification/all', { expect: [401] }), 401, 'unauthenticated list', { authz: true });
    expectError(patch('/notification/read-all', { expect: [401] }), 401, 'unauthenticated read-all', { authz: true });
  });
}

export const options = baseOptions('smoke', {
  notifications: { executor: 'constant-vus', vus: settings.vus || 2, duration: settings.duration || '20s', exec: 'notificationFlow' },
});
export function setup() {
  return bootstrap(notificationAccounts());
}
export default function (data) {
  notificationFlow(data);
}
export const handleSummary = makeHandleSummary('notifications');
