import Issues from "../../server/src/models/Issues.model.js";
import Auctions from "../../server/src/models/Auction.model.js";
import Bids from "../../server/src/models/Bid.model.js";
import Projects from "../../server/src/models/Project.model.js";
import { CATEGORY } from "../../server/src/constant/common.js";
import { type SeedScale, oid, upsertMany, seedLog, daysFromNow, hoursFromNow, seedImages, PRIMARY_DISTRICT as DHAKA } from "./common.js";
import { buildIssue } from "./seed-issues.js";
import type { UserRegistry, SeedUser } from "./seed-users.js";

export interface ProjectItem {
    projectId: string; issueId: string; auctionId: string;
    contractorEmail: string; contractorId: string;
    staffEmail?: string; staffId?: string;
    category: string;
}
export interface ProjectSeed {
    /** PLANNED, no staff yet. staffId/staffEmail = a FREE staff of the same company. Single-use (contractor start-project). */
    planned: ProjectItem[];
    /** IN_PROGRESS with 0 progress updates. Reusable (progress updates are monotonic, capped at 99). One per lane. */
    inProgress: ProjectItem[];
    /** IN_PROGRESS with a 100% progress update. Single-use (staff submit-project). */
    readyToSubmit: ProjectItem[];
    /** WORK_SUBMITTED / ROAD / no inspection. Single-use (officer allocate-inspector). */
    awaitingInspection: (ProjectItem & { inspectorEmail: string; inspectorId: string })[];
    /** REVISION_REQUIRED (issue too). Single-use (staff resubmit-project). */
    revision: ProjectItem[];
    /** COMPLETED / RESOLVED, read-only samples. */
    completed: ProjectItem[];
}

const contractorOf = (reg: UserRegistry, staff: SeedUser): SeedUser => {
    const c = reg.contractors.find((x) => x.companyId === staff.companyId);
    if (!c) throw new Error(`[seed] no contractor for staff ${staff.email}`);
    return c;
};

export interface ChainOpts {
    key: string; n: number; category: string; contractor: SeedUser; staff?: SeedUser;
    projectStatus: string; issueStatus: string; citizenIdx?: number;
    progress?: number[]; completion?: boolean; completedAt?: Date;
    plannedStart?: boolean;
}

export function buildChain(reg: UserRegistry, o: ChainOpts) {
    const issueKey = `proj:${o.key}`;
    const projectKey = `project:${o.key}`;
    const issue = buildIssue(issueKey.replace("proj:", "proj-"), {
        category: o.category, status: o.issueStatus, district: DHAKA,
        reportedBy: `citizen${((o.citizenIdx ?? o.n) % reg.citizens.length) + 1}`, departmentId: "", n: o.n,
        projectId: projectKey, priority: 3,
    });
    const auctionId = oid(`auction:chain:${o.key}`);
    const bidId = oid(`bid:chain:${o.key}`);
    const projectId = oid(projectKey);
    const staffId = o.staff ? oid(`user:${o.staff.email.split("@")[0]}`) : undefined;
    const auction = {
        _id: auctionId, issueId: issue._id, startsAt: daysFromNow(-10), deadline: daysFromNow(-8), status: "WINNER_SELECTED",
        winningBidId: bidId, selectedBy: oid("user:admin1"), selectedAt: daysFromNow(-8),
    };
    const bid = {
        _id: bidId, auctionId, contractorId: oid(`user:${o.contractor.email.split("@")[0]}`), proposedBudget: 150000,
        workPlan: `Seeded accepted work plan ${o.key}`, estimatedDurationDays: 10, status: "ACCEPTED", submittedAt: daysFromNow(-9),
    };
    const progressUpdates = (o.progress ?? []).map((p, i) => ({
        updatedBy: staffId, description: `Seeded progress ${p}%`, image: seedImages(`${o.key}-p${i}`), progressPercentage: p, workDate: daysFromNow(-3 + i),
    }));
    const started = o.projectStatus !== "PLANNED";
    const project: any = {
        _id: projectId, issueId: issue._id, auctionId, selectedBidId: bidId,
        contractorId: bid.contractorId, companyId: oid(`company:${Number(o.contractor.email.match(/contractor(\d+)@/)![1])}`),
        ...(staffId ? { projectStaffId: staffId } : {}),
        plannedDurationDays: 10, plannedStartDate: started ? daysFromNow(-5) : null, plannedEndDate: started ? daysFromNow(5) : null,
        status: o.projectStatus, progressUpdates,
        completionSubmission: o.completion
            ? { image: seedImages(`${o.key}-done`, 2), description: "Seeded completion report", submittedBy: staffId, submittedAt: daysFromNow(-1) }
            : {},
        completedAt: o.completedAt ?? null,
    };
    return { issue, auction, bid, project };
}

