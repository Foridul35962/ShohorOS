# ShohorOS

ShohorOS is a civic technology platform for Bangladesh. Citizens report public infrastructure problems (roads, drainage, water, street lighting, waste, public buildings, parks, traffic). The platform then carries each report through moderation, a contractor auction, project execution and independent inspection until the problem is resolved.

## Repository layout

| Path | Contents |
|---|---|
| `client/` | Frontend: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Redux Toolkit, Leaflet maps, Three.js / GSAP / Motion animations, Socket.IO client |
| `server/` | Backend: Express 5 + TypeScript, MongoDB (Mongoose 9), Redis (ioredis), Socket.IO, Cloudinary, Brevo e-mail |
| `docker-compose.yml`, `.env.docker` | Local development stack: client, server, MongoDB, Redis, RedisInsight |
| `k8s/` | Kubernetes manifests (kind cluster, backend, MongoDB, Redis, HPA, fake services) and deployment notes. See [`k8s/README.md`](k8s/README.md) |
| `testing/` | k6 load-testing framework, seed scripts, fake Cloudinary/Brevo service. See [`testing/README.md`](testing/README.md) and [`testing/testing-RESULTS.md`](testing/testing-RESULTS.md) |

## How it works

1. A **citizen** registers (e-mail OTP), is approved by a **moderator**, and reports an issue with photos and a location.
2. A **moderator** accepts or rejects the issue. Moderators also approve or reject citizen and contractor registrations.
3. A **city admin** starts an auction for an accepted issue, reviews the bids and selects a winner.
4. The winning **contractor** starts a project and assigns a **project staff** member.
5. **Project staff** post progress updates and submit the finished work with photos.
6. A **department officer** allocates an **inspector** to the submitted project.
7. The **inspector** files a report. `PASSED` completes the project and resolves the issue. `NEEDS_REINSPECTION` sends the work back for revision. `FAILED` records a failed inspection.

Roles: `citizen`, `moderator`, `department-officer`, `city-admin`, `contractor`, `project-staff`, `inspector`. Authentication uses a JWT in an HTTP cookie named `token`. Notifications are stored in MongoDB and pushed to the browser over Socket.IO.

```
Browser -> client (Next.js :3000) -> server (Express :5000, /api/*)
                                       |- MongoDB  (database "shohoros")
                                       |- Redis    (OTP, cooldowns, auth limits)
                                       |- Brevo    (e-mail)
                                       '- Cloudinary (images)
```

## Run with Docker Compose

Requirements: Docker with the Compose plugin.

### 1. Create the environment files

`.env.docker` (already in the repo) points the server at the Compose services:

```
NODE_ENV=production
REDIS_URL=redis://redis:6379
MONGODB_URL=mongodb://mongo:27017
```

Create **`server/.env`** from the template and fill in the secrets (the server reads it from the mounted `./server` folder):

```bash
cp server/.env.example server/.env
```

| Variable | Meaning |
|---|---|
| `CORS_ORIGIN` | frontend origin, `http://localhost:3000` |
| `NEXT_APP_URL` | frontend URL as seen by the server, `http://client:3000` in Docker |
| `TOKEN_SECRET`, `TOKEN_EXPIRY` | JWT secret and lifetime (for example `7d`) |
| `REDIS_PREFIX` | Redis key prefix, for example `shohoros` |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | image storage |
| `SENDER_EMAIL`, `BREVO_API_KEY` | e-mail sender and Brevo API key |
| `BREVO_API_URL` | full URL of the mail endpoint (for example `https://api.brevo.com/v3/smtp/email`). If neither `BREVO_API_URL` nor `BREVO_DEV_URL` is set, the server sends no mail. |
| `RATE_LIMIT_MAX` | requests per IP per 15 minutes; defaults to `500` when unset |
| `PORT` | optional, defaults to `5000` |

Create **`client/.env`** (git-ignored, read by Next.js through the mounted `./client` folder):

```
NEXT_PUBLIC_SERVER_URL=http://localhost:5000
NEXT_PUBLIC_GEOAPI_KEY=<your geocoding API key, used by the issue location picker>
```

Never commit `.env` files or real keys.

### 2. Start the stack

```bash
docker compose up --build
```

| Service | URL / port on your machine |
|---|---|
| Frontend (`client`) | http://localhost:3000 |
| Backend (`server`) | http://localhost:5000 (`GET /` answers `shohorOS server is running...`) |
| MongoDB (`mongo`) | `localhost:27018` |
| Redis (`redis`) | `localhost:6380` |
| RedisInsight | http://localhost:5540 |

The server and client run in development mode with file watching, and `./server` and `./client` are mounted into the containers, so code changes reload automatically. Stop with `docker compose down`. Add `-v` to also delete the MongoDB and Redis volumes.

### 3. Create the first data

The application needs the departments and a city admin before anyone can use it. Run these once the stack is up:

