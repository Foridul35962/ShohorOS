import Departments from "../../server/src/models/Department.model.js";
import { DEPERTMENTS } from "../../server/src/constant/common.js";
import { oid, seedLog } from "./common.js";

/**
 * Upserts the 8 departments the backend defines (same data as src/scripts/seedDepartment.ts).
 * Existing rows are kept as-is ($setOnInsert), so this is idempotent.
 * Returns code -> ObjectId (string).
 */
export async function seedDepartments(): Promise<Record<string, string>> {
    await Departments.bulkWrite(
        DEPERTMENTS.map((d) => ({
            updateOne: {
                filter: { code: d.code },
                update: { $setOnInsert: { _id: oid(`dept:${d.code}`), ...d } },
                upsert: true,
            },
        })),
    );
    const rows = await Departments.find({ code: { $in: DEPERTMENTS.map((d) => d.code) } }).lean();
    const map: Record<string, string> = {};
    for (const r of rows) map[r.code as string] = String(r._id);
    seedLog(`departments: ${Object.keys(map).length}`);
    return map;
}
