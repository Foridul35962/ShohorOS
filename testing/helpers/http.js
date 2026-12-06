import http from 'k6/http';
import { API } from '../config/config.js';
import { recordApi } from '../utils/metrics.js';
import { cookieHeader } from './cookies.js';

const DEFAULT_EXPECTED = http.expectedStatuses({ min: 200, max: 299 });

function qs(query) {
  if (!query) return '';
  const parts = [];
  Object.keys(query).forEach((k) => {
    if (query[k] === undefined || query[k] === null) return;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(query[k])}`);
  });
  return parts.length ? `?${parts.join('&')}` : '';
}

function groupOf(path) {
  const seg = path.split('?')[0].split('/')[1] || '';
  const map = {
    auth: 'auth', issue: 'issues', moderator: 'moderator', admin: 'admin', contractor: 'contractor',
    staff: 'staff', officer: 'officer', inspector: 'inspector', notification: 'notifications', dashboard: 'dashboard',
  };
  return map[seg] || 'auth';
}

/**
 * Generic API call.
 *  o.token    : JWT (sent as the `token` cookie)
 *  o.json     : object -> JSON body
 *  o.form     : object -> multipart/form-data (values may be http.file(...))
 *  o.query    : object -> query string
 *  o.expect   : array of HTTP statuses that are NOT failures (default 2xx). Negative tests pass e.g. [401].
 *  o.name     : stable metric name (defaults to "METHOD /path/:id")
 *  o.group    : API group metric (default derived from path)
 *  o.headers  : extra headers
 */
export function request(method, path, o) {
  o = o || {};
  const url = `${API}${path}${qs(o.query)}`;
  const headers = Object.assign({}, o.headers || {});
  if (o.token) Object.assign(headers, cookieHeader(o.token));
  let body = null;
  if (o.json !== undefined) {
    body = JSON.stringify(o.json);
    headers['Content-Type'] = 'application/json';
  } else if (o.form) {
    body = o.form; // k6 builds the multipart body + boundary
  }
  const name = o.name || `${method} /api${path.replace(/[0-9a-f]{24}/g, ':id')}`;
  const params = {
    headers,
    tags: { name },
    timeout: o.timeout || '30s',
    responseCallback: o.expect ? http.expectedStatuses.apply(null, o.expect) : DEFAULT_EXPECTED,
  };
  const res = http.request(method, url, body, params);
  recordApi(o.group || (o.form ? 'upload' : groupOf(path)), res);
  return res;
}

export const get = (path, o) => request('GET', path, o);
export const post = (path, o) => request('POST', path, o);
export const put = (path, o) => request('PUT', path, o);
export const patch = (path, o) => request('PATCH', path, o);
export const del = (path, o) => request('DELETE', path, o);

/** Safe JSON body parse; null when the body is not JSON. */
export function parse(res) {
  try {
    return res.json();
  } catch (e) {
    return null;
  }
}

/** Raw (non-/api) request, used for the test-only /__k6 helper endpoints. */
export function raw(method, url, o) {
  o = o || {};
  return http.request(method, url, null, {
    headers: o.headers || {},
    tags: { name: o.name || `${method} ${url.replace(/[0-9a-f]{24}/g, ':id').split('?')[0]}` },
    timeout: '10s',
    responseCallback: http.expectedStatuses({ min: 200, max: 299 }),
  });
}
