import {
    Building2, ClipboardCheck, ClipboardList, FolderKanban, Gavel,
    LayoutDashboard, PlayCircle, PlusCircle, UserCheck, UserPlus, Users,
    type LucideIcon,
} from "lucide-react";
import type { SidebarLinkKey } from "@/lib/i18n/translations/sidebar-en";

export const SIDEBAR_ROLES = [
    "citizen",
    "moderator",
    "department-officer",
    "city-admin",
    "contractor",
    "project-staff",
    "inspector",
] as const;

export type SidebarRole = (typeof SIDEBAR_ROLES)[number];

export interface SidebarItem {
    key: SidebarLinkKey; // label ta translation file er links.<key> theke ashe
    href: string; // fixed
    icon: LucideIcon;
}

export function isSidebarRole(value: string | undefined): value is SidebarRole {
    return !!value && (SIDEBAR_ROLES as readonly string[]).includes(value);
}

export const SIDEBAR_PATHS = [
    "/dashboard",
    "/admin",
    "/contractor",
    "/inspector",
    "/moderator",
    "/officer",
    "/staff",
    "/issues",
    "/issue",
];

export function isSidebarPath(pathname: string): boolean {
    return SIDEBAR_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

const DASH: SidebarItem = { key: "dashboard", href: "/dashboard", icon: LayoutDashboard };

export const SIDEBAR_ITEMS: Record<SidebarRole, SidebarItem[]> = {
    "city-admin": [
        DASH,
        { key: "adminMembers", href: "/admin/members", icon: Users },
        { key: "adminAddMember", href: "/admin/add-members", icon: UserPlus },
        { key: "adminIssues", href: "/issues", icon: ClipboardList },
        { key: "adminStartAuction", href: "/issues?status=APPROVED", icon: PlayCircle },
        { key: "adminAuctions", href: "/admin/auctions", icon: Gavel },
    ],
    contractor: [
        DASH,
        { key: "contractorIssues", href: "/contractor/issues", icon: ClipboardList },
        { key: "contractorProjects", href: "/contractor/project", icon: FolderKanban },
        { key: "contractorStaff", href: "/contractor/staff", icon: Users },
        { key: "contractorAddStaff", href: "/contractor/staff/new", icon: UserPlus },
        { key: "contractorMyIssues", href: "/issues?page=1&myIssue=true", icon: ClipboardCheck },
    ],
    inspector: [
        DASH,
        { key: "inspectorProjects", href: "/inspector/project", icon: FolderKanban },
        { key: "inspectorIssues", href: "/issues", icon: ClipboardCheck },
    ],
    moderator: [
        DASH,
        { key: "moderatorRequestCitizen", href: "/moderator/requested/citizen", icon: UserCheck },
        { key: "moderatorRequestContractor", href: "/moderator/requested/contractor", icon: Building2 },
        { key: "moderatorReviewIssues", href: "/issues?status=REPORTED", icon: ClipboardCheck },
    ],
    "department-officer": [
        DASH,
        { key: "officerProjects", href: "/officer/project", icon: FolderKanban },
        { key: "officerAllIssues", href: "/issues", icon: ClipboardList },
        { key: "officerCreateIssue", href: "/issues/create", icon: PlusCircle },
    ],
    "project-staff": [
        DASH,
        { key: "staffProjects", href: "/staff/project", icon: FolderKanban },
    ],
    citizen: [
        DASH,
        { key: "citizenIssues", href: "/issues", icon: ClipboardList },
        { key: "citizenMyIssues", href: "/issues?page=1&myIssue=true", icon: ClipboardCheck },
        { key: "citizenCreateIssue", href: "/issues/create", icon: PlusCircle },
    ],
};

/** Je item ta sobcheye specific match kore, tar href return kore. */
export function getActiveHref(
    items: SidebarItem[],
    pathname: string,
    params: { get(name: string): string | null },
): string | null {
    let best: string | null = null;
    let bestScore = -1;

    for (const item of items) {
        const [path, query = ""] = item.href.split("?");
        const exact = pathname === path;
        const nested = path !== "/dashboard" && pathname.startsWith(`${path}/`);
        if (!exact && !nested) continue;

        let matched = 0;
        let ok = true;
        for (const [k, v] of new URLSearchParams(query).entries()) {
            if (k === "page") continue;
            if (params.get(k) !== v) {
                ok = false;
                break;
            }
            matched += 1;
        }
        if (!ok) continue;

        const score = path.length * 10 + matched + (exact ? 5 : 0);
        if (score > bestScore) {
            bestScore = score;
            best = item.href;
        }
    }
    return best;
}