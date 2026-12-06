# ShohorOS K6 load-testing framework

k6 scripts that generate load against your **already running backend on `http://localhost:5000`**. Everything lives in this one folder, `testing/`.
It creates no Kubernetes, MongoDB, Redis, Docker or backend resources. Helper scripts are Node.js only (no `.sh`).

Unzip it into your project root so that it sits **next to `server/`** (the seed script reuses the backend's Mongoose models; the ZIP does not contain the backend):

```
<project root>/
├── server/          (your backend, not part of this ZIP)
└── testing/
    ├── config/      environment guard, settings, seed manifest (generated)
    ├── helpers/     http, auth (login/OTP/preflight), checks, cookies, pools, data generators
    ├── scenarios/   one file per role + third-party (mail/upload) + lifecycle flows
    ├── tests/       smoke, load, stress, spike, soak, role-based, e2e   <- k6 run these
    ├── seeds/       Mongo seed + cleanup (TypeScript, real models, guarded)
    ├── mocks/       fake-services.mjs  (fake Cloudinary + fake Brevo mail with OTP mailbox)
    ├── backend-patch/  shohoros-test-env.patch (the 2 approved backend changes)
    ├── scripts/     seed.mjs, cleanup.mjs, check.mjs
    ├── utils/       suites, thresholds, metrics, report generator (JSON/TXT/HTML)
    ├── reports/     generated reports (+ samples/)
    └── sample-images/
```

## 1. What you must set up on your side (your Kubernetes, your responsibility)

### 1.1 Two small backend changes (apply to the TEST deployment's source/image)

`testing/backend-patch/shohoros-test-env.patch` (apply from the project root with `patch -p1 < testing/backend-patch/shohoros-test-env.patch`, or edit by hand). Exact diff:

```diff
--- a/server/src/app.ts
+++ b/server/src/app.ts
@@ -31,7 +31,7 @@
 
 const limiter = rateLimit({
     windowMs: 15 * 60 * 1000,
-    limit: 100,
+    limit: Number(process.env.RATE_LIMIT_MAX ?? 100),
     standardHeaders: "draft-8",
     legacyHeaders: false,
     message: {
--- a/server/src/config/mail.ts
+++ b/server/src/config/mail.ts
@@ -5,7 +5,7 @@
 export const sendBrevoMail = async (to: string, subject: string, html: string) => {
   try {
     await axios.post(
-      "https://api.brevo.com/v3/smtp/email",
+      `${process.env.BREVO_API_URL ?? "https://api.brevo.com"}/v3/smtp/email`,
       {
         sender: {
           email: process.env.SENDER_EMAIL,
```

Defaults are unchanged (100 requests / real Brevo URL), so production behaviour does not change. The dry-run (`patch -p1 --dry-run`) was verified against your unmodified source.

**The third approved change, a configurable Cloudinary URL, needs no code change.** I verified that the Cloudinary SDK already reads `upload_prefix` from the `CLOUDINARY_URL` environment variable even though
`server/src/config/cloudinary.ts` passes `cloud_name/api_key/api_secret` explicitly. (My first attempt, adding `upload_prefix` inside `cloudinary.config({...})`, does **not** work: the SDK decides http vs https at import time. So do not do that.)

### 1.2 Environment of the test deployment

| Variable | Value | Why |
|---|---|---|
| `RATE_LIMIT_MAX` | `1000000` | the stock limit (100 requests / 15 min / IP) makes any load test impossible |
| `BREVO_API_URL` | `http://<fake-services>:9911` | mail goes to the fake mailbox, never to Brevo |
| `CLOUDINARY_URL` | `cloudinary://dummy:dummy@dummy?upload_prefix=http://<fake-services>:9911` | uploads go to the fake Cloudinary |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | `dummy` | the backend reads these (cloud name appears in the URL path) |
| `BREVO_API_KEY`, `SENDER_EMAIL` | any dummy values | |
| `MONGODB_URL` | your dedicated TEST MongoDB server | the seed writes to the same DB (`shohoros`) |

### 1.3 Run the fake services where both the backend and k6 can reach them

`node testing/mocks/fake-services.mjs` (Node 18+, zero dependencies, port `MOCK_PORT`, default 9911, bind `MOCK_HOST`, default 0.0.0.0).
Run it as a pod/container (`node:20-alpine`, mount or copy that single file) or on your machine, and make it reachable **from the backend pods** (Service DNS name, or the host address)
and **from k6 on `http://localhost:9911`** (port-forward / NodePort), or set `K6_MOCK_URL`. It stores mails in memory (OTP parsed from the HTML), answers Cloudinary upload/destroy
with `https://mock-cloudinary.local/...` URLs and sends nothing anywhere. Endpoints: `POST /v1_1/:cloud/image/{upload,destroy}`, `POST /v3/smtp/email`, `GET /__mock/mail?to=`, `GET /__mock/health`, `DELETE /__mock/mail`.
It is single-instance and in-memory: if you restart it, mails are gone (harmless).

## 2. Quick start

```bash
cp testing/.env.test.example testing/.env.test      # K6_MONGODB_URL + K6_CONFIRM_TEST_DB (seed script only)
(cd server && npm ci)                                 # once; the seed reuses the backend's dependencies
node testing/scripts/seed.mjs                        # seed the dedicated TEST MongoDB
node testing/scripts/check.mjs                       # k6, backend, rate limit, manifest

k6 run testing/tests/smoke.js                        # without third-party flows
K6_THIRD_PARTY=true k6 run testing/tests/smoke.js    # with mail/OTP + upload flows (needs 1.1-1.3)
K6_THIRD_PARTY=true SH_VUS=40 SH_DURATION=5m k6 run testing/tests/load.js
```
(`cd testing && npm run seed|check|cleanup|mocks` also works.) Run `k6` from the **project root** so reports land in `testing/reports/` (or set `K6_RESULTS_DIR`).

**Re-seed before every suite run.** Write flows consume single-use records; seeding is idempotent, ~2 s, and resets them. Exhausted pools are counted in `pool_exhausted` (skipped, not failed). Re-seed after midnight Asia/Dhaka (inspections are dated).

## 3. Safety

* **k6 only talks to loopback** (`K6_BASE_URL`, `K6_MOCK_URL` must be localhost).
* **Preflight (every suite):** the backend must answer as ShohorOS and its `RateLimit-Policy` must allow at least 5000 requests per window (`K6_MIN_RATE_LIMIT`), otherwise the suite aborts with the reason.
* **Third-party proof (with `K6_THIRD_PARTY=true`):** before any load, k6 triggers one forgot-password mail and one profile-picture upload and requires both to **arrive at the fake service**.
  If either does not, the run aborts, so mail/upload flows can never run against anything else. Without the flag, mail/upload flows are not run at all (only their negative cases that the backend rejects before any mail/upload).
* **Seed/cleanup guard** (`seeds/guard.ts`): `K6_MONGODB_URL` explicit (your `server/.env` is never read), `K6_CONFIRM_TEST_DB=<host:port>` typed by you, hosted/`+srv` URLs refused unless `K6_ALLOW_REMOTE=true`,
  and **refuses if the database holds any user that is not a k6 test user** (`@test.shohoros.local`). Never drops a collection or the database, never touches Redis. `cleanup.mjs` deletes only documents created during runs (ObjectIds outside the seed range).
* The seed writes to database **`shohoros`**, because `server/src/config/db.ts` hard-codes that name. Password of every seeded account: `TestPassword123!`.

## 4. Suites (`k6 run testing/tests/<name>.js`)

All suites compose the same weighted role flows and differ in load shape. Use `SH_VUS` / `SH_DURATION` (k6 itself treats `K6_VUS`/`K6_DURATION` as global overrides that break scenario scripts).

| Suite | Shape | Defaults | Overrides |
|---|---|---|---|
| `smoke.js` | 1 VU per flow | 30 s | `SH_DURATION` |
| `load.js` | ramp / steady / ramp down | 20 VUs, 30 s up, 2 m, 20 s down | `SH_VUS`, `SH_DURATION`, `K6_RAMP_UP`, `K6_RAMP_DOWN` |
| `stress.js` | 25/50/75/100 % steps | peak 80 VUs, 30 s/step | `K6_MAX_VUS`, `SH_DURATION` |
| `spike.js` | base, sudden spike, base | 6 -> 80 VUs | `SH_VUS`, `K6_SPIKE_VUS`, `SH_DURATION` |
| `soak.js` | constant | 10 VUs, 10 min | `SH_VUS`, `SH_DURATION` (e.g. `2h`) |
| `role-based.js` | one role at a time (7 roles) | 2 VUs, 20 s/role | `SH_VUS`, `SH_DURATION` |
| `e2e.js` | full business workflow | 2 VUs x 3 iterations | `SH_VUS`, `K6_LIFECYCLE_ITERATIONS` |

Also: `K6_THINK_TIME`, `K6_P95_MS`, `K6_P99_MS`, `K6_FAIL_RATE`, `K6_AUCTION_WINDOW_MS`, `K6_TOKEN_SECRET` (optional: enables the "valid signature, bad claims" JWT negatives), `K6_NO_USAGE_REPORT=true`. Single scenarios: `k6 run testing/scenarios/contractor.test.js`.

## 5. Reports

Every run writes `testing/reports/<suite>-<timestamp>.json`, `.txt`, `.html` (self-contained, light/dark) plus `.raw.json` and `latest-<suite>.*`: total / successful / failed requests, requests per second, avg / median / p90 / p95 / p99 / max latency,
check success rate, HTTP status distribution (2xx/3xx/4xx/429/5xx/network), max VUs, per-API-group latency, business metrics, threshold PASS/FAIL. "Failed" counts only unexpected statuses. Samples: `reports/samples/`.

## 6. Coverage

Every request uses real routes from `server/src/routes` (all under `/api`). `K6_THIRD_PARTY=true` adds the mail/OTP and upload flows (needs section 1).

| Area | Routes | Without `K6_THIRD_PARTY` | With `K6_THIRD_PARTY=true` |
|---|---|---|---|
| Auth | `login`, `logout`, `me` | tested, incl. cookie flags, bad credentials, injection, bad JWTs | same |
| Registration + OTP | `citizen-regi`, `citizen-regi-veri`, `contractor-regi`, `contractor-regi-veri`, `resend-otp` | negatives only (rejected before mail) | **full flow**, OTP read from the fake mailbox |
| Password reset | `forget-pass`, `verify-forget-pass`, `reset-pass` | unknown-user / not-verified negatives | **full flow** (reset back to the standard password) |
| Profile picture | `change-profile-pic` | not run | **tested** (fake Cloudinary) |
| Citizen | issue list/filter/paging, issue details, district isolation, dashboard, forbidden routes | tested | same |
| Issue creation | `issue/create` | validation negatives only | **tested** incl. duplicate detection |
| Moderator | `request-citizen`, `request-constractor`, `accept-issue`, `reject-issue` | tested | same |
| Moderator (mail) | `accept-citizen`, `reject-citizen`, `accept-contractor`, `reject-contractor` | not run (they e-mail the applicant) | **tested** (mail goes to the fake mailbox) |
| City admin | `all-member`, `issue-details`, `start-auction`, `auction-details`, `auction-bits`, `auction-winner`, `project-monitor`, `all-auctions` | tested | same |
| City admin (mail) | `add-members`, `verify-member`, `DELETE member/:id` | not run | **tested** |
| Contractor | `issues`, `issue/:id`, `add-bid`, `edit-bid`, `withdrow-bid`, `reset-bid`, `all-projects`, `project/:id`, `start-project`, `all-staff`, `staff/:name` | tested | same |
| Contractor (mail) | `add-staff`, `verify-add-staff` | not run | **tested** |
| Officer | `projects`, `project/:id`, `available-inspector`, `allocate-inspector` | tested | same |
| Project staff | `all-allocated-project`, `project/:id`, `resubmit-project` | tested | same |
| Project staff (upload) | `update-project`, `submit-project` | negatives only | **tested** |
| Inspector | `allocated-project`, `allocated-project-details` | tested | same |
| Inspector (upload) | `set-report` (PASSED / NEEDS_REINSPECTION / FAILED) | negatives only | **tested** (only on the seeded visit day, Asia/Dhaka) |
| Notifications | `all`, `read/:id`, `read-all`, `unread-count`, `delete/:id` | tested | same |
| Dashboards | all 7 roles + cross-role refusal | tested | same |
| Public issue / auctions / projects | `issue/public/:id`, `all-issues`, auctions, projects | tested | same |
| **Full lifecycle** (`e2e.js`) | citizen reports issue -> moderator accepts -> admin auction -> contractor bid -> winner -> project start -> staff progress + submit -> officer allocates inspector -> inspector PASSED report -> project COMPLETED / issue RESOLVED | stops after "project started" (no uploads) | **complete** |

Not covered at all: Socket.IO (k6 has no client for it), and the real Cloudinary/Brevo behaviour (by design they are faked: you test your code paths, not the vendors).
Role-based (`role-based.js`) covers all seven roles: citizen, moderator, department-officer, city-admin, contractor, project-staff, inspector.


## 7. Backend findings (observed against the real backend; not changed)

1. Global limit of 100 requests / 15 min / IP (needs `RATE_LIMIT_MAX`).
2. Invalid / expired / forged JWT returns **HTTP 500 instead of 401** (counted as `known_issue_invalid_token_500`).
3. `GET /api/officer/project/:id` checks only `departmentId`: an officer of another district can read a project (`known_issue_cross_district_officer_read`).
4. `authLimit:<email>` is built from raw input; requests without an e-mail share one key.
5. Cloudinary SDK reads `upload_prefix` only at import time (see 1.1), which matters if you try to configure it in code.
6. The resend-OTP cooldown (`coolDownMail:<email>`) is set only **after** `sendBrevoMail()` resolves (auth controller), so an immediate resend right after registration can still succeed; the tests wait for the mail before asserting the 429.

## 8. Verification status and limits

Verified in a sandbox with your backend source plus the two-line patch (applied with `patch -p1`, dry-run also checked against the unmodified source), the **real** `express-rate-limit` (limit set through `RATE_LIMIT_MAX`), real `mongod` 7 and `redis-server`,
and the fake services; Brevo and Cloudinary hosts were never contacted (backend log scanned for Brevo/Cloudinary hosts, `ENOTFOUND`, `ECONNREFUSED`, "mail send failed": none; the fake service counted every mail and upload).

* Safeguards: the seed guard refused (a) a wrong confirmation, (b) a `mongodb+srv` URL, (c) a database containing a non-test user (seed and cleanup); the preflight aborted against the stock 100/15 min limiter; with `K6_THIRD_PARTY=true` it aborted when the fake services were down.
* Suites run with `K6_THIRD_PARTY=true` (short durations; yours will differ), all thresholds passed:

| suite | requests | req/s | max VUs | median / p95 / p99 / max (ms) | checks | failed requests | thresholds |
|---|---|---|---|---|---|---|---|
| smoke | 11887 | 215 | 15 | 2.3 / 59.4 / 401.0 / 735 | 100.00% | 0 | PASS |
| load | 30156 | 275 | 25 | 3.8 / 40.9 / 326.9 / 717 | 100.00% | 0 | PASS |
| stress | 38482 | 403 | 69 | 15.3 / 194.8 / 377.7 / 808 | 100.00% | 0 | PASS |
| spike | 43445 | 361 | 69 | 6.9 / 153.3 / 351.5 / 908 | 100.00% | 0 | PASS |
| soak | 21134 | 279 | 16 | 2.3 / 24.3 / 383.1 / 760 | 100.00% | 0 | PASS |
| role-based | 7728 | 36 | 2 | 1.4 / 66.8 / 423.7 / 774 | 100.00% | 0 | PASS |
| e2e | 263 | 8 | 2 | 338.0 / 489.9 / 611.5 / 675 | 100.00% | 0 | PASS |

* Without the flag, smoke and e2e also passed (third-party flows skipped). Route hits with the flag were confirmed in the backend log (2xx on `issue/create`, `update-project`, `submit-project`, `set-report`, `change-profile-pic`, `citizen/contractor-regi(-veri)`, `reset-pass`, `add-members`/`verify-member`/`DELETE member`, `add-staff`, `accept/reject-citizen/contractor`).
* A large share of requests are deliberate negative tests (validation / authorization), so 4xx is high by design; the 5xx are the invalid-JWT responses of finding 2.
* Re-running many suites within 30 minutes exhausts the per-e-mail auth limit (10 / 30 min) of the shared accounts: setup then stops with a clear 429 message. Re-seed before every run (a run that did not re-seed can show one failed lifecycle step because the previous run consumed the pool).
* k6 prints a usage-report attempt to stats.grafana.org; disable with `K6_NO_USAGE_REPORT=true`.

**Not verified:** your real Kubernetes deployment and network path (NodePort/ingress latency), how you deploy the fake services, runs of hours, native Windows (use WSL2), Socket.IO. Absolute numbers depend on your hardware and replicas.

## 9. Troubleshooting

| Symptom | Fix |
|---|---|
| `[preflight] ... allows only 100 requests` | apply the patch, set `RATE_LIMIT_MAX` |
| `[preflight] ... not reachable` | backend not on `localhost:5000` (`K6_BASE_URL`, loopback only) |
| `[preflight] K6_THIRD_PARTY=true but the fake services are not reachable` | start `mocks/fake-services.mjs`, expose it on localhost:9911 |
| `[preflight] the backend did not send its e-mail to the fake Brevo service` | `BREVO_API_URL` not set on the deployment, or the patch is not applied |
| `[preflight] the backend did not upload to the fake Cloudinary service` | `CLOUDINARY_URL` ... `upload_prefix` not set (see 1.2) |
| `login(s) failed ... HTTP 401` | seed went to a different MongoDB than the backend uses |
| `login(s) failed ... HTTP 429` | per-e-mail auth limit (10 / 30 min); wait up to 30 min between many back-to-back runs |
| `[k6-guard] REFUSING ...` / `confirmation missing` | see section 3 |
| many `pool_exhausted` | re-seed; raise `SEED_POOL` before seeding |
