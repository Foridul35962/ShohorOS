"use client"

import React, { useState } from "react"
import Link from "next/link"
import { useDispatch, useSelector } from "react-redux"
import { MotionConfig } from "motion/react"
import {
  BadgeCheck,
  Building2,
  CalendarCheck,
  CalendarClock,
  CheckCheck,
  ClipboardCheck,
  ClipboardList,
  FolderKanban,
  HardHat,
  Hourglass,
  Inbox,
  Landmark,
  ListChecks,
  Loader,
  RotateCcw,
  ShieldCheck,
} from "lucide-react"

import { inspectorDashboard } from "@/store/slice/dashboardSlice"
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
  type StatItem,
} from "./DashboardUi"

const MAX_ROWS = 8
const DAY_MS = 86_400_000
const OPEN = ["PLANNED", "IN_PROGRESS", "REVISION_REQUIRED", "INSPECTION_FAILED"]

const InspectorDashboardView = () => {
  const { t } = useI18n()
  const f = useFmt()
  const d = t.dashboard.inspector
  const c = t.dashboard.common
  const dispatch = useDispatch<AppDispatch>()
  const { user } = useSelector((state: RootState) => state.auth)
  const { inspector } = useSelector((state: RootState) => state.dashboard) // TODO: tomar store key thik koro
  const [now] = useState(() => Date.now())

  const isInspector = user?.role?.toLowerCase() === "inspector"
  const { loading, error, retry } = useFetch(() => dispatch(inspectorDashboard(null)).unwrap(), "inspector")

  if (!isInspector) return <DashboardLocked />

  if (!inspector) {
    return (
      <AdminPageShell>
        <LoadState loading={loading} error={error} onRetry={retry} />
      </AdminPageShell>
    )
  }

  const { overview: o, recentProjects, recentReviews } = inspector
  const projectLabels = t.adminOps.status.project as Record<string, string>
  const resultLabels = t.adminOps.status.inspection as Record<string, string>

  const stats: StatItem[] = [
    { icon: ListChecks, label: d.stats.allocated, value: o.totalAllocatedProjects, tone: "accent" },
    { icon: ClipboardList, label: d.stats.records, value: o.totalInspectionRecords, tone: "muted" },
    { icon: Hourglass, label: d.stats.pending, value: o.pendingReviews, tone: "gold" },
    { icon: ClipboardCheck, label: d.stats.reviewed, value: o.reviewedProjects, tone: "accent" },
    { icon: BadgeCheck, label: d.stats.passed, value: o.passed, tone: "gold" },
    { icon: RotateCcw, label: d.stats.needsReinspection, value: o.needsReinspection, tone: "danger" },
  ]

  const projectStats: StatItem[] = [
    { icon: CalendarClock, label: d.projectStats.planned, value: o.planned, tone: "muted" },
    { icon: Loader, label: d.projectStats.inProgress, value: o.inProgress, tone: "accent" },
    { icon: ClipboardCheck, label: d.projectStats.workSubmitted, value: o.workSubmitted, tone: "gold" },
    { icon: RotateCcw, label: d.projectStats.revisionRequired, value: o.revisionRequired, tone: "danger" },
    { icon: CheckCheck, label: d.projectStats.completed, value: o.completed, tone: "gold" },
  ]

  const reviewedPercent = o.totalAllocatedProjects > 0 ? (o.reviewedProjects / o.totalAllocatedProjects) * 100 : 0
  const reviewedLabel = d.stats.reviewedOf
    .replace("{reviewed}", f.nf.format(o.reviewedProjects))
    .replace("{total}", f.nf.format(o.totalAllocatedProjects))

  const isPending = (p: (typeof recentProjects)[number]) => !p.latestInspection?.result

  // Projects waiting for the inspector's report come first
  const sorted = [...recentProjects].sort((a, b) => Number(isPending(b)) - Number(isPending(a)))
  const name = user?.name // TODO: tomar auth user er name field thik koro

  return (
    <AdminPageShell>
      <MotionConfig reducedMotion="user">
        <div className="space-y-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="font-display text-[clamp(1.9rem,4vw,3rem)] font-semibold leading-[1.1] text-(--ink)">
                {d.title}
              </h1>
              <p className="mt-2 max-w-xl wrap-break-words text-(--muted)">
                {name ? d.welcome.replace("{name}", name) : d.welcomeAnon}. {d.subtitle}
              </p>
            </div>
            <Link
              href={DASH_ROUTES.inspectorProjects}
              className="btn-primary focus-ring inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm"
            >
              <ShieldCheck size={16} aria-hidden />
              {d.myInspections}
            </Link>
          </div>

          <StatGrid label={d.stats.label} items={stats} className="lg:grid-cols-3" />

          {o.totalAllocatedProjects > 0 && (
            <div className="card p-4">
              <div className="mb-2 flex items-center justify-between gap-2 text-sm">
                <span className="text-(--muted)">{reviewedLabel}</span>
                <span className="font-medium text-(--ink)">{f.nf.format(Math.round(reviewedPercent))}%</span>
              </div>
              <ProgressBar percent={reviewedPercent} label={reviewedLabel} color="var(--ok)" />
            </div>
          )}

          <StatGrid label={d.projectStats.label} items={projectStats} className="lg:grid-cols-5" />

          <Panel>
            <PanelHead
              icon={FolderKanban}
              title={d.projects.title}
              count={recentProjects.length}
              href={DASH_ROUTES.inspectorProjects}
            />
            {sorted.length === 0 ? (
              <EmptyNote icon={Inbox} text={d.projects.empty} />
            ) : (
              <ul className="mt-3 divide-y divide-(--line)">
                {sorted.slice(0, MAX_ROWS).map((p) => {
                  const issue = p.issue && p.issue._id ? p.issue : null
                  const end = p.plannedEndDate ? new Date(p.plannedEndDate).getTime() : NaN
                  const open = OPEN.includes(p.status)
                  const overdue = open && Number.isFinite(end) && end < now
                  const soon = open && Number.isFinite(end) && end >= now && end - now <= 7 * DAY_MS
                  const result = p.latestInspection?.result ?? null
                  const label = c.progress.replace("{percent}", f.nf.format(p.progressPercentage))

                  return (
                    <ListRow
                      key={p._id}
                      href={DASH_ROUTES.inspectorProject(p._id)}
                      icon={(issue && categoryIcon(issue.category)) || FolderKanban}
                      title={issue?.title ?? c.unknown}
                      badges={
                        <>
                          <StatusBadge status={p.status} label={projectLabels[p.status] ?? p.status} />
                          {result ? (
                            <StatusBadge status={result} label={resultLabels[result] ?? result} />
                          ) : (
                            <span className="chip rounded-full px-2.5 py-0.5 text-xs font-medium" style={chipStyle.gold}>
                              {d.projects.reportPending}
                            </span>
                          )}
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
                          <ProgressBar percent={p.progressPercentage} label={label} />
                        </>
                      }
                    >
                      {p.department?.name && (
                        <Meta icon={Landmark}>{d.projects.department.replace("{name}", p.department.name)}</Meta>
                      )}
                      {p.contractor?.name && (
                        <Meta icon={HardHat}>{d.projects.contractor.replace("{name}", p.contractor.name)}</Meta>
                      )}
                      {p.company?.companyName && (
                        <Meta icon={Building2}>{d.projects.company.replace("{name}", p.company.companyName)}</Meta>
                      )}
                      <Meta icon={ClipboardList}>
                        {d.projects.inspections.replace("{count}", f.nf.format(p.totalInspections))}
                      </Meta>
                      {p.latestInspection?.createdAt && (
                        <Meta icon={CalendarClock}>
                          {d.projects.allocatedOn.replace("{date}", f.date(p.latestInspection.createdAt))}
                        </Meta>
                      )}
                      {p.plannedEndDate && (
                        <span style={overdue || soon ? { color: "var(--warm)" } : undefined}>
                          <Meta icon={CalendarCheck}>{c.plannedEnd.replace("{date}", f.date(p.plannedEndDate))}</Meta>
                        </span>
                      )}
                    </ListRow>
                  )
                })}
              </ul>
            )}
          </Panel>

          <Panel>
            <PanelHead icon={ShieldCheck} title={d.reviews.title} count={recentReviews.length} />
            {recentReviews.length === 0 ? (
              <EmptyNote icon={Inbox} text={d.reviews.empty} />
            ) : (
              <ul className="mt-3 divide-y divide-(--line)">
                {recentReviews.slice(0, MAX_ROWS).map((r, idx) => {
                  const issue = r.issue && r.issue._id ? r.issue : null
                  return (
                    <ListRow
                      key={idx}
                      icon={(issue && categoryIcon(issue.category)) || ShieldCheck}
                      title={issue?.title ?? c.unknown}
                      badges={<StatusBadge status={r.result} label={resultLabels[r.result] ?? r.result} />}
                    >
                      {r.contractor?.name && (
                        <Meta icon={HardHat}>{d.reviews.contractor.replace("{name}", r.contractor.name)}</Meta>
                      )}
                      <Meta icon={CalendarClock}>{d.reviews.reviewedOn.replace("{date}", f.date(r.reviewedAt))}</Meta>
                      <Meta icon={FolderKanban}>
                        {d.reviews.project.replace("{status}", projectLabels[r.projectStatus] ?? r.projectStatus)}
                      </Meta>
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

export default InspectorDashboardView