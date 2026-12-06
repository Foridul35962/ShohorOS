import Issues from "../../server/src/models/Issues.model.js";
import RequestUsers from "../../server/src/models/RequestUsers.model.js";
import RequestCompany from "../../server/src/models/RequestCompany.model.js";
import { CATEGORY } from "../../server/src/constant/common.js";
import {
    type SeedScale, oid, email, phone, upsertMany, testPasswordHash, seedLog, seedCoord, seedImages,
    PRIMARY_DISTRICT as DHAKA, SECONDARY_DISTRICT as CTG,
} from "./common.js";
import type { UserRegistry } from "./seed-users.js";

const STREETS = ["Mirpur Road", "Dhanmondi 27", "Gulshan Avenue", "Uttara Sector 7", "Banani Road 11", "Motijheel C/A", "Farmgate", "Tejgaon I/A"];
const TITLES: Record<string, string[]> = {
    ROAD: ["Pothole on main road", "Broken footpath tiles", "Road surface cracked"],
    DRAIN: ["Blocked drain overflowing", "Open manhole cover missing", "Sewer smell near market"],
    WATER: ["Water pipeline leakage", "No water supply since morning", "Contaminated tap water"],
    ELEC: ["Street light not working", "Exposed electric wire", "Transformer sparking"],
    WASTE: ["Garbage not collected", "Illegal dumping site", "Overflowing waste bin"],
    BUILDING: ["Cracked wall of community centre", "Leaking roof in public school", "Broken gate of library"],
    PARK: ["Broken swing in playground", "Park benches damaged", "Park lights off"],
    TRAFFIC: ["Traffic signal stuck on red", "Missing road sign", "Faded zebra crossing"],
};

export interface IssueSeed {
    readIssueIds: string[]; // mixed statuses/categories (read-only use)
    moderationIssueIds: string[]; // REPORTED, Dhaka: single-use (accept / reject)
    adminStartIssueIds: string[]; // APPROVED, no auction: single-use (start-auction)
    ctgIssueIds: string[]; // belong to Chattogram (district isolation)
    reportedIssueId: string; // one stable REPORTED Dhaka issue
    citizenRequestIds: string[]; // RequestUsers, Dhaka (accept/reject, single-use)
    ctgCitizenRequestIds: string[];
    contractorRequestIds: string[]; // RequestCompany, Dhaka
    ctgContractorRequestIds: string[];
}

let DEPT_IDS: Record<string, string> = {};
export const setDeptIds = (m: Record<string, string>) => { DEPT_IDS = m; };
export const deptId = (code: string) => {
    const id = DEPT_IDS[code];
    if (!id) throw new Error(`[seed] department ${code} not seeded`);
    return id;
};

let coordCounter = 0;
export const nextCoord = () => seedCoord(coordCounter++);
export const resetCoords = () => { coordCounter = 0; };

export function buildIssue(key: string, o: {
    category: string; status: string; district: string; reportedBy: string; departmentId: string;
    priority?: number; projectId?: string | null; n: number;
}) {
    const titles = TITLES[o.category]!;
    const street = STREETS[o.n % STREETS.length]!;
    return {
        _id: oid(`issue:${key}`),
        title: `K6 Seed ${titles[o.n % titles.length]} #${String(o.n).padStart(5, "0")}`,
        description: `Seeded issue ${key} for K6 load testing. Category ${o.category}.`,
        category: o.category, district: o.district,
        address: { street, city: o.district, postalCode: "1207" },
        location: nextCoord(),
        image: seedImages(`issue-${key}`),
        reportedBy: oid(`user:${o.reportedBy}`),
        departmentId: deptId(o.category),
        status: o.status,
        projectId: o.projectId ? oid(o.projectId) : null,
        ...(o.priority ? { priority: o.priority } : {}),
    };
}

