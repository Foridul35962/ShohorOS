/**
 * Shared helpers for the seed / cleanup scripts.
 * Every script that touches a database MUST call connectIsolated() first; it runs the
 * isolation guard, so nothing can reach a non-test database or Redis.
 */
import mongoose from "mongoose";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";
import { mongoTarget, assertOnlyTestData, ROOT as SERVER_ROOT, TEST_DOMAIN as GUARD_DOMAIN } from "./guard.js";

export const K6_DIR = path.join(SERVER_ROOT, "testing");
export const MANIFEST_PATH = path.join(K6_DIR, "config", "seed-manifest.json");
export const USERS_JSON_PATH = path.join(K6_DIR, "config", "test-users.json");

export const TEST_DOMAIN = GUARD_DOMAIN;
export const TEST_PASSWORD = "TestPassword123!";
export const PRIMARY_DISTRICT = "Dhaka";
export const SECONDARY_DISTRICT = "Chattogram";

/** Seeded documents have ObjectIds starting with this 4-byte marker (an old timestamp, 2017). */
export const SEED_ID_PREFIX = "6b360000";
export const SEED_ID_MIN = new mongoose.Types.ObjectId(SEED_ID_PREFIX + "0".repeat(16));
export const SEED_ID_MAX = new mongoose.Types.ObjectId(SEED_ID_PREFIX + "f".repeat(16));

export const isSeedId = (id: mongoose.Types.ObjectId | string): boolean =>
    String(id).startsWith(SEED_ID_PREFIX);

/** Deterministic, idempotent ObjectId for a seed key. */
export function oid(key: string): mongoose.Types.ObjectId {
    const h = crypto.createHash("sha1").update(`shohoros-k6:${key}`).digest("hex").slice(0, 16);
    return new mongoose.Types.ObjectId(SEED_ID_PREFIX + h);
}

export interface SeedScale {
    lanes: number; // dedicated end-to-end workflow lanes (max concurrent lifecycle VUs)
    pool: number; // size of each single-use pool
    issues: number; // read-only issues for list/filter/search tests
    notifications: number; // notifications per notified user
}

export function getScale(): SeedScale {
    const n = (k: string, d: number) => {
        const v = Number(process.env[k]);
        return Number.isFinite(v) && v > 0 ? Math.floor(v) : d;
    };
    return {
        lanes: n("SEED_LANES", 20),
        pool: n("SEED_POOL", 40),
        issues: n("SEED_ISSUES", 300),
        notifications: n("SEED_NOTIFICATIONS", 25),
    };
}

/** One bcrypt hash (cost 10, same as the backend's seedAdmin script), reused for all test users. */
let _hash: string | undefined;
export async function testPasswordHash(): Promise<string> {
    if (!_hash) _hash = await bcrypt.hash(TEST_PASSWORD, 10);
    return _hash;
}

/** Valid bn-BD mobile numbers: 01[3-9]XXXXXXXX. Unique per (series, n). */
export function phone(series: number, n: number): string {
    return `01${3 + (series % 7)}${String(series).padStart(2, "0")}${String(n).padStart(6, "0")}`.slice(0, 11);
}

export const email = (local: string): string => `${local}@${TEST_DOMAIN}`;

export function seedLog(msg: string): void {
    console.log(`[seed] ${msg}`);
}

/** Connects to the dedicated test MongoDB (guarded). Redis is never touched. */
export async function connectIsolated(): Promise<void> {
    const t = mongoTarget();
    await mongoose.connect(t.uri, { serverSelectionTimeoutMS: 8000 });
    seedLog(`connected to ${t.hostPort}/${mongoose.connection.name}`);
    await assertOnlyTestData();
}

export async function disconnectAll(): Promise<void> {
    await mongoose.disconnect().catch(() => {});
}

/** Validate every doc against its Mongoose schema, then upsert by _id (replace => resets pool state). */
export async function upsertMany(model: mongoose.Model<any>, docs: any[]): Promise<number> {
    if (!docs.length) return 0;
    for (const d of docs) {
        try {
            await new model(d).validate();
        } catch (err: any) {
            throw new Error(`[seed] ${model.modelName} invalid doc ${d._id}: ${err.message}`);
        }
    }
    const CHUNK = 500;
    for (let i = 0; i < docs.length; i += CHUNK) {
        await model.bulkWrite(
            docs.slice(i, i + CHUNK).map((d) => ({
                replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true },
            })),
            { ordered: false },
        );
    }
    return docs.length;
}

export const now = () => new Date();
export const daysFromNow = (d: number) => new Date(Date.now() + d * 86400_000);
export const hoursFromNow = (h: number) => new Date(Date.now() + h * 3600_000);

export function dhakaDate(d = new Date()): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Dhaka",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(d);
}

/** Seed issue coordinates: >=222 m apart so the 50 m duplicate detector never merges seed issues. */
export function seedCoord(n: number): { type: "Point"; coordinates: [number, number] } {
    const lat = 22.0 + (n % 100) * 0.002;
    const lon = 89.0 + Math.floor(n / 100) * 0.002;
    return { type: "Point", coordinates: [lon, lat] };
}

export function seedImages(key: string, count = 1): { url: string; publicId: string }[] {
    return Array.from({ length: count }, (_, i) => ({
        url: `https://seed-images.test.shohoros.local/image/upload/seed/${key}-${i}.jpg`,
        publicId: `seed/${key}-${i}`,
    }));
}

export interface Manifest {
    generatedAt: string;
    dhakaDate: string;
    dbName: string;
    scale: SeedScale;
    password: string;
    districts: { primary: string; secondary: string };
    [k: string]: unknown;
}

export function writeJson(file: string, data: unknown): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}
