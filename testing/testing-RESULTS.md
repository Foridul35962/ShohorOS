# Test results

Runs of 2026-12-06 against the ShohorOS backend in the Kubernetes deployment at `http://localhost:5000`, from a developer machine, with `K6_THIRD_PARTY=true` (mail/OTP and upload flows enabled through the fake Brevo/Cloudinary services). The three runs below are the ones recorded in this file. Load, spike, soak and role-based were not part of these runs and are not reported here.

Every run writes HTML, TXT and JSON reports to `testing/reports/`; the numbers below are copied from the TXT reports printed by k6.

## Summary

| | Smoke | End-to-end | Stress |
|---|---|---|---|
| Command | `K6_THIRD_PARTY=true k6 run testing/tests/smoke.js` | `K6_THIRD_PARTY=true k6 run testing/tests/e2e.js` | `K6_THIRD_PARTY=true k6 run testing/tests/stress.js` |
| Load shape | 15 flows, 1 VU each, 30 s (+ 1 lifecycle) | 2 VUs x 3 full lifecycles | 14 flows, ramp to 92 VUs over 2m50s |
| Total duration | 139.2 s | 81.7 s | 298.7 s |
| Requests | 1,494 | 263 | 6,989 |
| Failed requests (unexpected status or transport) | 3 | 0 | 10 |
| Requests per second | 10.74 | 3.22 | 23.40 |
| HTTP 2xx / 4xx / 5xx | 848 / 628 / 0 | 257 / 0 / 0 | 3,138 / 3,746 / 0 |
| HTTP 429 (subset of 4xx) | 1 | 0 | 23 |
| Network errors | 0 | 0 | 1 |
| Checks passed | 100% (2,515 / 2,515) | 100% (192 / 192) | 99.99% (15,020 passed, 2 failed) |
| Full lifecycles completed | 1 | 6 of 6 | n/a (not part of this suite) |
| Authorization violations | 0 | 0 | 0 |
| Latency avg | 674 ms | 1,194 ms | 1,475 ms |
| Latency median | 396 ms | 1,510 ms | 1,097 ms |
| Latency p90 | 1,646 ms | 2,184 ms | 2,976 ms |
| Latency p95 | 1,854 ms | 2,292 ms | 3,895 ms |
| Latency p99 | 2,634 ms | 3,177 ms | 7,063 ms |
| Latency max | 4,371 ms | 3,315 ms | 30,001 ms |

## Thresholds

| Threshold | Smoke | E2E | Stress |
|---|---|---|---|
| `checks` | pass (>98%) | pass (>98%) | pass (>90%) |
| `http_req_failed` | pass (<1%) | pass (<1%) | pass (<5%) |
| `auth_failure_rate` | pass | pass | pass |
| `workflow_failure_rate` | pass (0.00%) | pass (0.00%) | pass (0.04%, limit 15%) |
| `authz_violation_rate` (must be 0) | pass | pass | pass |
| `api_duration_dashboard` p95 | pass (<2 s) | pass (<2 s) | pass (<4 s) |
| `api_duration_auth` p95 | pass (<1.5 s) | pass (<1.5 s) | **fail** (<2.5 s, measured 6.6 s) |
| `http_req_duration` p95 | **fail** (<1 s) | **fail** (<1 s) | **fail** (<2.5 s) |
| `http_req_duration` p99 | **fail** (<2 s) | **fail** (<2 s) | **fail** (<5 s) |

k6 exits with a non-zero code when a threshold fails, so each run printed `thresholds on metrics ... have been crossed`. In all three runs the **only** failed thresholds are latency thresholds. Correctness and error-rate thresholds passed.

## API group latency (ms)

| Group | Smoke avg / p95 / max | Stress avg / p95 / max |
|---|---|---|
| admin | 412 / 1,070 / 3,476 | 1,583 / 4,257 / 29,650 |
| auth | 519 / 1,304 / 4,370 | 2,121 / 6,646 / 30,001 |
| contractor | 461 / 1,159 / 2,601 | 1,717 / 5,013 / 24,780 |
| dashboard | 253 / 803 / 1,555 | 1,051 / 2,687 / 7,684 |
| inspector | 245 / 695 / 867 | 990 / 2,887 / 7,375 |
| issues | 397 / 923 / 1,620 | 1,634 / 3,812 / 16,145 |
| moderator | 319 / 912 / 1,241 | 1,083 / 2,820 / 9,971 |
| notifications | 370 / 865 / 1,714 | 1,556 / 3,715 / 7,411 |
| officer | 417 / 961 / 1,931 | 1,679 / 4,271 / 10,760 |
| staff | 432 / 1,185 / 1,976 | 1,370 / 3,855 / 11,258 |
| upload (mail/upload flows) | 401 / 1,382 / 2,004 | 1,250 / 3,682 / 15,506 |

