import mongoose from "mongoose";
import Issues from "../../server/src/models/Issues.model.js";
import Auctions from "../../server/src/models/Auction.model.js";
import Bids from "../../server/src/models/Bid.model.js";
import Projects from "../../server/src/models/Project.model.js";
import Inspections from "../../server/src/models/Inspection.model.js";
import { type SeedScale, oid, upsertMany, seedLog, daysFromNow, seedImages } from "./common.js";
import { buildChain } from "./seed-projects.js";
import type { ProjectSeed } from "./seed-projects.js";
import type { UserRegistry } from "./seed-users.js";

export interface InspectionSeed {
    /**
     * Project WORK_SUBMITTED + an open inspection (result=null) assigned to the inspector with
     * visitDate = seed time. set-report only accepts a visit date that is "today" in Asia/Dhaka, so
     * these must be used on the same Dhaka calendar day as the seed (the runner re-seeds automatically).
     */
    assigned: { projectId: string; inspectionId: string; inspectorEmail: string; inspectorId: string; staffEmail: string; contractorEmail: string }[];
    /** Finished inspections (read-only). */
    finished: { projectId: string; inspectionId: string; inspectorEmail: string; result: string }[];
}

export async function seedInspections(scale: SeedScale, reg: UserRegistry, projects: ProjectSeed): Promise<InspectionSeed> {
    const issues: any[] = [], auctions: any[] = [], bids: any[] = [], prj: any[] = [], insp: any[] = [];
    const out: InspectionSeed = { assigned: [], finished: [] };

    reg.staff.inspection.forEach((s, i) => {
        const c = reg.contractors.find((x) => x.companyId === s.companyId)!;
        const inspector = reg.inspectors.inspection[i]!;
        const ch = buildChain(reg, { key: `insp${i + 1}`, n: 12000 + i, category: "ROAD", contractor: c, staff: s, projectStatus: "WORK_SUBMITTED", issueStatus: "AWAITING_INSPECTION", progress: [50, 100], completion: true });
        issues.push(ch.issue); auctions.push(ch.auction); bids.push(ch.bid); prj.push(ch.project);
        const inspectionId = oid(`inspection:open${i + 1}`);
        insp.push({ _id: inspectionId, projectId: ch.project._id, inspectorId: oid(`user:${inspector.email.split("@")[0]}`), visitDate: new Date(), findings: "", result: null, correctionNote: "", reinspectionRequired: false, image: [] });
        out.assigned.push({ projectId: String(ch.project._id), inspectionId: String(inspectionId), inspectorEmail: inspector.email, inspectorId: inspector.id, staffEmail: s.email, contractorEmail: c.email });
    });

    // Finished inspections for the seeded COMPLETED (PASSED) and REVISION_REQUIRED (NEEDS_REINSPECTION) projects.
    const finishedFor = (items: { projectId: string }[], result: string, prefix: string, offset: number) =>
        items.forEach((p, i) => {
            const inspector = reg.inspectors.lifecycle[(i + offset) % reg.inspectors.lifecycle.length]!;
            const inspectionId = oid(`inspection:${prefix}${i + 1}`);
            insp.push({
                _id: inspectionId, projectId: new mongoose.Types.ObjectId(p.projectId), inspectorId: oid(`user:${inspector.email.split("@")[0]}`),
                visitDate: daysFromNow(-1), findings: `Seeded ${result} findings`, image: seedImages(`insp-${prefix}${i}`), result,
                correctionNote: result === "NEEDS_REINSPECTION" ? "Fix the edges and resubmit" : "", reinspectionRequired: result === "NEEDS_REINSPECTION",
            });
            out.finished.push({ projectId: p.projectId, inspectionId: String(inspectionId), inspectorEmail: inspector.email, result });
        });
    finishedFor(projects.completed, "PASSED", "passed", 0);
    finishedFor(projects.revision.slice(0, 10), "NEEDS_REINSPECTION", "revise", 3);

    await upsertMany(Issues, issues);
    await upsertMany(Auctions, auctions);
    await upsertMany(Bids, bids);
    await upsertMany(Projects, prj);
    await upsertMany(Inspections, insp);
    seedLog(`inspections: ${insp.length} (${out.assigned.length} open for today, ${out.finished.length} finished); inspection-pool projects: ${prj.length}`);
    return out;
}
