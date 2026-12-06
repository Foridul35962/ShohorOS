import { thresholdsFor } from './thresholds.js';

export const SUMMARY_STATS = ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'];

/** Options shared by every suite/scenario file. */
export function baseOptions(profile, scenarios, extra) {
  return Object.assign(
    {
      scenarios,
      thresholds: thresholdsFor(profile),
      summaryTrendStats: SUMMARY_STATS,
      setupTimeout: '5m',
      teardownTimeout: '1m',
      noCookiesReset: false,
      userAgent: 'ShohorOS-K6-LocalTest/1.0',
    },
    extra || {}
  );
}
