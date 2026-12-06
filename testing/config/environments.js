// Environment resolution + hard safety checks. Imported by every K6 script.
// The suites run only against a loopback address (your backend published on localhost:5000).

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1'];

function hostnameOf(url) {
  const m = /^https?:\/\/([^/:?#]+|\[[^\]]+\])(?::(\d+))?/i.exec(url);
  if (!m) throw new Error(`[k6-safety] K6_BASE_URL is not a valid http(s) URL: ${url}`);
  return m[1].toLowerCase();
}

const baseUrl = (__ENV.K6_BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');
const host = hostnameOf(baseUrl);

if (LOCAL_HOSTS.indexOf(host) === -1) {
  throw new Error(`[k6-safety] Refusing to run: base URL host "${host}" is not localhost. These suites only target a local backend.`);
}

const mockUrl = (__ENV.K6_MOCK_URL || 'http://localhost:9911').replace(/\/+$/, '');
if (LOCAL_HOSTS.indexOf(hostnameOf(mockUrl)) === -1) {
  throw new Error(`[k6-safety] K6_MOCK_URL must be a localhost address (got ${mockUrl})`);
}

export const environment = {
  // Mail/OTP and image-upload flows only run when this is true AND the fake Cloudinary/Brevo service is wired into the
  // backend (see README). Default false: those flows are skipped and nothing third-party can be triggered.
  thirdParty: __ENV.K6_THIRD_PARTY === 'true',
  mockUrl,
  name: 'local-live-backend',
  baseUrl,
  // Optional. Only needed for the "valid signature but bad claims" negative auth tests; without it they are skipped.
  tokenSecret: __ENV.K6_TOKEN_SECRET || '',
  // The backend's global limiter allows 100 requests / 15 min / IP (server/src/app.js). A load test is meaningless
  // below this many allowed requests per window, so preflight aborts unless the limit is at least this high.
  minRateLimit: Number(__ENV.K6_MIN_RATE_LIMIT || 5000),
  allowRateLimited: __ENV.K6_ALLOW_RATE_LIMITED === 'true',
};
