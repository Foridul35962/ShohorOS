/**
 * Removes documents created DURING test runs (ObjectId outside the seed marker range) from the dedicated test DB.
 * Never drops a collection or the database; seeded documents are kept (re-seeding resets their state).
 * Runs the same guard as the seed: it refuses if the database contains any non-k6 user.
 */
import mongoose from "mongoose";
import { connectIsolated, disconnectAll, SEED_ID_MIN, SEED_ID_MAX, seedLog } from "./common.js";
import "./seed-indexes.js"; // registers all backend models

const KEEP = new Set(["Departments"]);

export async function cleanupGenerated(): Promise<Record<string, number>> {
    const res: Record<string, number> = {};
    for (const m of Object.values(mongoose.models)) {
        if (KEEP.has(m.modelName)) continue;
        const r = await m.deleteMany({ _id: { $not: { $gte: SEED_ID_MIN, $lte: SEED_ID_MAX } } });
        res[m.collection.name] = r.deletedCount ?? 0;
    }
    return res;
}

if (process.argv[1] && /cleanup\.ts$/.test(process.argv[1])) {
    await connectIsolated();
    try {
        const removed = await cleanupGenerated();
        seedLog(`removed test-generated documents: ${JSON.stringify(removed)}`);
    } finally {
        await disconnectAll();
    }
}
