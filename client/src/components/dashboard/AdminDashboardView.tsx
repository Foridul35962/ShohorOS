"use client"

import React from "react"
import { useDispatch, useSelector } from "react-redux"
import { MotionConfig } from "motion/react"
import {
    Activity,
    BadgeCheck,
    BarChart3,
    CalendarCheck,
    CalendarClock,
    CheckCheck,
    Clock,
    FilePlus2,
    FolderKanban,
    Inbox,
    Landmark,
    ListChecks,
    MapPin,
    UserRound,
    XCircle,
} from "lucide-react"

import { cityAdminDashboard } from "@/store/slice/dashboardSlice"
import { AppDispatch, RootState } from "@/store/store"
import { AdminPageShell, LoadState, Panel, SectionHead, StatusBadge, useFetch, useFmt } from "@/components/admin/AdminUi"
import { isProjectCategory } from "@/components/contractor/projectConfig"
import { useI18n } from "@/lib/i18n/provider"
import type { CityAdminReport } from "@/types/dashboardTypes"
import { DASH_ROUTES } from "./dashboardRoutes"
import {
    BarList,
    DashboardHeader,
    DashboardLocked,
    EmptyNote,
    ListRow,
    Meta,
    PanelHead,
    ProgressBar,
    StatGrid,
    categoryIcon,
    chipStyle,
    maxProgress,
    useDistrictName,
    type StatItem,
} from "./DashboardUi"

const MAX_ROWS = 5

const ISSUE_BARS = [
    ["reported", "REPORTED"],
    ["underReview", "UNDER_REVIEW"],
    ["approved", "APPROVED"],
    ["rejected", "REJECTED"],
    ["projectCreated", "PROJECT_CREATED"],
    ["inProgress", "IN_PROGRESS"],
    ["awaitingInspection", "AWAITING_INSPECTION"],
    ["revisionRequired", "REVISION_REQUIRED"],
    ["resolved", "RESOLVED"],
    ["cancelled", "CANCELLED"],
] as const

const PROJECT_BARS = [
    ["planned", "PLANNED"],
    ["inProgress", "IN_PROGRESS"],
    ["workSubmitted", "WORK_SUBMITTED"],
    ["inspectionFailed", "INSPECTION_FAILED"],
    ["revisionRequired", "REVISION_REQUIRED"],
    ["completed", "COMPLETED"],
    ["cancelled", "CANCELLED"],
] as const

const issueLabel = (map: Record<string, string>, status: string) => map[status] ?? status

