/**
 * Districts are a constant in the backend (src/constant/common.ts), not a collection.
 * This module fixes the district topology used by the tests and validates it against the
 * backend's own DISTRICTS list so seeds can never reference an invalid district.
 *
 *  - PRIMARY   (Dhaka)      : all workflow data and the default user of each role
 *  - SECONDARY (Chattogram) : a small isolated slice used for district-isolation tests
 */
import { DISTRICTS } from "../../server/src/constant/common.js";
import { PRIMARY_DISTRICT, SECONDARY_DISTRICT, seedLog } from "./common.js";

export function seedDistricts(): { primary: string; secondary: string } {
    for (const d of [PRIMARY_DISTRICT, SECONDARY_DISTRICT]) {
        if (!(DISTRICTS as readonly string[]).includes(d)) {
            throw new Error(`[seed] district "${d}" is not in backend DISTRICTS`);
        }
    }
    seedLog(`districts: primary=${PRIMARY_DISTRICT} secondary=${SECONDARY_DISTRICT} (of ${DISTRICTS.length} valid)`);
    return { primary: PRIMARY_DISTRICT, secondary: SECONDARY_DISTRICT };
}
