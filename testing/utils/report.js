// handleSummary(): console summary + timestamped JSON, TXT and HTML reports in testing/results/ (relative to the
// directory you run k6 from - run k6 from the project root, or set K6_RESULTS_DIR).
// No remote imports (works offline).

const fmt = (v, d = 2) => (typeof v === 'number' && isFinite(v) ? v.toFixed(d) : 'n/a');
const ms = (v) => (typeof v === 'number' && isFinite(v) ? `${v.toFixed(1)}ms` : 'n/a');

function metricVals(data, name) {
  const m = data.metrics[name];
  return m ? m.values : null;
}

function collectChecks(group, out) {
  (group.checks || []).forEach((c) => out.push(c));
  (group.groups || []).forEach((g) => collectChecks(g, out));
  return out;
}

export function buildSummary(data, suite) {
  const dur = metricVals(data, 'http_req_duration') || {};
  const reqs = metricVals(data, 'http_reqs') || {};
  const failed = metricVals(data, 'http_req_failed') || {};
  const checks = metricVals(data, 'checks') || {};
  const iter = metricVals(data, 'iteration_duration') || {};
  const totalReqs = reqs.count || 0;
  const failedReqs = failed.passes || 0; // for a Rate, "passes" = number of true (failed) samples

  const thresholds = [];
  Object.keys(data.metrics).forEach((name) => {
    const t = data.metrics[name].thresholds;
    if (t) Object.keys(t).forEach((expr) => thresholds.push({ metric: name, threshold: expr, ok: !!t[expr].ok }));
  });

  const apiGroups = {};
  Object.keys(data.metrics).forEach((n) => {
    if (n.indexOf('api_duration_') === 0 && data.metrics[n].values.avg !== undefined) {
      const v = data.metrics[n].values;
      apiGroups[n.replace('api_duration_', '')] = { avg: v.avg, med: v.med, p90: v['p(90)'], p95: v['p(95)'], p99: v['p(99)'], max: v.max };
    }
  });

  const allChecks = collectChecks(data.root_group, []);
  const failingChecks = allChecks.filter((c) => c.fails > 0).sort((a, b) => b.fails - a.fails).slice(0, 25).map((c) => ({ name: c.name, passes: c.passes, fails: c.fails }));

  const counter = (n) => (data.metrics[n] ? data.metrics[n].values.count || 0 : 0);
  const rate = (n) => (data.metrics[n] ? data.metrics[n].values.rate : null);

  return {
    suite,
    generatedAt: new Date().toISOString(),
    testDurationSeconds: data.state ? data.state.testRunDurationMs / 1000 : null,
    totals: {
      requests: totalReqs,
      successfulRequests: totalReqs - failedReqs,
      failedRequests: failedReqs,
      requestsPerSecond: reqs.rate,
      iterations: counter('iterations'),
      maxVUs: data.metrics.vus_max ? data.metrics.vus_max.values.max : null,
    },
    statusDistribution: {
      '2xx': counter('http_status_2xx'), '3xx': counter('http_status_3xx'), '4xx': counter('http_status_4xx'),
      '429 (rate limited, subset of 4xx)': counter('http_status_429'), '5xx': counter('http_status_5xx'), 'network error': counter('http_status_network_error'),
    },
    dataTransfer: { receivedBytes: counter('data_received'), sentBytes: counter('data_sent') },
    responseTimeMs: {
      avg: dur.avg, median: dur.med, p90: dur['p(90)'], p95: dur['p(95)'], p99: dur['p(99)'], max: dur.max, min: dur.min,
    },
    iterationDurationMs: { avg: iter.avg, p95: iter['p(95)'], max: iter.max },
    checks: { successRate: checks.rate, passes: checks.passes, fails: checks.fails },
    business: {
      authFailureRate: rate('auth_failure_rate'),
      workflowFailureRate: rate('workflow_failure_rate'),
      authzViolationRate: rate('authz_violation_rate'),
      workflowsCompleted: counter('workflows_completed'),
      authRateLimited: counter('auth_rate_limited'),
      poolExhaustedSkips: counter('pool_exhausted'),
      staleSeedSkips: counter('stale_seed_skips'),
      knownIssueInvalidToken500: counter('known_issue_invalid_token_500'),
      knownIssueCrossDistrictOfficerRead: counter('known_issue_cross_district_officer_read'),
    },
    apiGroups,
    failingChecks,
    thresholds,
    thresholdsPassed: thresholds.every((t) => t.ok),
  };
}

