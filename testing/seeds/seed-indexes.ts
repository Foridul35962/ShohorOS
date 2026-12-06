/**
 * Builds every index declared by the backend models (unique, 2dsphere, compound) in the isolated DB.
 * The 2dsphere index on issues.location is REQUIRED by POST /api/issue/create ($near duplicate check).
 * createIndexes() only adds missing indexes (never drops) in the test database and only on the backend's own models.
 */
import mongoose from "mongoose";
import { seedLog } from "./common.js";
import "../../server/src/models/Users.model.js";
import "../../server/src/models/Issues.model.js";
import "../../server/src/models/Department.model.js";
import "../../server/src/models/Auction.model.js";
import "../../server/src/models/Bid.model.js";
import "../../server/src/models/Project.model.js";
import "../../server/src/models/Inspection.model.js";
import "../../server/src/models/Notification.model.js";
import "../../server/src/models/RequestUsers.model.js";
import "../../server/src/models/RequestCompany.model.js";
import "../../server/src/models/Company.model.js";

export async function seedIndexes(): Promise<string[]> {
    const names: string[] = [];
    for (const m of Object.values(mongoose.models)) {
        await m.createIndexes();
        names.push(m.collection.name);
    }
    const geo = await mongoose.models["Issues"]!.collection.indexes();
    if (!geo.some((i) => Object.values(i.key ?? {}).includes("2dsphere"))) {
        throw new Error("[seed] 2dsphere index missing on issues");
    }
    seedLog(`indexes synced on ${names.length} collections (2dsphere on issues verified)`);
    return names;
}
