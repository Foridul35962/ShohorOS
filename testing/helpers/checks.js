import { check } from 'k6';
import { parse } from './http.js';
import { isApiEnvelope, isErrorEnvelope } from './validation.js';
import { workflowFailureRate, authzViolationRate, knownInvalidToken500 } from '../utils/metrics.js';

const asArray = (v) => (Array.isArray(v) ? v : [v]);

/**
 * Positive check. Verifies status, JSON envelope and optional extra validators.
 * Counts toward workflow_failure_rate (opts.workflow=false to opt out).
 * Returns { ok, body }.
 */
export function expectOk(res, label, opts) {
  opts = opts || {};
  const codes = opts.status ? asArray(opts.status) : [200, 201];
  const body = parse(res);
  const checks = {};
  checks[`${label}: status ${codes.join('|')}`] = (r) => codes.indexOf(r.status) !== -1;
  checks[`${label}: json envelope success`] = () => isApiEnvelope(body) && body.success === true;
  const v = opts.validate || {};
  Object.keys(v).forEach((k) => {
    checks[`${label}: ${k}`] = () => {
      try {
        return !!v[k](body && body.data, body, res);
      } catch (e) {
        return false;
      }
    };
  });
  const ok = check(res, checks);
  if (opts.workflow !== false) workflowFailureRate.add(!ok);
  return { ok, body };
}

/**
 * Negative check: the backend must reject with one of `status` and a well-formed error envelope.
 * opts.authz=true marks it an authorization check -> a pass-through is recorded as authz_violation_rate.
 */
export function expectError(res, status, label, opts) {
  opts = opts || {};
  const codes = asArray(status);
  const body = parse(res);
  const ok = check(res, {
    [`${label}: rejected with ${codes.join('|')}`]: (r) => codes.indexOf(r.status) !== -1,
    [`${label}: error envelope`]: () => isErrorEnvelope(body),
  });
  if (opts.authz) authzViolationRate.add(!ok);
  return { ok, body };
}

/** Rejected token (invalid/expired/bad signature). The backend currently answers 500 for jwt errors. */
export function expectRejectedToken(res, label) {
  const body = parse(res);
  const ok = check(res, {
    [`${label}: not authenticated (401|500)`]: (r) => r.status === 401 || r.status === 500,
    [`${label}: no data leaked`]: () => !body || body.data === null || body.data === undefined,
  });
  if (res.status === 500) knownInvalidToken500.add(1);
  authzViolationRate.add(!ok);
  return ok;
}

/** Generic named assertion that also feeds workflow_failure_rate. */
export function expectTrue(cond, label, opts) {
  const ok = check(null, { [label]: () => !!cond });
  if (!opts || opts.workflow !== false) workflowFailureRate.add(!ok);
  return ok;
}
