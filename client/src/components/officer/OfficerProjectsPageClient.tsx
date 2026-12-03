"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useDispatch, useSelector } from "react-redux";
import { MotionConfig } from "motion/react";
import { AlertCircle, FolderKanban } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { getErrorMessage } from "@/lib/auth-rules";
import { Pagination } from "@/components/admin/Pagination";
import { useFmt } from "@/components/admin/AdminUi";
import { DashboardLocked } from "@/components/dashboard/DashboardUi";
import { isProjectStatus } from "@/components/contractor/projectConfig";
import { getAllDepartmentProjects } from "@/store/slice/officerSlice";
import type { AppDispatch, RootState } from "@/store/store";
import { OfficerProjectCard } from "./OfficerProjectCard";
import { OfficerProjectFilters } from "./OfficerProjectFilters";

const BASE = "/officer/project";

function buildUrl(page: number, status?: string, search?: string): string {
  const q = new URLSearchParams();
  q.set("page", String(page));
  if (status) q.set("status", status);
  if (search) q.set("search", search);
  return `${BASE}?${q.toString()}`;
}

interface Loaded {
  token: string;
  failed: boolean;
  error: unknown;
}

function OfficerProjectsView() {
  const { t } = useI18n();
  const { nf } = useFmt();
  const router = useRouter();
  const params = useSearchParams();
  const dispatch = useDispatch<AppDispatch>();
  const allProject = useSelector((s: RootState) => s.officer).allProject;

  // URL theke filter (type guard diye)
  const rawPage = Number(params.get("page"));
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const rawStatus = params.get("status");
  const status = rawStatus && isProjectStatus(rawStatus) ? rawStatus : undefined;
  const search = (params.get("search") ?? "").trim().slice(0, 100);
  const hasFilters = !!status || !!search;

  const canonical = buildUrl(page, status, search);
  const [now] = useState(() => Date.now());
  const [tick, setTick] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const token = `${page}|${status ?? ""}|${search}#${tick}`;

  // ?page=1 na thakle ba URL ulta-palta hole thik kore dao
  useEffect(() => {
    if (`${BASE}?${params.toString()}` !== canonical) router.replace(canonical);
  }, [params, canonical, router]);

  // Fetch: cache nai
  useEffect(() => {
    let ignore = false;
    const request = dispatch(
      getAllDepartmentProjects({
        page,
        ...(status ? { status } : {}),
        ...(search ? { search } : {}),
      }),
    );
    request
      .unwrap()
      .then(() => {
        if (!ignore) setLoaded({ token, failed: false, error: null });
      })
      .catch((error: unknown) => {
        if (!ignore) setLoaded({ token, failed: true, error });
      });
    return () => {
      ignore = true;
      request.abort();
    };
  }, [dispatch, page, status, search, token]);

  const ready = loaded?.token === token ? loaded : null;
  const data = ready && !ready.failed ? allProject : null;

  // page > totalPages hole last page e pathao
  useEffect(() => {
    if (data && data.pagination.totalPages > 0 && page > data.pagination.totalPages) {
      router.replace(buildUrl(data.pagination.totalPages, status, search));
    }
  }, [data, page, status, search, router]);

  // Page change hole upore scroll
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [page]);

  const handleApply = (next: { status?: string; search: string }) => {
    const url = buildUrl(1, next.status, next.search);
    if (url === canonical) setTick((n) => n + 1);
    else router.push(url);
  };

  let body: ReactNode;
  if (!ready) {
    body = (
      <div aria-busy="true" className="flex flex-col gap-3">
        {[0, 1, 2, 3, 4].map((n) => (
          <div
            key={`sk-${n}`}
            className="card h-24 animate-pulse"
            style={{ opacity: 1 - n * 0.16 }}
          />
        ))}
      </div>
    );
  } else if (ready.failed) {
    body = (
      <div role="alert" className="card mx-auto flex max-w-md flex-col items-center p-8 text-center">
        <span
          className="grid h-16 w-16 place-items-center rounded-full"
          style={{
            background: "color-mix(in oklab, var(--warm) 12%, transparent)",
            color: "var(--warm)",
          }}
        >
          <AlertCircle size={28} strokeWidth={1.8} aria-hidden />
        </span>
        <h2 className="font-display mt-4 text-lg font-semibold text-(--ink)">
          {t.officerProjects.error.title}
        </h2>
        <p className="mt-1 wrap-break-words text-sm text-(--muted)">
          {getErrorMessage(ready.error, t.auth.errors.generic)}
        </p>
        <button
          type="button"
          onClick={() => setTick((n) => n + 1)}
          className="btn-primary focus-ring mt-5 rounded-full px-6 py-2.5 text-sm"
        >
          {t.officerProjects.error.retry}
        </button>
      </div>
    );
  } else if (!data || data.projects.length === 0) {
    body = (
      <div className="card mx-auto flex max-w-md flex-col items-center p-8 text-center">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-(--accent-soft) text-(--accent)">
          <FolderKanban size={28} strokeWidth={1.8} aria-hidden />
        </span>
        <h2 className="font-display mt-4 text-lg font-semibold text-(--ink)">
          {hasFilters ? t.officerProjects.empty.filteredTitle : t.officerProjects.empty.title}
        </h2>
        <p className="mt-1 text-sm text-(--muted)">
          {hasFilters ? t.officerProjects.empty.filteredText : t.officerProjects.empty.text}
        </p>
      </div>
    );
  } else {
    const { projects, pagination } = data;
    const limit = pagination.limit > 0 ? pagination.limit : projects.length;
    const from = (pagination.currentPage - 1) * limit + 1;
    const to = from + projects.length - 1;
    body = (
      <>
        <ul className="flex flex-col gap-3">
          {projects.map((p, i) => (
            <OfficerProjectCard key={`proj-${p._id}`} project={p} index={i} now={now} />
          ))}
        </ul>
        <p className="mt-5 text-center text-sm text-(--muted)" role="status">
          {t.officerProjects.showing
            .replace("{from}", nf.format(from))
            .replace("{to}", nf.format(to))
            .replace("{total}", nf.format(pagination.totalProjects))}
        </p>
        <div className="mt-3">
          <Pagination
            page={pagination.currentPage}
            totalPages={pagination.totalPages}
            onPage={(n) => router.push(buildUrl(n, status, search))}
            labels={t.officerProjects.pagination}
          />
        </div>
      </>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <header className="mb-8">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-[clamp(1.9rem,4vw,3rem)] font-semibold leading-[1.1] text-(--ink)">
            {t.officerProjects.title}
          </h1>
          {data && (
            <span className="chip text-sm">
              {t.officerProjects.count.replace("{n}", nf.format(data.pagination.totalProjects))}
            </span>
          )}
        </div>
        <p className="mt-2 max-w-xl text-(--muted)">{t.officerProjects.subtitle}</p>
      </header>

      <div className="mb-6">
        <OfficerProjectFilters
          key={`${status ?? ""}|${search}`}
          status={status}
          search={search}
          busy={!ready}
          onApply={handleApply}
          onClear={() => router.push(buildUrl(1))}
        />
      </div>

      {body}
    </MotionConfig>
  );
}

export function OfficerProjectsPageClient() {
  const user = useSelector((s: RootState) => s.auth).user;
  if (!user) return null;
  if (user.role?.toLowerCase() !== "department-officer") return <DashboardLocked />;
  return <OfficerProjectsView />;
}