export async function seedIssues(scale: SeedScale, reg: UserRegistry): Promise<IssueSeed> {
    resetCoords();
    const issues: any[] = [];
    const pool = scale.pool;
    const statuses = ["REPORTED", "REPORTED", "UNDER_REVIEW", "REJECTED", "APPROVED_X"];
    const readIssueIds: string[] = [];
    const ctgIssueIds: string[] = [];
    let n = 0;

    // 1) read-only mixed issues. APPROVED ones get a priority; they have NO auction so they are not
    //    consumed by other pools (those use their own dedicated issues).
    for (let i = 0; i < scale.issues; i++) {
        n++;
        const ctg = i % 10 === 9;
        const cat = CATEGORY[i % CATEGORY.length]!;
        const st = statuses[i % statuses.length]!;
        const status = st === "APPROVED_X" ? "APPROVED" : st;
        const citizenIdx = (i % reg.citizens.length) + 1;
        const issue = buildIssue(`read${i + 1}`, {
            category: cat, status, district: ctg ? CTG : DHAKA,
            reportedBy: ctg ? `ctgcitizen${(i % 3) + 1}` : `citizen${citizenIdx}`, departmentId: "", n,
            ...(status === "APPROVED" ? { priority: (i % 5) + 1 } : {}),
        });
        issues.push(issue);
        (ctg ? ctgIssueIds : readIssueIds).push(String(issue._id));
    }

    // 2) moderation pool (REPORTED, Dhaka, single-use): accept + reject
    const moderationIssueIds: string[] = [];
    for (let i = 0; i < pool * 2; i++) {
        n++;
        const issue = buildIssue(`mod${i + 1}`, {
            category: CATEGORY[i % CATEGORY.length]!, status: "REPORTED", district: DHAKA,
            reportedBy: `citizen${(i % reg.citizens.length) + 1}`, departmentId: "", n,
        });
        issues.push(issue);
        moderationIssueIds.push(String(issue._id));
    }

    // 3) APPROVED issues without auction (admin start-auction, single-use)
    const adminStartIssueIds: string[] = [];
    for (let i = 0; i < pool; i++) {
        n++;
        const issue = buildIssue(`adminstart${i + 1}`, {
            category: CATEGORY[i % CATEGORY.length]!, status: "APPROVED", district: DHAKA,
            reportedBy: `citizen${(i % reg.citizens.length) + 1}`, departmentId: "", n, priority: (i % 5) + 1,
        });
        issues.push(issue);
        adminStartIssueIds.push(String(issue._id));
    }

    n++;
    const reported = buildIssue("reported-stable", {
        category: "ROAD", status: "REPORTED", district: DHAKA, reportedBy: "citizen1", departmentId: "", n,
    });
    issues.push(reported);

    await upsertMany(Issues, issues);

    // --- Registration requests awaiting moderator action ---
    const password = await testPasswordHash();
    const reqUsers: any[] = [];
    const mkReq = (key: string, local: string, n: number, district: string) => {
        const _id = oid(`reqcitizen:${key}`);
        reqUsers.push({ _id, name: `K6 Requested Citizen ${key}`, email: email(local), password, phoneNumber: phone(19, n), role: "citizen", district });
        return String(_id);
    };
    const citizenRequestIds = Array.from({ length: pool * 2 }, (_, i) => mkReq(`d${i + 1}`, `reqcitizen${i + 1}`, i + 1, DHAKA));
    const ctgCitizenRequestIds = Array.from({ length: 3 }, (_, i) => mkReq(`c${i + 1}`, `reqcitizen.ctg${i + 1}`, 500 + i, CTG));

    const reqCompanies: any[] = [];
    const mkCo = (key: string, n: number, district: string) => {
        const _id = oid(`reqcompany:${key}`);
        reqCompanies.push({
            _id, companyName: `K6 Requested Company ${key}`, registrationNumber: `K6-REQ-${key}`, description: "Seeded contractor application",
            address: { house: `${n}`, street: "Applicant Road", postalCode: "1000", district },
            name: `K6 Requested Contractor ${key}`, email: email(`reqcontractor.${key.toLowerCase()}`), password, phoneNumber: phone(20, n),
        });
        return String(_id);
    };
    const contractorRequestIds = Array.from({ length: Math.max(10, Math.floor(pool / 2)) }, (_, i) => mkCo(`d${i + 1}`, i + 1, DHAKA));
    const ctgContractorRequestIds = Array.from({ length: 2 }, (_, i) => mkCo(`c${i + 1}`, 500 + i, CTG));

    await upsertMany(RequestUsers, reqUsers);
    await upsertMany(RequestCompany, reqCompanies);

    seedLog(`issues: ${issues.length} (read ${readIssueIds.length}+${ctgIssueIds.length} ctg, moderation ${moderationIssueIds.length}, adminStart ${adminStartIssueIds.length}); requests: ${reqUsers.length} citizen, ${reqCompanies.length} company`);
    return {
        readIssueIds, moderationIssueIds, adminStartIssueIds, ctgIssueIds, reportedIssueId: String(reported._id),
        citizenRequestIds, ctgCitizenRequestIds, contractorRequestIds, ctgContractorRequestIds,
    };
}
