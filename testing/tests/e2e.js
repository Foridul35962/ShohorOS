// End-to-end business workflow: seeded issue -> moderator accepts -> admin auction -> contractor bid -> winner
// -> project start (no Cloudinary / e-mail steps). One dedicated account chain per VU (max = seeded lanes).
import { lifecycleFlow, lifecycleAccounts } from '../scenarios/lifecycle.test.js';
import { lifecycleFullFlow, lifecycleFullAccounts } from '../scenarios/lifecycle-full.test.js';
import { environment } from '../config/environments.js';
import { baseOptions } from '../utils/options.js';
import { capLanes, settings } from '../config/config.js';
import { bootstrap } from '../helpers/session.js';
import { makeHandleSummary } from '../utils/report.js';

export { lifecycleFlow, lifecycleFullFlow };
const FULL = environment.thirdParty; // K6_THIRD_PARTY=true: full lifecycle incl. uploads (needs the fake Cloudinary/Brevo)
export const options = baseOptions('smoke', {
  e2e: {
    executor: 'per-vu-iterations', exec: FULL ? 'lifecycleFullFlow' : 'lifecycleFlow',
    vus: capLanes(settings.vus || 2), iterations: Number(__ENV.K6_LIFECYCLE_ITERATIONS || 3), maxDuration: '15m',
  },
});
export function setup() { return bootstrap(FULL ? lifecycleFullAccounts() : lifecycleAccounts()); }
export const handleSummary = makeHandleSummary('e2e');