The end-to-end run reports per-group latencies of 50 to 250 ms at p95 (admin 493, officer 233, upload 242, contractor 192, moderator 93, issues 92).

## What the results mean

**What works.**
* No request returned 5xx in any run, and there were no authorization violations (no role could reach another role's endpoint).
* The complete business flow (moderator accepts an issue, admin starts an auction, contractors bid, winner selected, project started, progress updates, submission with images, inspector report) completed 6 of 6 times in the end-to-end run, and 1 of 1 in the smoke run.
* The third-party flows worked end to end through the fakes: registration and password-reset OTPs were read from the fake mailbox and every upload went to the fake Cloudinary.

**What does not meet the current thresholds: latency.**
* Smoke has only 15 concurrent VUs and already shows p95 of 1.85 s. At 92 VUs in stress, throughput stayed at about 23 requests per second while latency grew (p95 3.9 s, p99 7.1 s, max 30 s). That pattern means the service is saturated well below 100 requests per second in this deployment.
* `auth` is the slowest group (stress average 2.1 s, p95 6.6 s, p99 15.3 s). Login and registration hash passwords with bcrypt, which is CPU-bound, so a small CPU limit on the backend pod would produce exactly this. This is the likeliest cause but it has **not** been confirmed; check pod CPU usage and limits in Grafana while a stress run is going.
* In the end-to-end run the group latencies are small (p95 below 500 ms) but the overall p95 is 2.3 s, and the run took 81.7 s while the lifecycles themselves took about 27 s. The remaining time is spent in `setup()`, where k6 logs in every test account. Logins are therefore slow, which agrees with the point above. This is an inference from the timings, not a measured breakdown.

**The 10 failed requests in stress.** One was `POST /api/auth/reset-pass` that timed out after 30 s (`request timeout`); it produced the only two failed checks (`status 200|201` and `json envelope success`). The remaining failed requests did not fail any check and are counted only by status. Look at `stress-<timestamp>.json` in `testing/reports/` for the per-request breakdown if you need it.

**The 23 HTTP 429 responses in stress (1 in smoke).** None came from the logins (`logins answered 429: 0`) and the global limiter is set to 1,000,000. They are the backend's own per-email limits and OTP resend cooldown, which the tests exercise on purpose. They are not counted as failures.

**75 skipped steps in stress (`single-use pool exhausted`).** Some flows consume single-use seeded records (for example one moderation item or one inspection per use). Stress most likely runs more iterations than the seed pools hold, so later iterations skip those steps instead of failing. To exercise them for the whole run, increase the pool sizes in the seed (or re-seed and run a shorter stress). It is counted as a skip, not an error.

**The 4xx counts.** 628 of 1,494 requests in smoke and 3,746 of 6,989 in stress are 4xx. Most are deliberate negative tests (wrong password, wrong role, bad ids, malformed bodies, expired/forged tokens), each of which asserts the expected status. They are not failures.

## Caveats

* The latency thresholds were set while developing the suite on a fast machine. They are a first guess for your cluster. Use these runs as the **baseline** and change the limits with `K6_P95_MS` and `K6_P99_MS` (and `K6_FAIL_RATE`) once you have decided what is acceptable.
* The backend, MongoDB, Redis, the fake services, Grafana and k6 may all have been sharing one machine. Results from k6 on the same host as the system under test include k6's own CPU use.
* k6 was run without `--out`, so these reports come from the k6 end-of-test summary only. The suite does not stream metrics to Grafana by itself. To do that, use k6's Prometheus remote-write output (not run or verified here): `K6_PROMETHEUS_RW_SERVER_URL=http://localhost:9090/api/v1/write K6_THIRD_PARTY=true k6 run -o experimental-prometheus-rw testing/tests/load.js`.
* Not covered: Socket.IO delivery, the Next.js frontend, soak runs of an hour or more, and load and spike runs on your cluster (not recorded in this file).

## Reproduce

```bash
node testing/scripts/seed.mjs                       # re-seed before every run
K6_THIRD_PARTY=true k6 run testing/tests/smoke.js
node testing/scripts/seed.mjs
K6_THIRD_PARTY=true k6 run testing/tests/e2e.js
node testing/scripts/seed.mjs
K6_THIRD_PARTY=true k6 run testing/tests/stress.js
```
