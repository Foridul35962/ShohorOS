"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { LogOut } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { getActiveHref, type SidebarItem } from "./sidebarConfig";

interface SidebarNavProps {
  items: SidebarItem[];
  onNavigate?: () => void;
  onLogout: () => void;
}

export function SidebarNav({ items, onNavigate, onLogout }: SidebarNavProps) {
  const { t } = useI18n();
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const activeHref = getActiveHref(items, pathname, params);

  return (
    <nav aria-label={t.sidebar.navLabel} className="flex flex-col gap-3">
      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.href === activeHref;
          return (
            <li key={`side-${item.key}`}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={`focus-ring flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-(--accent-soft) text-(--accent)"
                    : "text-(--muted) hover:bg-(--accent-soft) hover:text-(--ink)"
                }`}
              >
                <Icon size={18} strokeWidth={1.8} aria-hidden className="shrink-0" />
                <span className="min-w-0 wrap-break-words">{t.sidebar.links[item.key]}</span>
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="border-t border-(--line) pt-3">
        <button
          type="button"
          onClick={onLogout}
          className="focus-ring flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-medium transition-opacity hover:opacity-80"
          style={{ color: "var(--warm)" }}
        >
          <LogOut size={18} strokeWidth={1.8} aria-hidden className="shrink-0" />
          <span className="min-w-0 wrap-break-words">{t.sidebar.logout.button}</span>
        </button>
      </div>
    </nav>
  );
}