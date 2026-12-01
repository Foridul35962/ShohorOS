"use client"

import React, { useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { MotionConfig } from "motion/react"
import {
  CalendarCheck,
  CalendarClock,
  CheckCheck,
  ClipboardCheck,
  FolderKanban,
  HardHat,
  Landmark,
  ListChecks,
  Loader,
  MapPin,
  RotateCcw,
  ShieldX,
  UserRound,
  Ban,
  Inbox,
} from "lucide-react"

import { officerDashboard } from "@/store/slice/dashboardSlice"
import { AppDispatch, RootState } from "@/store/store"
import { AdminPageShell, LoadState, Panel, StatusBadge, useFetch, useFmt } from "@/components/admin/AdminUi"
import { useI18n } from "@/lib/i18n/provider"
import { DASH_ROUTES } from "./dashboardRoutes"
import {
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

const MAX_ROWS = 8
const DAY_MS = 86_400_000
const OPEN = ["PLANNED", "IN_PROGRESS", "REVISION_REQUIRED", "INSPECTION_FAILED"]

const OfficerDashboardView = () => {
  const { t } = useI18n()
  const f = useFmt()
  const districtName = useDistrictName()
  const o = t.dashboard.officer
  const c = t.dashboard.common
  const dispatch = useDispatch<AppDispatch>()
  const { user } = useSelector((state: RootState) => state.auth)
  const { officer } = useSelector((state: RootState) => state.dashboard) // TODO: tomar store key thik koro
  const [now] = useState(() => Date.now())

  const isOfficer = user?.role?.toLowerCase() === "department-officer"
  const { loading, error, retry } = useFetch(() => dispatch(officerDashboard(null)).unwrap(), "officer")

  if (!isOfficer) return <DashboardLocked />

  if (!officer) {
    return (
      <AdminPageShell>
        <LoadState loading={loading} error={error} onRetry={retry} />
      </AdminPageShell>
    )
  }

  const { statistics: s, department, projects } = officer

  const stats: StatItem[] = [
    { icon: ListChecks, label: o.stats.total, value: s.totalProjects, tone: "accent" },
    { icon: CalendarClock, label: o.stats.planned, value: s.plannedProjects, tone: "muted" },
    { icon: Loader, label: o.stats.inProgress, value: s.inProgressProjects, tone: "accent" },
    { icon: ClipboardCheck, label: o.stats.workSubmitted, value: s.workSubmittedProjects, tone: "gold" },
    { icon: RotateCcw, label: o.stats.revisionRequired, value: s.revisionRequiredProjects, tone: "danger" },
    { icon: ShieldX, label: o.stats.inspectionFailed, value: s.inspectionFailedProjects, tone: "danger" },
    { icon: CheckCheck, label: o.stats.completed, value: s.completedProjects, tone: "gold" },
    { icon: Ban, label: o.stats.cancelled, value: s.cancelledProjects, tone: "muted" },
  ]

  // Projects waiting for an inspector come first
  const sorted = [...projects].sort(
    (a, b) => Number(b.status === "WORK_SUBMITTED") - Number(a.status === "WORK_SUBMITTED")
  )

  return (
    <AdminPageShell>
      <MotionConfig reducedMotion="user">
        <div className="space-y-8">
          <DashboardHeader
            title={o.title}
            subtitle={department.description || o.subtitle}
            chips={[
              { icon: Landmark, text: department.name },
              { icon: ClipboardCheck, text: o.code.replace("{code}", department.code) },
              { icon: MapPin, text: districtName(officer.district) },
            ]}
          />

          <StatGrid label={o.stats.label} items={stats} className="lg:grid-cols-4" />

          <Panel>
            <PanelHead icon={FolderKanban} title={o.projects.title} count={projects.length} href={DASH_ROUTES.officerProjects} />
            {sorted.length === 0 ? (
              <EmptyNote icon={Inbox} text={o.projects.empty} />
            ) : (
              <ul className="mt-3 divide-y divide-(--line)">
                {sorted.slice(0, MAX_ROWS).map((p) => {
                  const progress = maxProgress(p.progressUpdates)
                  const end = p.plannedEndDate ? new Date(p.plannedEndDate).getTime() : NaN
                  const open = OPEN.includes(p.status)
                  const overdue = open && Number.isFinite(end) && end < now
                  const soon = open && Number.isFinite(end) && end >= now && end - now <= 7 * DAY_MS
                  const progressLabel = c.progress.replace("{percent}", f.nf.format(progress))

                  return (
                    <ListRow
                      key={p._id}
                      href={DASH_ROUTES.officerProject(p._id)}
                      icon={categoryIcon(p.issue.category) ?? FolderKanban}
                      title={p.issue.title}
                      badges={
                        <>
                          <StatusBadge status={p.status} label={t.adminOps.status.project[p.status]} />
                          {p.status === "WORK_SUBMITTED" && (
                            <span className="chip rounded-full px-2.5 py-0.5 text-xs font-medium" style={chipStyle.gold}>
                              {o.projects.needsInspector}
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
                          <span className="mb-1 block text-xs text-(--muted)">{progressLabel}</span>
                          <ProgressBar percent={progress} label={progressLabel} />
                        </>
                      }
                    >
                      <Meta icon={HardHat}>
                        {o.projects.contractor.replace("{name}", p.contractor?.name ?? c.unknown)}
                      </Meta>
                      <Meta icon={UserRound}>
                        {p.projectStaff ? o.projects.staff.replace("{name}", p.projectStaff.name) : o.projects.noStaff}
                      </Meta>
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

export default OfficerDashboardView