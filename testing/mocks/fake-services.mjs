#!/usr/bin/env node
/**
 * Fake third-party services for load testing a backend that must not talk to the real Cloudinary / Brevo.
 * Zero dependencies (Node >= 18). Run it wherever your backend can reach it (a pod, docker, or the host) and publish its port
 * on localhost so k6 can read the mailbox.
 *
 *   node testing/mocks/fake-services.mjs             # listens on 0.0.0.0:9911 (MOCK_PORT / MOCK_HOST to change)
 *
 * Backend side (test deployment env, see README):
 *   CLOUDINARY_URL=cloudinary://k:s@fakecloud?upload_prefix=http://<this-service>:9911   (no code change; SDK feature)
 *   BREVO_API_URL=http://<this-service>:9911                                              (needs backend-patch/brevo-url.patch)
 *
 * Endpoints
 *   POST /v1_1/:cloud/image/upload    fake Cloudinary upload  -> {public_id, secure_url, url, bytes, ...}
 *   POST /v1_1/:cloud/image/destroy   fake Cloudinary destroy -> {result:"ok"}
 *   POST /v3/smtp/email               fake Brevo send         -> 201 {messageId}; mail is stored, nothing is sent anywhere
 *   GET  /__mock/mail?to=<email>      latest stored mail for that recipient  {count, latest:{to,subject,otp,at}}
 *   GET  /__mock/health               counters {uploads, destroys, mails, startedAt}
 *   DELETE /__mock/mail               clear the mailbox
 */
import http from "node:http";
import { randomUUID } from "node:crypto";

const PORT = Number(process.env.MOCK_PORT || 9911);
const HOST = process.env.MOCK_HOST || "0.0.0.0";
const stats = { uploads: 0, destroys: 0, mails: 0, startedAt: new Date().toISOString() };
const mails = new Map(); // email -> mail[]

const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

// size of the multipart "file" part (bytes between the part headers and the closing boundary)
function filePartBytes(body, contentType) {
  const m = /boundary=(.+)$/.exec(contentType || "");
  if (!m) return body.length;
  const text = body.toString("latin1");
  const marker = text.indexOf('name="file"');
  if (marker === -1) return 0;
  const start = text.indexOf("\r\n\r\n", marker);
  if (start === -1) return 0;
  const end = text.indexOf(`\r\n--${m[1]}`, start + 4);
  return Math.max(0, (end === -1 ? text.length : end) - (start + 4));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  try {
    if (req.method === "GET" && p === "/__mock/health") return json(res, 200, { ok: true, ...stats });
    if (p === "/__mock/mail") {
      if (req.method === "DELETE") { mails.clear(); return json(res, 200, { cleared: true }); }
      const to = String(url.searchParams.get("to") || "").toLowerCase();
      const list = mails.get(to) || [];
      return json(res, 200, { count: list.length, latest: list[list.length - 1] || null });
    }
    if (req.method === "POST" && /^\/v1_1\/[^/]+\/image\/upload$/.test(p)) {
      const body = await readBody(req);
      const bytes = filePartBytes(body, req.headers["content-type"]);
      if (bytes === 0) return json(res, 400, { error: { message: "mock-cloudinary: empty file" } });
      stats.uploads++;
      const folderMatch = /name="folder"\r\n\r\n([^\r]*)/.exec(body.toString("latin1"));
      const publicId = `${folderMatch ? folderMatch[1] : "root"}/k6mock_${randomUUID()}`;
      return json(res, 200, {
        public_id: publicId, bytes, format: "jpg", resource_type: "image", type: "upload",
        secure_url: `https://mock-cloudinary.local/image/upload/${publicId}.jpg`,
        url: `http://mock-cloudinary.local/image/upload/${publicId}.jpg`,
      });
    }
    if (req.method === "POST" && /^\/v1_1\/[^/]+\/image\/destroy$/.test(p)) {
      await readBody(req);
      stats.destroys++;
      return json(res, 200, { result: "ok" });
    }
    if (req.method === "POST" && p === "/v3/smtp/email") {
      const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
      const html = String(body.htmlContent || "");
      const m = html.match(/(?<![#\w])(\d{6})(?![\w])/); // 6-digit OTP not preceded by '#' (css colours) or a word char
      const mail = { to: String(body?.to?.[0]?.email || "").toLowerCase(), subject: String(body.subject || ""), otp: m ? m[1] : null, at: Date.now() };
      const list = mails.get(mail.to) || [];
      list.push(mail);
      mails.set(mail.to, list.slice(-20));
      stats.mails++;
      return json(res, 201, { messageId: `mock-${randomUUID()}` });
    }
    return json(res, 404, { error: "mock-services: unknown route", method: req.method, path: p });
  } catch (e) {
    return json(res, 500, { error: String(e && e.message) });
  }
});
server.listen(PORT, HOST, () => console.log(`[mock-services] fake Cloudinary + Brevo on http://${HOST}:${PORT}  (nothing leaves this process)`));
