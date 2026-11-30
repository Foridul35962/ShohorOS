"use client"

import React from "react"
import Link from "next/link"
import { ChevronRight, Lock, type LucideIcon } from "lucide-react"

import { AdminPageShell, DANGER, GOLD, SectionHead, useFmt } from "@/components/admin/AdminUi"
import { isProjectCategory } from "@/components/contractor/projectConfig"
import { CATEGORY_ICONS } from "@/components/issues/issueConfig"
import { DISTRICTS } from "@/lib/districts"
import { useI18n } from "@/lib/i18n/provider"

export type Tone = "accent" | "muted" | "gold" | "danger"

export const TONE: Record<Tone, React.CSSProperties> = {
  accent: { background: "var(--accent-soft)", color: "var(--accent)" },
  muted: { background: "color-mix(in oklab, var(--muted) 14%, transparent)", color: "var(--muted)" },
  gold: GOLD,
  danger: DANGER,
}

export const useDistrictName = () => {
  const { locale } = useI18n()
  return (value: string) =>
    locale === "bn" ? (DISTRICTS.find((d) => d.value === value)?.bn ?? value) : value
}

// Category from the API may be a plain string, so check it before using the icon
export const categoryIcon = (c: string): LucideIcon | null => (isProjectCategory(c) ? CATEGORY_ICONS[c] : null)

export const maxProgress = (updates: { progressPercentage: number }[]) =>
  updates.reduce((max, u) => Math.max(max, u.progressPercentage), 0)

/* ---------------------------------- states --------------------------------- */

export const DashboardLocked = () => {
  const { t } = useI18n()
  return (
    <AdminPageShell>
      <div className="card mx-auto flex max-w-md flex-col items-center p-8 text-center">
        <div className="mb-4 grid h-16 w-16 place-items-center rounded-full bg-(--accent-soft) text-(--accent)">
          <Lock size={26} strokeWidth={1.8} aria-hidden />
        </div>
        <p className="font-display text-lg font-semibold text-(--ink)">{t.dashboard.common.locked.title}</p>
        <p className="mt-1 text-sm text-(--muted)">{t.dashboard.common.locked.text}</p>
      </div>
    </AdminPageShell>
  )
}

export const EmptyNote = ({ icon: Icon, text }: { icon: LucideIcon; text: string }) => (
  <div className="mt-4 flex flex-col items-center rounded-2xl border border-dashed border-(--line) p-6 text-center">
    <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-(--accent-soft) text-(--accent)">
      <Icon size={22} strokeWidth={1.8} aria-hidden />
    </span>
    <p className="text-sm text-(--muted)">{text}</p>
  </div>
)

/* --------------------------------- header --------------------------------- */

export const DashboardHeader = ({
  title,
  subtitle,
  chips,
}: {
  title: string
  subtitle: string
  chips?: { icon: LucideIcon; text: string }[]
}) => (
  <div className="min-w-0">
    <h1 className="font-display text-[clamp(1.9rem,4vw,3rem)] font-semibold leading-[1.1] text-(--ink)">{title}</h1>
    <p className="mt-2 max-w-xl text-(--muted)">{subtitle}</p>
    {chips && chips.length > 0 && (
      <ul className="mt-4 flex flex-wrap gap-2">
        {chips.map((c) => (
          <li
            key={c.text}
            className="chip inline-flex max-w-full items-center gap-1.5 rounded-full bg-(--accent-soft) px-3 py-1 text-sm font-medium text-(--accent)"
          >
            <c.icon size={14} aria-hidden className="shrink-0" />
            <span className="wrap-break-words">{c.text}</span>
          </li>
        ))}
      </ul>
    )}
  </div>
)

/* ---------------------------------- stats --------------------------------- */

export interface StatItem {
  icon: LucideIcon
  label: string
  value: number
  tone: Tone
}

export const StatGrid = ({ label, items, className }: { label: string; items: StatItem[]; className: string }) => {
  const f = useFmt()
  return (
    <section aria-label={label}>
      <ul className={`grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 ${className}`}>
        {items.map((s) => (
          <li key={s.label} className="card flex items-center gap-3 p-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl" style={TONE[s.tone]}>
              <s.icon size={20} strokeWidth={1.8} aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="font-display text-2xl font-semibold leading-none tabular-nums text-(--ink)">
                {f.nf.format(s.value)}
              </p>
              <p className="mt-1 wrap-break-words text-sm text-(--muted)">{s.label}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* --------------------------------- bars ----------------------------------- */

export const ProgressBar = ({ percent, label, color = "var(--accent)" }: { percent: number; label: string; color?: string }) => (
  <div
    className="h-2 overflow-hidden rounded-full bg-(--line)"
    role="progressbar"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.round(percent)}
  >
    <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, percent))}%`, background: color }} />
  </div>
)

export const BarList = ({ items }: { items: { key: string; label: string; value: number }[] }) => {
  const f = useFmt()
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <ul className="mt-4 space-y-3">
      {items.map((i) => (
        <li key={i.key}>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 wrap-break-words text-(--ink)">{i.label}</span>
            <span className="font-medium tabular-nums text-(--ink)">{f.nf.format(i.value)}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-(--line)" aria-hidden>
            <div className="h-full rounded-full" style={{ width: `${(i.value / max) * 100}%`, background: "var(--accent)" }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

/* --------------------------------- lists ---------------------------------- */

export const PanelHead = ({
  icon,
  title,
  count,
  href,
}: {
  icon: LucideIcon
  title: string
  count?: number
  href?: string
}) => {
  const { t } = useI18n()
  const f = useFmt()
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <SectionHead icon={icon} title={title} />
        {count !== undefined && (
          <span className="chip rounded-full bg-(--accent-soft) px-2.5 py-0.5 text-xs font-medium text-(--accent)">
            {f.nf.format(count)}
          </span>
        )}
      </div>
      {href && (
        <Link href={href} className="focus-ring rounded-full px-3 py-1.5 text-sm font-medium text-(--accent) hover:underline">
          {t.dashboard.common.viewAll}
        </Link>
      )}
    </div>
  )
}

export const Meta = ({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) => (
  <span className="inline-flex min-w-0 items-center gap-1.5">
    <Icon size={13} aria-hidden className="shrink-0" />
    <span className="wrap-break-words">{children}</span>
  </span>
)

// A row inside a Panel. With `href` it is a link, without it a plain row.
export const ListRow = ({
  href,
  icon: Icon,
  title,
  badges,
  children,
  footer,
}: {
  href?: string
  icon: LucideIcon
  title: string
  badges?: React.ReactNode
  children?: React.ReactNode
  footer?: React.ReactNode
}) => {
  const inner = (
    <>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-(--accent-soft) text-(--accent)">
        <Icon size={18} strokeWidth={1.8} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-display wrap-break-words text-sm font-semibold text-(--ink)">{title}</span>
          {badges}
        </span>
        {children && <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-(--muted)">{children}</span>}
        {footer && <span className="mt-2 block">{footer}</span>}
      </span>
      {href && <ChevronRight size={16} className="mt-2 shrink-0 text-(--muted) rtl:rotate-180" aria-hidden />}
    </>
  )
  const cls = "-mx-2 flex items-start gap-3 rounded-2xl px-2 py-3"
  return (
    <li>
      {href ? (
        <Link href={href} className={`${cls} focus-ring transition-colors hover:bg-(--accent-soft)`}>
          {inner}
        </Link>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </li>
  )
}

export const chipStyle = { gold: GOLD, danger: DANGER } as const