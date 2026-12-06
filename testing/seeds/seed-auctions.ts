import Issues from "../../server/src/models/Issues.model.js";
import Auctions from "../../server/src/models/Auction.model.js";
import Bids from "../../server/src/models/Bid.model.js";
import { CATEGORY } from "../../server/src/constant/common.js";
import { type SeedScale, oid, upsertMany, seedLog, daysFromNow, hoursFromNow, PRIMARY_DISTRICT as DHAKA } from "./common.js";
import { buildIssue } from "./seed-issues.js";
import type { UserRegistry } from "./seed-users.js";

export interface AuctionSeed {
    /** ACTIVE auctions with a 30-day deadline. Bids from contractors are reusable until each (auction, contractor) pair is used. */
    activeAuctions: { auctionId: string; issueId: string; category: string }[];
    /** Deadline passed, 3 SUBMITTED bids each. Single-use: admin selects the winner. */
    awaitingAuctions: { auctionId: string; issueId: string; bidIds: string[]; lazy: boolean }[];
}

export async function seedAuctions(scale: SeedScale, reg: UserRegistry): Promise<AuctionSeed> {
    const issues: any[] = [], auctions: any[] = [], bids: any[] = [];
    const activeAuctions: AuctionSeed["activeAuctions"] = [];
    const awaitingAuctions: AuctionSeed["awaitingAuctions"] = [];
    let n = 5000;

    for (let i = 0; i < scale.pool; i++) {
        n++;
        const cat = CATEGORY[i % CATEGORY.length]!;
        const issue = buildIssue(`auctionactive${i + 1}`, {
            category: cat, status: "APPROVED", district: DHAKA, reportedBy: `citizen${(i % reg.citizens.length) + 1}`,
            departmentId: "", n, priority: (i % 5) + 1,
        });
        const auctionId = oid(`auction:active${i + 1}`);
        issues.push(issue);
        auctions.push({ _id: auctionId, issueId: issue._id, startsAt: hoursFromNow(-1), deadline: daysFromNow(30), status: "ACTIVE" });
        activeAuctions.push({ auctionId: String(auctionId), issueId: String(issue._id), category: cat });
    }

    const awaitingCount = Math.max(10, Math.floor(scale.pool / 2));
    for (let i = 0; i < awaitingCount; i++) {
        n++;
        const cat = CATEGORY[i % CATEGORY.length]!;
        const issue = buildIssue(`auctionawait${i + 1}`, {
            category: cat, status: "APPROVED", district: DHAKA, reportedBy: `citizen${(i % reg.citizens.length) + 1}`,
            departmentId: "", n, priority: 3,
        });
        const auctionId = oid(`auction:await${i + 1}`);
        const lazy = i % 2 === 1; // odd: still ACTIVE with past deadline -> exercises the lazy status change
        issues.push(issue);
        auctions.push({ _id: auctionId, issueId: issue._id, startsAt: daysFromNow(-2), deadline: hoursFromNow(-1), status: lazy ? "ACTIVE" : "AWAITING_SELECTION" });
        const bidIds: string[] = [];
        for (let b = 0; b < 3; b++) {
            const bidId = oid(`bid:await${i + 1}:${b + 1}`);
            bids.push({
                _id: bidId, auctionId, contractorId: oid(`user:contractor${((i + b) % reg.contractors.length) + 1}`),
                proposedBudget: 100000 + b * 25000 + i * 10, workPlan: `Seeded work plan ${b + 1} for auction ${i + 1}`,
                estimatedDurationDays: 10 + b * 5, status: "SUBMITTED", submittedAt: hoursFromNow(-30 + b),
            });
            bidIds.push(String(bidId));
        }
        awaitingAuctions.push({ auctionId: String(auctionId), issueId: String(issue._id), bidIds, lazy });
    }

    await upsertMany(Issues, issues);
    await upsertMany(Auctions, auctions);
    await upsertMany(Bids, bids);
    seedLog(`auctions: ${auctions.length} (${activeAuctions.length} active, ${awaitingAuctions.length} awaiting selection), bids: ${bids.length}`);
    return { activeAuctions, awaitingAuctions };
}
