import exec from 'k6/execution';
import { sleep } from 'k6';
import { manifest, LANES, settings } from '../config/config.js';
import { loginMany, preflight, thirdPartyPreflight } from './auth.js';
import { environment } from '../config/environments.js';
import { image } from './data-generator.js';

/** Today's calendar date in Asia/Dhaka (UTC+6, no DST) as YYYY-MM-DD. */
export function dhakaToday() {
  return new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * Shared setup(): runs the preflight (reachable, rate limit high enough), then logs in every account the
 * suite needs exactly once. Returns plain data that K6 passes to every VU.
 */
export function bootstrap(emails) {
  const health = preflight();
  // spare seeded accounts used only for the third-party probe (never part of a lane)
  const probeCitizen = manifest.users.citizens[manifest.users.citizens.length - 1];
  const probeMail = manifest.users.authTest[manifest.users.authTest.length - 1];
  const tokens = loginMany(environment.thirdParty ? emails.concat([probeCitizen.email]) : emails);
  if (environment.thirdParty) health.fakeServices = thirdPartyPreflight(probeCitizen.email, tokens[probeCitizen.email], probeMail.email, image('probe.jpg'));
  return {
    tokens,
    salt: Math.floor(Math.random() * 100000),
    startedAt: Date.now(),
    dhakaDate: dhakaToday(),
    seedDhakaDate: manifest.dhakaDate,
    backend: health,
  };
}

/** 0-based lane for this VU. Each lane owns dedicated users, so VUs of lane-based scenarios must be <= LANES. */
export const laneIndex = () => (exec.vu.idInTest - 1) % LANES;
/** Unique sequential number of the current iteration within the running scenario. */
export const iterationNo = () => exec.scenario.iterationInTest;

export function think(factor) {
  if (settings.think > 0) sleep(settings.think * (factor || 1) * (0.5 + Math.random()));
}

/** Merge account lists from several scenarios (deduplicated). */
export function mergeAccounts(/* ...lists */) {
  const out = [];
  for (let i = 0; i < arguments.length; i++) arguments[i].forEach((e) => out.indexOf(e) === -1 && out.push(e));
  return out;
}
export const emailsOf = (list) => list.map((u) => u.email);