const AdminDashboardView = () => {
    const { t } = useI18n()
    const f = useFmt()
    const districtName = useDistrictName()
    const a = t.dashboard.admin
    const c = t.dashboard.common
    const dispatch = useDispatch<AppDispatch>()
    const { user } = useSelector((state: RootState) => state.auth)
    const { admin } = useSelector((state: RootState) => state.dashboard)

    const isAdmin = user?.role?.toLowerCase() === "city-admin"
    const { loading, error, retry } = useFetch(() => dispatch(cityAdminDashboard(null)).unwrap(), "admin")

    if (!isAdmin) return <DashboardLocked />

    if (!admin) {
        return (
            <AdminPageShell>
                <LoadState loading={loading} error={error} onRetry={retry} />
            </AdminPageShell>
        )
    }

    const { overview: ov, issueStatistics: is, projectStatistics: ps } = admin
    const issueStatus = t.issueDetail.status as Record<string, string>
    const categoryName = (cat: string) => (isProjectCategory(cat) ? t.issues.categories[cat] : cat)

    const overview: StatItem[] = [
        { icon: ListChecks, label: a.overview.totalIssues, value: ov.totalIssues, tone: "accent" },
        { icon: Clock, label: a.overview.pending, value: ov.pendingIssues, tone: "gold" },
        { icon: BadgeCheck, label: a.overview.resolved, value: ov.resolvedIssues, tone: "gold" },
        { icon: XCircle, label: a.overview.rejected, value: ov.rejectedIssues, tone: "danger" },
        { icon: FolderKanban, label: a.overview.totalProjects, value: ov.totalProjects, tone: "accent" },
        { icon: Activity, label: a.overview.activeProjects, value: ov.activeProjects, tone: "accent" },
        { icon: CheckCheck, label: a.overview.completedProjects, value: ov.completedProjects, tone: "gold" },
    ]

    const issueBars = ISSUE_BARS.map(([key, status]) => ({ key, label: t.issueDetail.status[status], value: is[key] }))
    const projectBars = PROJECT_BARS.map(([key, status]) => ({
        key,
        label: t.adminOps.status.project[status],
        value: ps[key],
    }))
    const categoryBars = admin.categoryStats.map((x) => ({ key: x._id, label: categoryName(x._id), value: x.count }))
    const priorityBars = [...admin.priorityStats]
        .sort((x, y) => (x._id ?? 99) - (y._id ?? 99))
        .map((x) => ({
            key: String(x._id),
            label: x._id === null ? a.charts.noPriority : c.priority.replace("{n}", f.nf.format(x._id)),
            value: x.count,
        }))

    const ReportRows = ({ reports }: { reports: CityAdminReport[] }) => (
        <ul className="mt-3 divide-y divide-(--line)">
            {reports.slice(0, MAX_ROWS).map((r) => (
                <ListRow
                    key={r._id}
                    href={DASH_ROUTES.adminIssue(r._id)}
                    icon={categoryIcon(r.category) ?? ListChecks}
                    title={r.title}
                    badges={
                        <>
                            <StatusBadge status={r.status} label={issueLabel(issueStatus, r.status)} />
                            {(r.priority ?? 0) > 0 && (
                                <span className="chip rounded-full px-2.5 py-0.5 text-xs font-medium" style={chipStyle.gold}>
                                    {c.priority.replace("{n}", f.nf.format(r.priority ?? 0))}
                                </span>
                            )}
                        </>
                    }
                >
                    <Meta icon={Landmark}>{r.department?.name ?? c.unknown}</Meta>
                    <Meta icon={UserRound}>{a.reportedBy.replace("{name}", r.reportedBy?.name ?? c.unknown)}</Meta>
                    <Meta icon={CalendarClock}>{c.reportedOn.replace("{date}", f.date(r.createdAt))}</Meta>
                </ListRow>
            ))}
        </ul>
    )

    return (
        <AdminPageShell>
            <MotionConfig reducedMotion="user">
                <div className="space-y-8">
                    <DashboardHeader
                        title={a.title}
                        subtitle={a.subtitle}
                        chips={[{ icon: MapPin, text: districtName(admin.district) }]}
                    />

                    <StatGrid label={a.overview.label} items={overview} className="lg:grid-cols-4" />

                    <div className="grid gap-6 lg:grid-cols-2">
                        <Panel>
                            <SectionHead icon={BarChart3} title={a.charts.issuesByStatus} />
                            <BarList items={issueBars} />
                        </Panel>
                        <Panel>
                            <SectionHead icon={BarChart3} title={a.charts.projectsByStatus} />
                            <BarList items={projectBars} />
                        </Panel>
                        <Panel>
                            <SectionHead icon={BarChart3} title={a.charts.categories} />
                            {categoryBars.length === 0 ? (
                                <p className="mt-4 text-sm text-(--muted)">{a.charts.noData}</p>
                            ) : (
                                <BarList items={categoryBars} />
                            )}
                        </Panel>
                        <Panel>
                            <SectionHead icon={BarChart3} title={a.charts.priorities} />
                            {priorityBars.length === 0 ? (
                                <p className="mt-4 text-sm text-(--muted)">{a.charts.noData}</p>
                            ) : (
                                <BarList items={priorityBars} />
                            )}
                        </Panel>
                    </div>

                    <Panel>
                        <PanelHead icon={Landmark} title={a.departments.title} count={admin.departmentPerformance.length} />
                        {admin.departmentPerformance.length === 0 ? (
                            <EmptyNote icon={Inbox} text={a.departments.empty} />
                        ) : (
                            <ul className="mt-3 divide-y divide-(--line)">
                                {admin.departmentPerformance.map((d, idx) => {
                                    const percent = d.totalIssues > 0 ? (d.resolvedIssues / d.totalIssues) * 100 : 0
                                    const label = a.departments.resolvedOf
                                        .replace("{resolved}", f.nf.format(d.resolvedIssues))
                                        .replace("{total}", f.nf.format(d.totalIssues))
                                    const name = d.department?.name ?? c.unknown
                                    const code = d.department?.code
                                    return (
                                        <ListRow
                                            key={idx}
                                            icon={Landmark}
                                            title={code ? `${name} (${code})` : name}
                                            footer={
                                                <>
                                                    <span className="mb-1 block text-xs text-(--muted)">{label}</span>
                                                    <ProgressBar percent={percent} label={label} color="var(--ok)" />
                                                </>
                                            }
                                        >
                                            <span>{a.departments.issues}: {f.nf.format(d.totalIssues)}</span>
                                            <span>{a.departments.pending}: {f.nf.format(d.pendingIssues)}</span>
                                            <span>{a.departments.resolved}: {f.nf.format(d.resolvedIssues)}</span>
                                            <span>{a.departments.projects}: {f.nf.format(d.totalProjects)}</span>
                                            <span>{a.departments.completed}: {f.nf.format(d.completedProjects)}</span>
                                        </ListRow>
                                    )
                                })}
                            </ul>
                        )}
                    </Panel>

                    <div className="grid gap-6 lg:grid-cols-2">
                        <Panel>
                            <PanelHead icon={FilePlus2} title={a.pending.title} count={admin.pendingReports.length} href={DASH_ROUTES.adminIssues} />
                            {admin.pendingReports.length === 0 ? (
                                <EmptyNote icon={Inbox} text={a.pending.empty} />
                            ) : (
                                <ReportRows reports={admin.pendingReports} />
                            )}
                        </Panel>
                        <Panel>
                            <PanelHead icon={ListChecks} title={a.recent.title} count={admin.recentReports.length} href={DASH_ROUTES.adminIssues} />
                            {admin.recentReports.length === 0 ? (
                                <EmptyNote icon={Inbox} text={a.recent.empty} />
                            ) : (
                                <ReportRows reports={admin.recentReports} />
                            )}
                        </Panel>
                    </div>

                    <Panel>
                        <PanelHead icon={FolderKanban} title={a.projects.title} count={admin.recentProjects.length} />
                        {admin.recentProjects.length === 0 ? (
                            <EmptyNote icon={Inbox} text={a.projects.empty} />
                        ) : (
                            <ul className="mt-3 divide-y divide-(--line)">
                                {admin.recentProjects.slice(0, MAX_ROWS).map((p) => {
                                    const progress = p.currentProgress
                                    const progressLabel = c.progress.replace("{percent}", f.nf.format(progress))
                                    const company = p.company?.companyName ?? null
                                    return (
                                        <ListRow
                                            key={p._id}
                                            href={DASH_ROUTES.adminProject(p._id)}
                                            icon={categoryIcon(p.issue.category) ?? FolderKanban}
                                            title={p.issue.title}
                                            badges={
                                                <StatusBadge
                                                    status={p.status}
                                                    label={(t.adminOps.status.project as Record<string, string>)[p.status] ?? p.status}
                                                />
                                            }
                                            footer={
                                                <>
                                                    <span className="mb-1 block text-xs text-(--muted)">{progressLabel}</span>
                                                    <ProgressBar percent={progress} label={progressLabel} />
                                                </>
                                            }
                                        >
                                            {company && <Meta icon={Landmark}>{a.projects.company.replace("{name}", company)}</Meta>}
                                            {p.plannedEndDate && (
                                                <Meta icon={CalendarCheck}>{c.plannedEnd.replace("{date}", f.date(p.plannedEndDate))}</Meta>
                                            )}
                                        </ListRow>
                                    )
                                })}
                            </ul>
                        )}
                    </Panel>
                </div>
            </MotionConfig>
        </AdminPageShell>
    )
}

export default AdminDashboardView