const item = (c: ReturnType<typeof buildChain>, contractor: SeedUser, category: string, staff?: SeedUser): ProjectItem => ({
    projectId: String(c.project._id), issueId: String(c.issue._id), auctionId: String(c.auction._id),
    contractorEmail: contractor.email, contractorId: contractor.id,
    ...(staff ? { staffEmail: staff.email, staffId: staff.id } : {}), category,
});

export async function seedProjects(scale: SeedScale, reg: UserRegistry): Promise<ProjectSeed> {
    const all = { issues: [] as any[], auctions: [] as any[], bids: [] as any[], projects: [] as any[] };
    const push = (c: ReturnType<typeof buildChain>) => {
        all.issues.push(c.issue); all.auctions.push(c.auction); all.bids.push(c.bid); all.projects.push(c.project);
    };
    let n = 9000;
    const cat = (i: number) => CATEGORY[i % CATEGORY.length]!;
    const out: ProjectSeed = { planned: [], inProgress: [], readyToSubmit: [], awaitingInspection: [], revision: [], completed: [] };

    // planned: project owned by the contractor of a free staff member
    reg.staff.planned.forEach((s, i) => {
        const c = contractorOf(reg, s);
        const ch = buildChain(reg, { key: `planned${i + 1}`, n: n++, category: cat(i), contractor: c, projectStatus: "PLANNED", issueStatus: "PROJECT_CREATED" });
        push(ch); out.planned.push(item(ch, c, cat(i), s));
    });
    reg.staff.inProgress.forEach((s, i) => {
        const c = contractorOf(reg, s);
        const ch = buildChain(reg, { key: `inprog${i + 1}`, n: n++, category: cat(i), contractor: c, staff: s, projectStatus: "IN_PROGRESS", issueStatus: "IN_PROGRESS" });
        push(ch); out.inProgress.push(item(ch, c, cat(i), s));
    });
    reg.staff.submit.forEach((s, i) => {
        const c = contractorOf(reg, s);
        const ch = buildChain(reg, { key: `submit${i + 1}`, n: n++, category: cat(i), contractor: c, staff: s, projectStatus: "IN_PROGRESS", issueStatus: "IN_PROGRESS", progress: [25, 60, 100] });
        push(ch); out.readyToSubmit.push(item(ch, c, cat(i), s));
    });
    // ROAD (officer1) pools: awaiting inspection & revision
    reg.staff.awaiting.forEach((s, i) => {
        const c = contractorOf(reg, s);
        const insp = reg.inspectors.allocate[i % reg.inspectors.allocate.length]!;
        const ch = buildChain(reg, { key: `await${i + 1}`, n: n++, category: "ROAD", contractor: c, staff: s, projectStatus: "WORK_SUBMITTED", issueStatus: "AWAITING_INSPECTION", progress: [50, 100], completion: true });
        push(ch); out.awaitingInspection.push({ ...item(ch, c, "ROAD", s), inspectorEmail: insp.email, inspectorId: insp.id });
    });
    reg.staff.revision.forEach((s, i) => {
        const c = contractorOf(reg, s);
        const ch = buildChain(reg, { key: `revision${i + 1}`, n: n++, category: "ROAD", contractor: c, staff: s, projectStatus: "REVISION_REQUIRED", issueStatus: "REVISION_REQUIRED", progress: [100], completion: true });
        push(ch); out.revision.push(item(ch, c, "ROAD", s));
    });
    // completed samples use lifecycle staff (COMPLETED projects do not block a staff member)
    reg.staff.lifecycle.slice(0, Math.min(8, reg.staff.lifecycle.length)).forEach((s, i) => {
        const c = contractorOf(reg, s);
        const ch = buildChain(reg, { key: `done${i + 1}`, n: n++, category: cat(i), contractor: c, staff: s, projectStatus: "COMPLETED", issueStatus: "RESOLVED", progress: [40, 100], completion: true, completedAt: daysFromNow(-1) });
        push(ch); out.completed.push(item(ch, c, cat(i), s));
    });
    // Project (inspection pool) chains are built in seed-inspections.ts (they need Inspection docs too).

    await upsertMany(Issues, all.issues);
    await upsertMany(Auctions, all.auctions);
    await upsertMany(Bids, all.bids);
    await upsertMany(Projects, all.projects);
    seedLog(`projects: ${all.projects.length} (planned ${out.planned.length}, inProgress ${out.inProgress.length}, submit ${out.readyToSubmit.length}, awaiting ${out.awaitingInspection.length}, revision ${out.revision.length}, completed ${out.completed.length})`);
    return out;
}
