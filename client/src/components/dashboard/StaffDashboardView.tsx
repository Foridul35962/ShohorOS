"use client"

import React, { useState } from "react"
import Link from "next/link"
import { useDispatch, useSelector } from "react-redux"
import { MotionConfig } from "motion/react"
import {
  Ban,
  CalendarCheck,
  CalendarClock,
  CheckCheck,
  ClipboardCheck,
  FolderKanban,
  HardHat,
  Inbox,
  Landmark,
  ListChecks,
  Loader,
  RotateCcw,
  ShieldX,
} from "lucide-react"

import { staffDashboard } from "@/store/slice/dashboardSlice"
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

const StaffDashboardView = () => {
  const { t } = useI18n()
  const f = useFmt()
  const s = t.dashboard.staff
  const c = t.dashboard.common
  const dispatch = useDispatch<AppDispatch>()
  const { user } = useSelector((state: RootState) => state.auth)
  const { staff } = useSelector((state: RootState) => state.dashboard)
  const [now] = useState(() => Date.now())

  const isStaff = user?.role?.toLowerCase() === "project-staff"
  const { loading, error, retry } = useFetch(() => dispatch(staffDashboard(null)).unwrap(), "staff")

  if (!isStaff) return <DashboardLocked />

  if (!staff) {
    return (
      <AdminPageShell>
        <LoadState loading={loading} error={error} onRetry={retry} />
      </AdminPageShell>
    )
  }

  const { overview: o, recentProjects } = staff
  const projectLabels = t.adminOps.status.project as Record<string, string>

  const stats: StatItem[] = [
    { icon: ListChecks, label: s.stats.total, value: o.total, tone: "accent" },
    { icon: CalendarClock, label: s.stats.planned, value: o.planned, tone: "muted" },
    { icon: Loader, label: s.stats.inProgress, value: o.inProgress, tone: "accent" },
    { icon: ClipboardCheck, label: s.stats.workSubmitted, value: o.workSubmitted, tone: "gold" },
    { icon: ShieldX, label: s.stats.inspectionFailed, value: o.inspectionFailed, tone: "danger" },
    { icon: RotateCcw, label: s.stats.revisionRequired, value: o.revisionRequired, tone: "danger" },
    { icon: CheckCheck, label: s.stats.completed, value: o.completed, tone: "gold" },
    { icon: Ban, label: s.stats.cancelled, value: o.cancelled, tone: "muted" },
  ]

  const needsAction = (p: (typeof recentProjects)[number]) =>
    p.status === "REVISION_REQUIRED" ||
    p.status === "INSPECTION_FAILED" ||
    (p.status === "IN_PROGRESS" && p.progressPercentage >= 100)

  // Projects that need the staff's action come first
  const sorted = [...recentProjects].sort((a, b) => Number(needsAction(b)) - Number(needsAction(a)))

  const avg = Math.round(o.averageProgress)
  const name = user?.name

  return (
    <AdminPageShell>
      <MotionConfig reducedMotion="user">
        <div className="space-y-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="font-display text-[clamp(1.9rem,4vw,3rem)] font-semibold leading-[1.1] text-(--ink)">
                {s.title}
              </h1>
              <p className="mt-2 max-w-xl wrap-break-words text-(--muted)">
                {name ? s.welcome.replace("{name}", name) : s.welcomeAnon}. {s.subtitle}
              </p>
            </div>
            <Link
              href={DASH_ROUTES.staffProjects}
              className="btn-primary focus-ring inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm"
            >
              <FolderKanban size={16} aria-hidden />
              {s.myProjects}
            </Link>
          </div>

          <StatGrid label={s.stats.label} items={stats} className="lg:grid-cols-4" />

          {o.total > 0 && (
            <div className="card p-4">
              <div className="mb-2 flex items-center justify-between gap-2 text-sm">
                <span className="text-(--muted)">{s.stats.average}</span>
                <span className="font-medium text-(--ink)">
                  {c.progress.replace("{percent}", f.nf.format(avg))}
                </span>
              </div>
              <ProgressBar percent={avg} label={s.stats.average} />
            </div>
          )}

          <Panel>
            <PanelHead
              icon={FolderKanban}
              title={s.projects.title}
              count={recentProjects.length}
              href={DASH_ROUTES.staffProjects}
            />
            {sorted.length === 0 ? (
              <EmptyNote icon={Inbox} text={s.projects.empty} />
            ) : (
              <ul className="mt-3 divide-y divide-(--line)">
                {sorted.slice(0, MAX_ROWS).map((p) => {
                  const issue = p.issue && p.issue._id ? p.issue : null
                  const end = p.plannedEndDate ? new Date(p.plannedEndDate).getTime() : NaN
                  const open = OPEN.includes(p.status)
                  const overdue = open && Number.isFinite(end) && end < now
                  const soon = open && Number.isFinite(end) && end >= now && end - now <= 7 * DAY_MS
                  const label = c.progress.replace("{percent}", f.nf.format(p.progressPercentage))

                  return (
                    <ListRow
                      key={p._id}
                      href={DASH_ROUTES.staffProject(p._id)}
                      icon={(issue && categoryIcon(issue.category)) || FolderKanban}
                      title={issue?.title ?? c.unknown}
                      badges={
                        <>
                          <StatusBadge status={p.status} label={projectLabels[p.status] ?? p.status} />
                          {needsAction(p) && (
                            <span className="chip rounded-full px-2.5 py-0.5 text-xs font-medium" style={chipStyle.gold}>
                              {s.projects.needsAction}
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
                      {p.contractor?.name && (
                        <Meta icon={HardHat}>{s.projects.contractor.replace("{name}", p.contractor.name)}</Meta>
                      )}
                      {p.department?.name && (
                        <Meta icon={Landmark}>{s.projects.department.replace("{name}", p.department.name)}</Meta>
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
        </div>
      </MotionConfig>
    </AdminPageShell>
  )
}

export default StaffDashboardView