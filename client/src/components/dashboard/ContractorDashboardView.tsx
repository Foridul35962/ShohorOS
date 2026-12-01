"use client"

import React, { useState } from "react"
import Link from "next/link"
import { useDispatch, useSelector } from "react-redux"
import { MotionConfig } from "motion/react"
import {
    Ban,
    BadgeCheck,
    Building2,
    CalendarCheck,
    CalendarClock,
    CheckCheck,
    ClipboardCheck,
    Coins,
    FolderKanban,
    Gavel,
    Inbox,
    ListChecks,
    Loader,
    MapPin,
    RotateCcw,
    Send,
    ShieldX,
    Timer,
    Undo2,
    XCircle,
} from "lucide-react"

import { contractorDashboard } from "@/store/slice/dashboardSlice"
import { AppDispatch, RootState } from "@/store/store"
import { AdminPageShell, LoadState, Panel, StatusBadge, useFetch, useFmt } from "@/components/admin/AdminUi"
import { useI18n } from "@/lib/i18n/provider"
import { DASH_ROUTES } from "./dashboardRoutes"
import {
    DashboardLocked,
    EmptyNote,
    ListRow,
    Meta,
    PanelHead,
    ProgressBar,
    StatGrid,
    categoryIcon,
    chipStyle,
    useDistrictName,
    type StatItem,
} from "./DashboardUi"

const MAX_ROWS = 5
const DAY_MS = 86_400_000
const OPEN_PROJECT = ["PLANNED", "IN_PROGRESS", "REVISION_REQUIRED", "INSPECTION_FAILED"]

