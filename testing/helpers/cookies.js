// The backend sets `token` as an httpOnly, Secure, SameSite=None cookie. k6's cookie jar (correctly)
// refuses to send Secure cookies over plain http://localhost, so the token is read from the
// Set-Cookie response and sent explicitly in a Cookie header on every authenticated request.

export function extractToken(res) {
  if (res.cookies && res.cookies.token && res.cookies.token.length) return res.cookies.token[0].value;
  return null;
}

/** Parsed attributes of the `token` Set-Cookie header (for cookie-flag assertions). */
export function tokenCookieAttributes(res) {
  const raw = res.headers['Set-Cookie'] || res.headers['set-cookie'] || '';
  const line = String(raw).split(/,(?=\s*token=)/).find((c) => c.trim().indexOf('token=') === 0) || String(raw);
  const lower = line.toLowerCase();
  const sameSite = /samesite=([a-z]+)/.exec(lower);
  const maxAge = /max-age=(\d+)/.exec(lower);
  return {
    present: line.trim().indexOf('token=') === 0,
    httpOnly: lower.indexOf('httponly') !== -1,
    secure: lower.indexOf('secure') !== -1,
    sameSite: sameSite ? sameSite[1] : null,
    maxAge: maxAge ? Number(maxAge[1]) : null,
  };
}

export function cookieHeader(token) {
  return { Cookie: `token=${token}` };
}

/** True when a logout response clears the token cookie (empty value / expired). */
export function cookieCleared(res) {
  const raw = String(res.headers['Set-Cookie'] || '');
  return /token=;/.test(raw) || /expires=thu, 01 jan 1970/i.test(raw);
}