export function renderText(s) {
  const L = [];
  L.push('='.repeat(72));
  L.push(`ShohorOS K6 report - suite: ${s.suite}`);
  L.push(`Generated: ${s.generatedAt}   Duration: ${fmt(s.testDurationSeconds, 1)}s   Max VUs: ${s.totals.maxVUs}`);
  L.push('='.repeat(72));
  L.push('');
  L.push('REQUESTS');
  L.push(`  total          : ${s.totals.requests}`);
  L.push(`  successful     : ${s.totals.successfulRequests}`);
  L.push(`  failed         : ${s.totals.failedRequests}  (unexpected status only; expected 4xx in negative tests are not failures)`);
  L.push(`  requests/sec   : ${fmt(s.totals.requestsPerSecond)}`);
  L.push(`  iterations     : ${s.totals.iterations}`);
  L.push('');
  L.push('HTTP STATUS DISTRIBUTION');
  Object.keys(s.statusDistribution).forEach((k) => L.push(`  ${k.padEnd(34)}: ${s.statusDistribution[k]}`));
  L.push('');
  L.push('RESPONSE TIME (http_req_duration)');
  L.push(`  avg ${ms(s.responseTimeMs.avg)} | median ${ms(s.responseTimeMs.median)} | p90 ${ms(s.responseTimeMs.p90)} | p95 ${ms(s.responseTimeMs.p95)} | p99 ${ms(s.responseTimeMs.p99)} | max ${ms(s.responseTimeMs.max)}`);
  L.push('');
  L.push(`CHECKS: success rate ${fmt((s.checks.successRate || 0) * 100)}%  (${s.checks.passes} passed, ${s.checks.fails} failed)`);
  L.push('');
  L.push('BUSINESS METRICS');
  L.push(`  auth failure rate     : ${fmt((s.business.authFailureRate || 0) * 100)}%`);
  L.push(`  workflow failure rate : ${fmt((s.business.workflowFailureRate || 0) * 100)}%`);
  L.push(`  authz violations      : ${fmt((s.business.authzViolationRate || 0) * 100)}%`);
  L.push(`  logins answered 429 by the limiter (not failures): ${s.business.authRateLimited}`);
  L.push(`  lifecycle workflows completed : ${s.business.workflowsCompleted}`);
  L.push(`  single-use pool exhausted (skipped steps): ${s.business.poolExhaustedSkips}`);
  L.push(`  stale-seed skips (inspection day mismatch): ${s.business.staleSeedSkips}`);
  L.push(`  invalid-JWT responses with HTTP 500 (backend finding): ${s.business.knownIssueInvalidToken500}`);
  L.push(`  cross-district officer project reads (backend finding): ${s.business.knownIssueCrossDistrictOfficerRead}`);
  L.push('');
  L.push('API GROUP RESPONSE TIMES (ms)                    avg     med     p90     p95     p99     max');
  Object.keys(s.apiGroups).sort().forEach((g) => {
    const v = s.apiGroups[g];
    L.push(`  ${g.padEnd(36)}${fmt(v.avg, 0).padStart(7)} ${fmt(v.med, 0).padStart(7)} ${fmt(v.p90, 0).padStart(7)} ${fmt(v.p95, 0).padStart(7)} ${fmt(v.p99, 0).padStart(7)} ${fmt(v.max, 0).padStart(7)}`);
  });
  L.push('');
  L.push(`THRESHOLDS: ${s.thresholdsPassed ? 'ALL PASSED' : 'SOME FAILED'}`);
  s.thresholds.forEach((t) => L.push(`  [${t.ok ? 'PASS' : 'FAIL'}] ${t.metric}: ${t.threshold}`));
  if (s.failingChecks.length) {
    L.push('');
    L.push('FAILING CHECKS (top 25)');
    s.failingChecks.forEach((c) => L.push(`  ${String(c.fails).padStart(6)} failed / ${c.passes} passed  ${c.name}`));
  }
  L.push('');
  return L.join('\n');
}


