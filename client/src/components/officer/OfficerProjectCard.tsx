"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { CalendarDays, ChevronRight, Clock, FolderKanban, MapPin } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { StatusBadge, useFmt } from "@/components/admin/AdminUi";
import { ProgressBar, categoryIcon, chipStyle } from "@/components/dashboard/DashboardUi";
import type { DepartmentProject } from "@/types/officerTypes";

const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN_STATUSES: string[] = [
  "PLANNED",
  "IN_PROGRESS",
  "WORK_SUBMITTED",
  "INSPECTION_FAILED",
  "REVISION_REQUIRED",
];

type Deadline = "overdue" | "soon" | null;

function getDeadline(project: DepartmentProject, now: number): Deadline {
  if (!project.plannedEndDate || !OPEN_STATUSES.includes(project.status)) return null;
  const end = new Date(project.plannedEndDate).getTime();
  if (Number.isNaN(end)) return null;
  if (end < now) return "overdue";
  if (end - now <= 7 * DAY_MS) return "soon";
  return null;
}

function Thumb({ url, alt }: { url?: string; alt: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const show = !!url && url !== failedUrl;
  return (
    <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-(--accent-soft) text-(--accent) sm:h-20 sm:w-20">
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={alt}
          className="h-full w-full object-cover"
          loading="lazy"
          onError={() => setFailedUrl(url ?? null)}
        />
      ) : (
        <FolderKanban size={22} strokeWidth={1.8} aria-hidden />
      )}
    </span>
  );
}

interface OfficerProjectCardProps {
  project: DepartmentProject;
  index: number;
  now: number;
}

export function OfficerProjectCard({ project, index, now }: OfficerProjectCardProps) {
  const { t } = useI18n();
  const { nf, date } = useFmt();
  const { issue } = project;

  const CategoryIcon = categoryIcon(issue.category);
  const deadline = getDeadline(project, now);
  const place = [issue.address?.street, issue.address?.city].filter(Boolean).join(", ");
  const start = project.plannedStartDate ? date(project.plannedStartDate) : t.adminOps.common.notSet;
  const end = project.plannedEndDate ? date(project.plannedEndDate) : t.adminOps.common.notSet;

  return (
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut", delay: Math.min(index, 8) * 0.03 }}
    >
      <Link
        href={`/officer/project/${project._id}`}
        aria-label={`${t.officerProjects.card.open}: ${issue.title}`}
        className="card focus-ring flex items-center gap-4 p-4 transition-colors hover:border-(--accent) sm:p-5"
      >
        <Thumb
          url={issue.image?.[0]}
          alt={t.officerProjects.card.thumbAlt.replace("{title}", issue.title)}
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={project.status} label={t.adminOps.status.project[project.status]} />
            <span className="chip inline-flex items-center gap-1.5 text-xs">
              {CategoryIcon && <CategoryIcon size={14} strokeWidth={1.8} aria-hidden />}
              {t.issues.categories[issue.category]}
            </span>
            {deadline && (
              <span
                className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium"
                style={chipStyle.danger}
              >
                {deadline === "overdue" ? t.officerProjects.card.overdue : t.officerProjects.card.endsSoon}
              </span>
            )}
          </div>

          <h3 className="font-display mt-2 line-clamp-2 wrap-break-words text-base font-semibold text-(--ink)">
            {issue.title}
          </h3>

          <div className="mt-1.5 flex flex-col gap-1 text-sm text-(--muted) sm:flex-row sm:flex-wrap sm:gap-x-4">
            {place && (
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <MapPin size={14} strokeWidth={1.8} aria-hidden className="shrink-0" />
                <span className="wrap-break-words">{place}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays size={14} strokeWidth={1.8} aria-hidden className="shrink-0" />
              <span>{start} – {end}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock size={14} strokeWidth={1.8} aria-hidden className="shrink-0" />
              <span>{t.officerProjects.card.days.replace("{n}", nf.format(project.plannedDurationDays))}</span>
            </span>
          </div>

          <div className="mt-3">
            <ProgressBar
              percent={project.progressPercentage}
              label={t.officerProjects.card.progress}
            />
          </div>
        </div>

        <ChevronRight size={20} strokeWidth={1.8} aria-hidden className="shrink-0 text-(--muted)" />
      </Link>
    </motion.li>
  );
}