const ContractorDashboardView = () => {
    const { t } = useI18n()
    const f = useFmt()
    const districtName = useDistrictName()
    const d = t.dashboard.contractor
    const c = t.dashboard.common
    const dispatch = useDispatch<AppDispatch>()
    const { user } = useSelector((state: RootState) => state.auth)
    const { contractor } = useSelector((state: RootState) => state.dashboard) // TODO: tomar store key thik koro
    const [now] = useState(() => Date.now())

    const isContractor = user?.role?.toLowerCase() === "contractor"
    const { loading, error, retry } = useFetch(() => dispatch(contractorDashboard(null)).unwrap(), "contractor")

    if (!isContractor) return <DashboardLocked />

    if (!contractor) {
        return (
            <AdminPageShell>
                <LoadState loading={loading} error={error} onRetry={retry} />
            </AdminPageShell>
        )
    }

    const { contractor: me, overview, recentBids, recentProjects, availableAuctions } = contractor
    const b = overview.bids
    const p = overview.projects
    const company = me.company
    const projectLabels = t.adminOps.status.project as Record<string, string>

    const bidStats: StatItem[] = [
        { icon: ListChecks, label: d.bids.total, value: b.total, tone: "accent" },
        { icon: Send, label: d.bids.submitted, value: b.submitted, tone: "muted" },
        { icon: BadgeCheck, label: d.bids.accepted, value: b.accepted, tone: "gold" },
        { icon: XCircle, label: d.bids.rejected, value: b.rejected, tone: "danger" },
        { icon: Undo2, label: d.bids.withdrawn, value: b.withdrawn, tone: "muted" },
    ]

    const projectStats: StatItem[] = [
        { icon: FolderKanban, label: d.projects.total, value: p.total, tone: "accent" },
        { icon: CalendarClock, label: d.projects.planned, value: p.planned, tone: "muted" },
        { icon: Loader, label: d.projects.inProgress, value: p.inProgress, tone: "accent" },
        { icon: ClipboardCheck, label: d.projects.workSubmitted, value: p.workSubmitted, tone: "gold" },
        { icon: ShieldX, label: d.projects.inspectionFailed, value: p.inspectionFailed, tone: "danger" },
        { icon: RotateCcw, label: d.projects.revisionRequired, value: p.revisionRequired, tone: "danger" },
        { icon: CheckCheck, label: d.projects.completed, value: p.completed, tone: "gold" },
        { icon: Ban, label: d.projects.cancelled, value: p.cancelled, tone: "muted" },
    ]

    const avg = Math.round(p.averageProgress)
    const avgLabel = c.progress.replace("{percent}", f.nf.format(avg))
    const soonChip = (ms: number, within: number) => Number.isFinite(ms) && ms >= now && ms - now <= within * DAY_MS

    return (
        <AdminPageShell>
            <MotionConfig reducedMotion="user">
                <div className="space-y-8">
                    {/* Header */}
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex min-w-0 items-start gap-4">
                            {company?.image?.url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    src={company.image.url}
                                    alt={d.logoAlt.replace("{name}", company.companyName)}
                                    className="h-14 w-14 shrink-0 rounded-2xl border border-(--line) object-cover"
                                />
                            ) : (
                                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-(--accent-soft) text-(--accent)">
                                    <Building2 size={26} strokeWidth={1.8} aria-hidden />
                                </span>
                            )}
                            <div className="min-w-0">
                                <h1 className="font-display text-[clamp(1.9rem,4vw,3rem)] font-semibold leading-[1.1] text-(--ink)">
                                    {d.title}
                                </h1>
                                <p className="mt-2 max-w-xl wrap-break-words text-(--muted)">
                                    {d.welcome.replace("{name}", me.name)}. {d.subtitle}
                                </p>
                                <ul className="mt-3 flex flex-wrap gap-2">
                                    {company && (
                                        <li className="chip inline-flex max-w-full items-center gap-1.5 rounded-full bg-(--accent-soft) px-3 py-1 text-sm font-medium text-(--accent)">
                                            <Building2 size={14} aria-hidden className="shrink-0" />
                                            <span className="wrap-break-words">{company.companyName}</span>
                                        </li>
                                    )}
                                    <li className="chip inline-flex items-center gap-1.5 rounded-full bg-(--accent-soft) px-3 py-1 text-sm font-medium text-(--accent)">
                                        <MapPin size={14} aria-hidden className="shrink-0" />
                                        {districtName(me.district)}
                                    </li>
                                </ul>
                            </div>
                        </div>

                        <div className="flex flex-wrap gap-3">
                            <Link
                                href={DASH_ROUTES.contractorProjects}
                                className="btn-ghost focus-ring inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium"
                            >
                                {d.myProjects}
                            </Link>
                            <Link
                                href={DASH_ROUTES.contractorIssues}
                                className="btn-primary focus-ring inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm"
                            >
                                <Gavel size={16} aria-hidden />
                                {d.openAuctions}
                            </Link>
                        </div>
                    </div>

                    {/* Stats */}
                    <StatGrid label={d.bids.label} items={bidStats} className="lg:grid-cols-5" />
                    <StatGrid label={d.projects.label} items={projectStats} className="lg:grid-cols-4" />

                    {p.total > 0 && (
                        <div className="card p-4">
                            <div className="mb-2 flex items-center justify-between gap-2 text-sm">
                                <span className="text-(--muted)">{d.projects.average}</span>
                                <span className="font-medium text-(--ink)">{avgLabel}</span>
                            </div>
                            <ProgressBar percent={avg} label={d.projects.average} />
                        </div>
                    )}

                    {/* Open auctions */}
                    <Panel>
                        <PanelHead
                            icon={Gavel}
                            title={d.auctions.title}
                            count={availableAuctions.length}
                            href={DASH_ROUTES.contractorIssues}
                        />
                        {availableAuctions.length === 0 ? (
                            <EmptyNote icon={Inbox} text={d.auctions.empty} />
                        ) : (
                            <ul className="mt-3 divide-y divide-(--line)">
                                {availableAuctions.slice(0, MAX_ROWS).map((a) => {
                                    const end = new Date(a.deadline).getTime()
                                    const soon = a.status === "ACTIVE" && soonChip(end, 3)
                                    return (
                                        <ListRow
                                            key={a._id}
                                            href={DASH_ROUTES.contractorIssue(a.issue._id)}
                                            icon={categoryIcon(a.issue.category) ?? Gavel}
                                            title={a.issue.title}
                                            badges={
                                                <>
                                                    <StatusBadge status={a.status} label={t.adminOps.status.auction[a.status]} />
                                                    {soon && (
                                                        <span className="chip rounded-full px-2.5 py-0.5 text-xs font-medium" style={chipStyle.danger}>
                                                            {c.endsSoon}
                                                        </span>
                                                    )}
                                                </>
                                            }
                                        >
                                            <span style={soon ? { color: "var(--warm)" } : undefined}>
                                                <Meta icon={CalendarClock}>{d.auctions.deadline.replace("{date}", f.dateTime(a.deadline))}</Meta>
                                            </span>
                                        </ListRow>
                                    )
                                })}
                            </ul>
                        )}
                    </Panel>

                    <div className="grid gap-6 lg:grid-cols-2">
                        {/* Recent bids */}
                        <Panel>
                            <PanelHead icon={Coins} title={d.recentBids.title} count={recentBids.length} />
                            {recentBids.length === 0 ? (
                                <EmptyNote icon={Inbox} text={d.recentBids.empty} />
                            ) : (
                                <ul className="mt-3 divide-y divide-(--line)">
                                    {recentBids.slice(0, MAX_ROWS).map((bid) => {
                                        const issue = bid.issue && bid.issue._id ? bid.issue : null
                                        return (
                                            <ListRow
                                                key={bid._id}
                                                href={issue ? DASH_ROUTES.contractorIssue(issue._id) : undefined}
                                                icon={(issue && categoryIcon(issue.category)) || Coins}
                                                title={issue?.title ?? c.unknown}
                                                badges={<StatusBadge status={bid.status} label={t.adminOps.status.bid[bid.status]} />}
                                            >
                                                <Meta icon={Coins}>{d.recentBids.budget.replace("{amount}", f.money(bid.proposedBudget))}</Meta>
                                                <Meta icon={Timer}>
                                                    {d.recentBids.days.replace("{count}", f.nf.format(bid.estimatedDurationDays))}
                                                </Meta>
                                                <Meta icon={CalendarClock}>
                                                    {d.recentBids.submittedOn.replace("{date}", f.date(bid.submittedAt))}
                                                </Meta>
                                                {bid.auction && (
                                                    <>
                                                        <StatusBadge
                                                            status={bid.auction.status}
                                                            label={t.adminOps.status.auction[bid.auction.status]}
                                                        />
                                                        <Meta icon={CalendarCheck}>
                                                            {d.recentBids.auctionDeadline.replace("{date}", f.date(bid.auction.deadline))}
                                                        </Meta>
                                                    </>
                                                )}
                                            </ListRow>
                                        )
                                    })}
                                </ul>
                            )}
                        </Panel>

                        {/* Recent projects */}
                        <Panel>
                            <PanelHead
                                icon={FolderKanban}
                                title={d.recentProjects.title}
                                count={recentProjects.length}
                                href={DASH_ROUTES.contractorProjects}
                            />
                            {recentProjects.length === 0 ? (
                                <EmptyNote icon={Inbox} text={d.recentProjects.empty} />
                            ) : (
                                <ul className="mt-3 divide-y divide-(--line)">
                                    {recentProjects.slice(0, MAX_ROWS).map((pr) => {
                                        const end = new Date(pr.plannedEndDate).getTime()
                                        const open = OPEN_PROJECT.includes(pr.status)
                                        const overdue = open && Number.isFinite(end) && end < now
                                        const soon = open && soonChip(end, 7)
                                        const label = c.progress.replace("{percent}", f.nf.format(pr.progressPercentage))
                                        const issue = pr.issue && pr.issue._id ? pr.issue : null
                                        const deptName = pr.department?.name

                                        return (
                                            <ListRow
                                                key={pr._id}
                                                href={DASH_ROUTES.contractorProject(pr._id)}
                                                icon={(issue && categoryIcon(issue.category)) || FolderKanban}
                                                title={issue?.title ?? c.unknown}
                                                badges={
                                                    <>
                                                        <StatusBadge status={pr.status} label={projectLabels[pr.status] ?? pr.status} />
                                                        {(overdue || soon) && (
                                                            <span className="chip rounded-full px-2.5 py-0.5 text-xs font-medium" style={chipStyle.danger}>
                                                                {overdue ? c.overdue : c.endsSoon}
                                                            </span>
                                                        )}
                                                    </>
                                                }
                                                footer={
                                                    <>
                                                        <span className="mb-1 block text-xs text-(--muted)">{label}</span>
                                                        <ProgressBar percent={pr.progressPercentage} label={label} />
                                                    </>
                                                }
                                            >
                                                {deptName && (
                                                    <Meta icon={ClipboardCheck}>{d.recentProjects.department.replace("{name}", deptName)}</Meta>
                                                )}
                                                <span style={overdue || soon ? { color: "var(--warm)" } : undefined}>
                                                    <Meta icon={CalendarCheck}>{c.plannedEnd.replace("{date}", f.date(pr.plannedEndDate))}</Meta>
                                                </span>
                                            </ListRow>
                                        )
                                    })}
                                </ul>
                            )}
                        </Panel>
                    </div>
                </div>
            </MotionConfig>
        </AdminPageShell>
    )
}

export default ContractorDashboardView