```bash
docker compose exec -e MONGODB_URL=mongodb://mongo:27017/shohoros server npm run seed:department
docker compose exec -e MONGODB_URL=mongodb://mongo:27017/shohoros server npm run seed:admin
```

The `-e MONGODB_URL=...` override matters. The seed scripts connect to `MONGODB_URL` exactly as given, while the server appends `/shohoros` itself. Without the override the seed would write to MongoDB's default `test` database and the app would not see the data. The admin e-mail and initial password are set in `server/src/scripts/seedAdmin.ts`. Change the password after the first login.

## Run without Docker

You need Node.js 20+, a MongoDB and a Redis you can reach.

```bash
# backend
cd server
npm ci
cp .env.example .env      # fill in, and also set MONGODB_URL and REDIS_URL
npm run dev               # http://localhost:5000

# frontend, in a second terminal
cd client
npm ci
npm run dev               # http://localhost:3000
```

`MONGODB_URL` must **not** include a database name (for example `mongodb://localhost:27017`); the server always uses the database `shohoros`. Scripts in `server/`: `npm run dev`, `npm run build`, `npm start`, `npm run seed:admin`, `npm run seed:department`. Scripts in `client/`: `npm run dev`, `npm run build`, `npm start`, `npm run lint`.

## API overview

71 REST endpoints under `/api` (defined in `server/src/routes`, mounted in `server/src/app.ts`):

| Prefix | Endpoints | Access |
|---|---|---|
| `/api/auth` | 12: citizen/contractor registration + OTP, resend OTP, login, logout, `me`, forgot/verify/reset password, change profile picture | public, then any logged-in user |
| `/api/issue` | 3: create (up to 5 images), all issues, public issue details | logged-in user |
| `/api/moderator` | 8: citizen/contractor requests, accept/reject, issue accept/reject | moderator |
| `/api/admin` | 11: members, issue details, auctions, bids, winner, project monitor | city-admin |
| `/api/contractor` | 13: issues, bids, projects, start project, staff | contractor |
| `/api/staff` | 5: allocated projects, progress update, submit, resubmit | project-staff |
| `/api/officer` | 4: department projects, available inspectors, allocate inspector | department-officer |
| `/api/inspector` | 3: allocated projects, details, set report (up to 5 images) | inspector |
| `/api/notification` | 5: list, read, read all, unread count, delete | logged-in user |
| `/api/dashboard` | 7: one dashboard per role | per role |

Global rate limit: `RATE_LIMIT_MAX` requests per IP per 15 minutes. Auth actions are limited to 10 per 30 minutes per e-mail.

## Kubernetes

`k8s/` contains manifests for a local `kind` cluster (`forid-cluster`, namespace `shohoros`): backend deployment and service, MongoDB and Redis StatefulSets, RedisInsight, a CPU-based HorizontalPodAutoscaler (2 to 10 replicas at 70% CPU) and a fake-services deployment used by the load tests. Build, load and deploy steps are in [`k8s/README.md`](k8s/README.md).

## Load testing

`testing/` holds a k6 framework (smoke, load, stress, spike, soak, role-based and end-to-end suites). It seeds a **dedicated test MongoDB** (it refuses to run against a database that contains real users) and uses a fake Cloudinary/Brevo service, so no real e-mail is sent and no real image is uploaded. Setup and commands are in [`testing/README.md`](testing/README.md).

Typical run, from the repository root:

```bash
node testing/scripts/seed.mjs
K6_THIRD_PARTY=true k6 run testing/tests/smoke.js     # reports go to testing/reports/
```

### Latest results (2026-12-06, backend in Kubernetes at `localhost:5000`)

| Suite | Requests | Failed requests | Checks passed | Lifecycles completed | Latency p95 / p99 |
|---|---|---|---|---|---|
| Smoke (15 flows, 1 VU each) | 1,494 | 3 | 100% | 1 | 1.85 s / 2.63 s |
| End-to-end (2 VUs x 3 iterations) | 263 | 0 | 100% | 6 of 6 | 2.29 s / 3.18 s |
| Stress (up to 92 VUs, about 5 min) | 6,989 | 10 | 99.99% | n/a | 3.89 s / 7.06 s |

* No 5xx response and no authorization violation in any run. Every full citizen-to-resolved workflow that ran completed.
* The latency thresholds (p95 and p99) failed in all three runs. During stress the throughput stayed near 23 requests per second at 92 VUs while latency grew, and authentication was the slowest group. CPU-bound password hashing under the pod's CPU limit is the likely cause, but it has not been confirmed.
* The thresholds are a first baseline, not a verdict. Details, per-group latency and caveats: [`testing/testing-RESULTS.md`](testing/testing-RESULTS.md).

## Known limitations

* An invalid, expired or forged JWT returns HTTP 500 instead of 401.
* A department officer can read any project of their department, including projects outside their district.
* The database name `shohoros` is hard-coded in `server/src/config/db.ts`.
* Real-time Socket.IO delivery and the frontend are not covered by the load tests.

## License

MIT. See [LICENSE](LICENSE).