const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function renderHtml(s) {
  const row = (k, v) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;
  const t = s.totals;
  const rt = s.responseTimeMs;
  const maxStatus = Math.max(1, ...Object.values(s.statusDistribution));
  const statusRows = Object.keys(s.statusDistribution).map((k) => {
    const v = s.statusDistribution[k];
    return `<tr><th>${esc(k)}</th><td class="num">${v}</td><td><div class="bar" style="width:${Math.round((v / maxStatus) * 100)}%"></div></td></tr>`;
  }).join('');
  const apiRows = Object.keys(s.apiGroups).sort().map((g) => {
    const v = s.apiGroups[g];
    return `<tr><th>${esc(g)}</th>${[v.avg, v.med, v.p90, v.p95, v.p99, v.max].map((x) => `<td class="num">${fmt(x, 0)}</td>`).join('')}</tr>`;
  }).join('');
  const thRows = s.thresholds.map((x) => `<tr class="${x.ok ? 'ok' : 'bad'}"><td>${x.ok ? 'PASS' : 'FAIL'}</td><td>${esc(x.metric)}</td><td>${esc(x.threshold)}</td></tr>`).join('');
  const chkRows = s.failingChecks.map((c) => `<tr><td class="num">${c.fails}</td><td class="num">${c.passes}</td><td>${esc(c.name)}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ShohorOS K6 report - ${esc(s.suite)}</title>
<style>
:root{--bg:#fff;--fg:#1c2330;--mut:#667085;--line:#e4e7ec;--ok:#067647;--bad:#b42318;--bar:#4f7cff;--card:#f9fafb}
@media (prefers-color-scheme:dark){:root{--bg:#0f1420;--fg:#e6e9f0;--mut:#98a2b3;--line:#263045;--ok:#47cd89;--bad:#f97066;--bar:#7a9cff;--card:#171d2b}}
body{margin:0;padding:24px 16px;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif}
main{max-width:960px;margin:0 auto}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 8px}
.sub{color:var(--mut);margin-bottom:16px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 12px}.card b{display:block;font-size:20px}.card span{color:var(--mut);font-size:12px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:middle}
td.num{text-align:right;font-variant-numeric:tabular-nums}.bar{height:10px;background:var(--bar);border-radius:3px}
.ok td:first-child{color:var(--ok);font-weight:600}.bad td:first-child{color:var(--bad);font-weight:600}
.pill{display:inline-block;padding:2px 10px;border-radius:99px;font-weight:600;border:1px solid currentColor;color:${s.thresholdsPassed ? 'var(--ok)' : 'var(--bad)'}}
.scroll{overflow-x:auto}
</style></head><body><main>
<h1>ShohorOS K6 report: ${esc(s.suite)}</h1>
<div class="sub">${esc(s.generatedAt)} &middot; duration ${fmt(s.testDurationSeconds, 1)}s &middot; <span class="pill">thresholds ${s.thresholdsPassed ? 'ALL PASSED' : 'SOME FAILED'}</span></div>
<div class="cards">
<div class="card"><b>${t.requests}</b><span>total requests</span></div>
<div class="card"><b>${fmt(t.requestsPerSecond)}</b><span>requests / second</span></div>
<div class="card"><b>${t.maxVUs}</b><span>max VUs</span></div>
<div class="card"><b>${fmt((s.checks.successRate || 0) * 100)}%</b><span>checks passed</span></div>
<div class="card"><b>${t.failedRequests}</b><span>failed requests</span></div>
<div class="card"><b>${ms(rt.p95)}</b><span>p95 latency</span></div></div>
<h2>Requests</h2><table>${row('successful', t.successfulRequests)}${row('failed (unexpected status)', t.failedRequests)}${row('iterations', t.iterations)}</table>
<h2>Response time</h2><table><tr><th>avg</th><th>median</th><th>p90</th><th>p95</th><th>p99</th><th>max</th></tr><tr>${[rt.avg, rt.median, rt.p90, rt.p95, rt.p99, rt.max].map((x) => `<td>${ms(x)}</td>`).join('')}</tr></table>
<h2>HTTP status distribution</h2><table>${statusRows}</table>
<h2>Business metrics</h2><table>${row('auth failure rate', fmt((s.business.authFailureRate || 0) * 100) + '%')}${row('workflow failure rate', fmt((s.business.workflowFailureRate || 0) * 100) + '%')}${row('authorization violations', fmt((s.business.authzViolationRate || 0) * 100) + '%')}${row('workflows completed', s.business.workflowsCompleted)}${row('single-use pool exhausted (skipped steps)', s.business.poolExhaustedSkips)}</table>
<h2>API group response times (ms)</h2><div class="scroll"><table><tr><th>group</th><th>avg</th><th>med</th><th>p90</th><th>p95</th><th>p99</th><th>max</th></tr>${apiRows}</table></div>
<h2>Thresholds</h2><table>${thRows}</table>
${s.failingChecks.length ? `<h2>Failing checks (top 25)</h2><div class="scroll"><table><tr><th>failed</th><th>passed</th><th>check</th></tr>${chkRows}</table></div>` : ''}
</main></body></html>`;
}

export function makeHandleSummary(suite) {
  return function handleSummary(data) {
    const s = buildSummary(data, suite);
    const text = renderText(s);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = __ENV.K6_RESULTS_DIR || 'testing/reports';
    const out = { stdout: text };
    out[`${dir}/${suite}-${stamp}.json`] = JSON.stringify(s, null, 2);
    out[`${dir}/${suite}-${stamp}.txt`] = text;
    out[`${dir}/${suite}-${stamp}.html`] = renderHtml(s);
    out[`${dir}/${suite}-${stamp}.raw.json`] = JSON.stringify(data);
    out[`${dir}/latest-${suite}.json`] = JSON.stringify(s, null, 2);
    out[`${dir}/latest-${suite}.html`] = renderHtml(s);
    return out;
  };
}
