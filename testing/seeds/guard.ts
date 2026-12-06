/**
 * Safety guard for the seed / cleanup scripts. They write ONLY to the MongoDB you name in K6_MONGODB_URL.
 *
 * Your backend connects to `${MONGODB_URL}/shohoros` (server/src/config/db.ts), so the load-test database is always
 * called "shohoros" on YOUR DEDICATED TEST MongoDB server. The name alone cannot tell a test DB from a real one, so the
 * guard checks four things before anything is written or deleted:
 *   1. K6_MONGODB_URL must be set explicitly (the backend's .env is never read).
 *   2. K6_CONFIRM_TEST_DB must equal the host:port of that URL (you typed it on purpose).
 *   3. The URL must not look like a hosted/production cluster (mongodb+srv, *.mongodb.net) unless K6_ALLOW_REMOTE=true.
 *   4. The database must not contain real users: every user in `users` must be a k6 test user (email @test.shohoros.local).
 *      If it holds anyone else, seeding AND cleanup refuse. This is what stops the seed from touching a real database.
 */
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "..", ".."); // project root: testing/ must sit next to server/
export const TEST_DOMAIN = "test.shohoros.local";
export const DB_NAME = "shohoros"; // hard-coded by the backend (src/config/db.ts)

export function loadEnv(): void {
    const f = path.join(ROOT, "testing", ".env.test");
    if (fs.existsSync(f)) dotenv.config({ path: f, override: false, quiet: true }); // never reads server/.env
}

export function mongoTarget(): { uri: string; hostPort: string } {
    loadEnv();
    const base = (process.env.K6_MONGODB_URL || "").trim().replace(/\/+$/, "");
    if (!base) throw new Error("[k6-guard] K6_MONGODB_URL is not set. Copy .env.test.example to .env.test and fill in your DEDICATED test MongoDB.");
    if (!/^mongodb:\/\//i.test(base) && !/^mongodb\+srv:\/\//i.test(base)) throw new Error("[k6-guard] K6_MONGODB_URL must start with mongodb://");
    if (/^mongodb\+srv:/i.test(base) || /mongodb\.net/i.test(base)) {
        if (process.env.K6_ALLOW_REMOTE !== "true") throw new Error("[k6-guard] hosted MongoDB (srv/mongodb.net) refused. Set K6_ALLOW_REMOTE=true only if it really is a throw-away test cluster.");
    }
    const m = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/i.exec(base);
    if (!m) throw new Error("[k6-guard] cannot parse K6_MONGODB_URL");
    const hostPort = m[1]!.toLowerCase();
    if (process.env.K6_CONFIRM_TEST_DB?.toLowerCase() !== hostPort) {
        throw new Error(`[k6-guard] confirmation missing. Set K6_CONFIRM_TEST_DB=${hostPort} to confirm that this server holds only test data.`);
    }
    const query = base.includes("?") ? base.slice(base.indexOf("?")) : "";
    const noQuery = query ? base.slice(0, base.indexOf("?")) : base;
    return { uri: `${noQuery}/${DB_NAME}${query}`, hostPort };
}

/** Throws unless every user already in the DB is a k6 test user. Call after connecting. */
export async function assertOnlyTestData(): Promise<void> {
    if (mongoose.connection.name !== DB_NAME) throw new Error(`[k6-guard] connected to "${mongoose.connection.name}", expected "${DB_NAME}"`);
    const users = mongoose.connection.collection("users");
    const real = await users.countDocuments({ email: { $not: new RegExp(`@${TEST_DOMAIN.replace(/\./g, "\\.")}$`, "i") } });
    if (real > 0) {
        throw new Error(
            `[k6-guard] REFUSING: database "${DB_NAME}" on ${mongoose.connection.host} contains ${real} user(s) that are not k6 test users. ` +
                `It looks like a real database. Point K6_MONGODB_URL at a dedicated empty test MongoDB. Nothing was written or deleted.`,
        );
    }
}
