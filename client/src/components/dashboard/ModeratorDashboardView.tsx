"use client"

import React from "react"
import { useDispatch, useSelector } from "react-redux"
import { MotionConfig } from "motion/react"
import {
  BadgeCheck,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  HardHat,
  Inbox,
  ListChecks,
  Loader,
  Mail,
  MapPin,
  Phone,
  UserPlus,
  UserRound,
  XCircle,
} from "lucide-react"

import { moderatorDashboard } from "@/store/slice/dashboardSlice"
import { AppDispatch, RootState } from "@/store/store"
import { AdminPageShell, LoadState, Panel, StatusBadge, useFetch, useFmt } from "@/components/admin/AdminUi"
import { isProjectCategory } from "@/components/contractor/projectConfig"
import { useI18n } from "@/lib/i18n/provider"
import { DASH_ROUTES } from "./dashboardRoutes"
import {
  DashboardHeader,
  DashboardLocked,
  EmptyNote,
  ListRow,
  Meta,
  PanelHead,
  StatGrid,
  categoryIcon,
  chipStyle,
  useDistrictName,
  type StatItem,
} from "./DashboardUi"

const MAX_ROWS = 5

const ModeratorDashboardView = () => {
  const { t } = useI18n()
  const f = useFmt()
  const districtName = useDistrictName()
  const m = t.dashboard.moderator
  const c = t.dashboard.common
  const dispatch = useDispatch<AppDispatch>()
  const { user } = useSelector((state: RootState) => state.auth)
  const { moderator } = useSelector((state: RootState) => state.dashboard) // TODO: tomar store key thik koro

  const isModerator = user?.role?.toLowerCase() === "moderator"
  const { loading, error, retry } = useFetch(() => dispatch(moderatorDashboard(null)).unwrap(), "moderator")

  if (!isModerator) return <DashboardLocked />

  if (!moderator) {
    return (
      <AdminPageShell>
        <LoadState loading={loading} error={error} onRetry={retry} />
      </AdminPageShell>
    )
  }

  const { statistics: s, citizenRequests, contractorRequests, issues } = moderator

  const stats: StatItem[] = [
    { icon: UserPlus, label: m.stats.citizenRequests, value: s.totalCitizenRequests, tone: "accent" },
    { icon: HardHat, label: m.stats.contractorRequests, value: s.totalContractorRequests, tone: "accent" },
    { icon: ListChecks, label: m.stats.totalIssues, value: s.totalIssues, tone: "muted" },
    { icon: FilePlus2, label: m.stats.reported, value: s.reportedIssues, tone: "gold" },
    { icon: CheckCircle2, label: m.stats.approved, value: s.approvedIssues, tone: "accent" },
    { icon: XCircle, label: m.stats.rejected, value: s.rejectedIssues, tone: "danger" },
    { icon: Loader, label: m.stats.inProgress, value: s.inProgressIssues, tone: "accent" },
    { icon: BadgeCheck, label: m.stats.resolved, value: s.resolvedIssues, tone: "gold" },
  ]

  return (
    <AdminPageShell>
      <MotionConfig reducedMotion="user">
        <div className="space-y-8">
          <DashboardHeader
            title={m.title}
            subtitle={m.subtitle}
            chips={[{ icon: MapPin, text: districtName(moderator.district) }]}
          />

          <StatGrid label={m.stats.label} items={stats} className="lg:grid-cols-4" />

          <Panel>
            <PanelHead icon={ClipboardList} title={m.issues.title} count={issues.length} href={DASH_ROUTES.moderatorIssues} />
            {issues.length === 0 ? (
              <EmptyNote icon={Inbox} text={m.issues.empty} />
            ) : (
              <ul className="mt-3 divide-y divide-(--line)">
                {issues.slice(0, MAX_ROWS).map((issue) => (
                  <ListRow
                    key={issue._id}
                    href={DASH_ROUTES.moderatorIssue(issue._id)}
                    icon={categoryIcon(issue.category) ?? ClipboardList}
                    title={issue.title}
                    badges={
                      <>
                        <StatusBadge status={issue.status} label={t.issueDetail.status[issue.status]} />
                        {issue.priority && (
                          <span className="chip rounded-full px-2.5 py-0.5 text-xs font-medium" style={chipStyle.gold}>
                            {c.priority.replace("{n}", f.nf.format(issue.priority))}
                          </span>
                        )}
                      </>
                    }
                  >
                    <Meta icon={ClipboardList}>
                      {isProjectCategory(issue.category) ? t.issues.categories[issue.category] : issue.category}
                    </Meta>
                    <Meta icon={UserRound}>
                      {m.issues.reportedBy.replace("{name}", issue.reportedBy?.name ?? c.unknown)}
                    </Meta>
                    <Meta icon={CalendarClock}>{c.reportedOn.replace("{date}", f.date(issue.createdAt))}</Meta>
                  </ListRow>
                ))}
              </ul>
            )}
          </Panel>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel>
              <PanelHead
                icon={UserPlus}
                title={m.citizens.title}
                count={citizenRequests.length}
                href={DASH_ROUTES.moderatorCitizens}
              />
              {citizenRequests.length === 0 ? (
                <EmptyNote icon={Inbox} text={m.citizens.empty} />
              ) : (
                <ul className="mt-3 divide-y divide-(--line)">
                  {citizenRequests.slice(0, MAX_ROWS).map((r) => (
                    <ListRow key={r._id} icon={UserRound} title={r.name}>
                      <Meta icon={Mail}>
                        <span className="break-all">{r.email}</span>
                      </Meta>
                      <Meta icon={Phone}>{r.phoneNumber}</Meta>
                      <Meta icon={CalendarClock}>{c.requestedOn.replace("{date}", f.date(r.createdAt))}</Meta>
                    </ListRow>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel>
              <PanelHead
                icon={HardHat}
                title={m.contractors.title}
                count={contractorRequests.length}
                href={DASH_ROUTES.moderatorContractors}
              />
              {contractorRequests.length === 0 ? (
                <EmptyNote icon={Inbox} text={m.contractors.empty} />
              ) : (
                <ul className="mt-3 divide-y divide-(--line)">
                  {contractorRequests.slice(0, MAX_ROWS).map((r) => (
                    <ListRow key={r._id} icon={Building2} title={r.companyName}>
                      <Meta icon={ClipboardList}>{m.contractors.registration.replace("{no}", r.registrationNumber)}</Meta>
                      <Meta icon={UserRound}>{r.name}</Meta>
                      <Meta icon={Phone}>{r.phoneNumber}</Meta>
                      <Meta icon={MapPin}>{districtName(r.address.district)}</Meta>
                      <Meta icon={CalendarClock}>{c.requestedOn.replace("{date}", f.date(r.createdAt))}</Meta>
                    </ListRow>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      </MotionConfig>
    </AdminPageShell>
  )
}

export default ModeratorDashboardView