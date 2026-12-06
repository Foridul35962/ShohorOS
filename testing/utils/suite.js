// Builds the k6 `options.scenarios` for each suite profile from one weighted flow table, so every suite
// exercises the same business flows and differs only in load shape. All sizes are configurable via env:
//   K6_VUS (steady VUs), K6_MAX_VUS (stress peak), K6_SPIKE_VUS, K6_DURATION, K6_RAMP_UP, K6_RAMP_DOWN.
import { settings, capLanes, LANES } from '../config/config.js';
import { environment } from '../config/environments.js';
import { baseOptions } from './options.js';
import { bootstrap } from '../helpers/session.js';
import * as S from '../scenarios/index.js';

// weight = share of the total VUs; lane = needs a dedicated per-VU account chain (VUs capped to LANES)
export const FLOWS = [
  { name: 'citizen', exec: 'citizenFlow', weight: 0.26, lane: true },
  { name: 'contractor', exec: 'contractorFlow', weight: 0.10, lane: true },
  { name: 'auth', exec: 'authFlow', weight: 0.07 },
  { name: 'notifications', exec: 'notificationFlow', weight: 0.08 },
  { name: 'dashboard', exec: 'dashboardFlow', weight: 0.08 },
  { name: 'issues', exec: 'issuesFlow', weight: 0.07 },
  { name: 'projects', exec: 'projectsFlow', weight: 0.05, lane: true },
  { name: 'auctions', exec: 'auctionsFlow', weight: 0.04 },
  { name: 'admin', exec: 'adminFlow', weight: 0.07 },
  { name: 'moderator', exec: 'moderatorFlow', weight: 0.06 },
  { name: 'officer', exec: 'officerFlow', weight: 0.05 },
  { name: 'staff', exec: 'staffFlow', weight: 0.05, lane: true },
  { name: 'inspector', exec: 'inspectorFlow', weight: 0.05, lane: true },
];

// Mail/OTP and upload flows are part of every suite only when explicitly enabled (K6_THIRD_PARTY=true).
if (environment.thirdParty) FLOWS.push({ name: 'thirdParty', exec: 'thirdPartyFlow', weight: 0.12, lane: true });

const share = (total, f) => {
  const v = Math.max(1, Math.round(total * f.weight));
  return f.lane ? capLanes(v) : v;
};
const secs = (s, d) => (s ? s : d);

function perFlow(build) {
  const out = {};
  FLOWS.forEach((f, i) => { out[f.name] = Object.assign({ exec: f.exec }, build(f, i)); });
  return out;
}

// the slow end-to-end lifecycle always runs with a small fixed number of VUs
function lifecycle(extra) {
  return { lifecycle: Object.assign({ exec: environment.thirdParty ? 'lifecycleFullFlow' : 'lifecycleFlow', executor: 'per-vu-iterations', vus: capLanes(Math.min(settings.vus || 2, 3)), iterations: Number(__ENV.K6_LIFECYCLE_ITERATIONS || 2), maxDuration: '10m' }, extra || {}) };
}

export function scenariosFor(profile) {
  const dur = settings.duration;
  switch (profile) {
    case 'smoke':
      return Object.assign(perFlow(() => ({ executor: 'constant-vus', vus: 1, duration: secs(dur, '30s') })), lifecycle({ vus: 1, iterations: 1 }));
    case 'load': {
      const total = settings.vus || 20;
      return Object.assign(perFlow((f) => {
        const v = share(total, f);
        return { executor: 'ramping-vus', startVUs: 0, gracefulRampDown: '10s', stages: [
          { duration: secs(settings.rampUp, '30s'), target: v }, { duration: secs(dur, '2m'), target: v }, { duration: secs(settings.rampDown, '20s'), target: 0 }] };
      }), lifecycle());
    }
    case 'stress': {
      const peak = settings.maxVus || 80;
      const step = secs(dur, '30s');
      return perFlow((f) => {
        const v = (frac) => Math.max(1, f.lane ? capLanes(Math.round(share(peak, f) * frac)) : Math.round(share(peak, f) * frac));
        return { executor: 'ramping-vus', startVUs: 1, gracefulRampDown: '15s', stages: [
          { duration: step, target: v(0.25) }, { duration: step, target: v(0.5) }, { duration: step, target: v(0.75) },
          { duration: step, target: v(1) }, { duration: step, target: v(1) }, { duration: secs(settings.rampDown, '20s'), target: 0 }] };
      });
    }
    case 'spike': {
      const base = settings.vus || 6;
      const spike = settings.spikeVus || 80;
      return perFlow((f) => {
        const b = share(base, f);
        const p = share(spike, f);
        return { executor: 'ramping-vus', startVUs: b, gracefulRampDown: '10s', stages: [
          { duration: '20s', target: b }, { duration: secs(settings.rampUp, '10s'), target: p }, { duration: secs(dur, '30s'), target: p },
          { duration: secs(settings.rampDown, '10s'), target: b }, { duration: '30s', target: b }, { duration: '10s', target: 0 }] };
      });
    }
    case 'soak': {
      const total = settings.vus || 10;
      return perFlow((f) => ({ executor: 'constant-vus', vus: share(total, f), duration: secs(dur, '10m') }));
    }
    case 'role-based': {
      // one role at a time so each role's latency is measured in isolation
      const vus = settings.vus || 2;
      const each = secs(dur, '20s');
      const toSec = (d) => (/m$/.test(d) ? parseInt(d, 10) * 60 : parseInt(d, 10));
      const slot = toSec(each) + 5;
      const sc = perFlow((f, i) => ({ executor: 'constant-vus', vus: f.lane ? capLanes(vus) : vus, duration: each, startTime: `${i * slot}s`, gracefulStop: '5s' }));
      return Object.assign(sc, lifecycle({ vus: 1, iterations: 1, startTime: `${FLOWS.length * slot}s` }));
    }
    default:
      throw new Error(`unknown profile ${profile}`);
  }
}

export function suiteOptions(profile) {
  return baseOptions(profile, scenariosFor(profile));
}

export function suiteSetup() {
  const all = [S.authAccounts, S.citizenAccounts, S.moderatorAccounts, S.officerAccounts, S.adminAccounts, S.contractorAccounts,
    S.staffAccounts, S.inspectorAccounts, S.notificationAccounts, S.dashboardAccounts, S.issuesAccounts, S.projectsAccounts,
    S.auctionsAccounts, S.lifecycleAccounts].concat(environment.thirdParty ? [S.lifecycleFullAccounts, S.thirdPartyAccounts] : []).reduce((acc, fn) => acc.concat(fn()), []);
  return bootstrap(Array.from(new Set(all)));
}
