import Users from "../../server/src/models/Users.model.js";
import Company from "../../server/src/models/Company.model.js";
import { DEPERTMENTS } from "../../server/src/constant/common.js";
import {
    type SeedScale, oid, email, phone, upsertMany, testPasswordHash, seedLog,
    PRIMARY_DISTRICT as DHAKA, SECONDARY_DISTRICT as CTG, TEST_PASSWORD,
} from "./common.js";

export interface SeedUser { id: string; email: string; companyId?: string; departmentCode?: string }

export interface UserRegistry {
    citizens: SeedUser[];
    ctgCitizens: SeedUser[];
    moderators: SeedUser[];
    ctgModerators: SeedUser[];
    officers: Record<string, SeedUser>; // by department code (Dhaka)
    ctgOfficer: SeedUser;
    admins: SeedUser[];
    ctgAdmins: SeedUser[];
    contractors: SeedUser[]; // contractors[i].companyId set
    authTest: SeedUser[]; // dedicated accounts for wrong-password / limiter tests
    staff: Record<StaffPool, SeedUser[]>;
    inspectors: Record<InspectorPool, SeedUser[]>;
}

export type StaffPool = "inProgress" | "lifecycle" | "planned" | "submit" | "awaiting" | "inspection" | "revision";
export type InspectorPool = "inspection" | "lifecycle" | "allocate";

export async function seedUsers(scale: SeedScale, deptIds: Record<string, string>): Promise<UserRegistry> {
    const password = await testPasswordHash();
    const users: any[] = [];
    const companies: any[] = [];

    const mk = (key: string, local: string, role: string, series: number, n: number, district: string, extra: Record<string, unknown> = {}): SeedUser => {
        const id = oid(`user:${key}`);
        users.push({
            _id: id, name: `K6 ${role} ${local}`, email: email(local), password, phoneNumber: phone(series, n),
            role, district, ...extra,
        });
        return { id: String(id), email: email(local) };
    };

    const L = scale.lanes;
    const P = scale.pool;

    const citizens = Array.from({ length: L + 10 }, (_, i) => mk(`citizen${i + 1}`, `citizen${i + 1}`, "citizen", 10, i + 1, DHAKA));
    const ctgCitizens = Array.from({ length: 3 }, (_, i) => mk(`ctgcitizen${i + 1}`, `citizen.ctg${i + 1}`, "citizen", 11, i + 1, CTG));
    const moderators = Array.from({ length: 5 }, (_, i) => mk(`moderator${i + 1}`, `moderator${i + 1}`, "moderator", 12, i + 1, DHAKA));
    const ctgModerators = Array.from({ length: 2 }, (_, i) => mk(`ctgmoderator${i + 1}`, `moderator.ctg${i + 1}`, "moderator", 12, 50 + i, CTG));

    // One department officer per department in Dhaka: officer1 = ROAD ... (order of DEPERTMENTS)
    const officers: Record<string, SeedUser> = {};
    DEPERTMENTS.forEach((d, i) => {
        const u = mk(`officer${i + 1}`, `officer${i + 1}`, "department-officer", 13, i + 1, DHAKA, { departmentId: deptIds[d.code] });
        officers[d.code] = { ...u, departmentCode: d.code };
    });
    const ctgOfficer = { ...mk("ctgofficer1", "officer.ctg1", "department-officer", 13, 90, CTG, { departmentId: deptIds["ROAD"] }), departmentCode: "ROAD" };

    const admins = Array.from({ length: 3 }, (_, i) => mk(`admin${i + 1}`, `admin${i + 1}`, "city-admin", 14, i + 1, DHAKA));
    const ctgAdmins = [mk("ctgadmin1", "admin.ctg1", "city-admin", 14, 50, CTG)];

    // Contractors (one company each) - these double as bidders.
    const contractors: SeedUser[] = Array.from({ length: L }, (_, i) => {
        const n = i + 1;
        const userId = oid(`user:contractor${n}`);
        const companyId = oid(`company:${n}`);
        companies.push({
            _id: companyId, companyName: `K6 Test Construction ${n} Ltd`, registrationNumber: `K6-REG-${String(n).padStart(5, "0")}`,
            description: `Seeded K6 company ${n}`, address: { house: `${n}`, street: "Test Road", postalCode: "1205", district: DHAKA }, owner: userId,
        });
        const u = mk(`contractor${n}`, `contractor${n}`, "contractor", 15, n, DHAKA, { companyId });
        return { ...u, companyId: String(companyId) };
    });

    const authTest = Array.from({ length: 50 }, (_, i) => mk(`authtest${i + 1}`, `authtest${i + 1}`, "citizen", 18, i + 1, DHAKA));

    // Staff: one dedicated staff per pooled project. staff N belongs to contractor ((N-1) % L)'s company.
    const poolSizes: Record<StaffPool, number> = {
        inProgress: L, lifecycle: L * 5, // a staff member can hold one unfinished project, so each lane needs up to 5 staff for repeated e2e iterations
        planned: P, submit: P, awaiting: P, inspection: P, revision: Math.max(10, Math.floor(P / 2)),
    };
    const staff = {} as Record<StaffPool, SeedUser[]>;
    let staffN = 0;
    for (const pool of Object.keys(poolSizes) as StaffPool[]) {
        staff[pool] = [];
        for (let i = 0; i < poolSizes[pool]; i++) {
            staffN++;
            const c = contractors[(pool === "lifecycle" || pool === "inProgress" ? i : staffN - 1) % L]!;
            const u = mk(`staff${staffN}`, `staff${staffN}`, "project-staff", 16, staffN, DHAKA, { companyId: oid(`company:${contractors.indexOf(c) + 1}`) });
            staff[pool].push({ ...u, companyId: c.companyId! });
        }
    }

    const inspSizes: Record<InspectorPool, number> = { inspection: P, lifecycle: L, allocate: P };
    const inspectors = {} as Record<InspectorPool, SeedUser[]>;
    let inspN = 0;
    for (const pool of Object.keys(inspSizes) as InspectorPool[]) {
        inspectors[pool] = [];
        for (let i = 0; i < inspSizes[pool]; i++) {
            inspN++;
            inspectors[pool].push(mk(`inspector${inspN}`, `inspector${inspN}`, "inspector", 17, inspN, DHAKA));
        }
    }

    await upsertMany(Users, users);
    await upsertMany(Company, companies);
    seedLog(`users: ${users.length} (password for all: ${TEST_PASSWORD}), companies: ${companies.length}`);
    return { citizens, ctgCitizens, moderators, ctgModerators, officers, ctgOfficer, admins, ctgAdmins, contractors, authTest, staff, inspectors };
}
