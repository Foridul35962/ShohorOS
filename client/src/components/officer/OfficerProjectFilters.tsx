"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Search } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { SelectField, TextField } from "@/components/auth/fields";
import { PROJECT_STATUSES, isProjectStatus } from "@/components/contractor/projectConfig";

interface OfficerProjectFiltersProps {
  status?: string;
  search: string;
  busy: boolean;
  onApply: (next: { status?: string; search: string }) => void;
  onClear: () => void;
}

// Parent `key` diye reset kore, tai draft state ei props theke shuru hoy
export function OfficerProjectFilters({
  status,
  search,
  busy,
  onApply,
  onClear,
}: OfficerProjectFiltersProps) {
  const { t } = useI18n();
  const [draftStatus, setDraftStatus] = useState(status ?? "");
  const [draftSearch, setDraftSearch] = useState(search);
  const hasFilters = !!status || !!search;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onApply({
      status: isProjectStatus(draftStatus) ? draftStatus : undefined,
      search: draftSearch.trim(),
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      role="search"
      aria-label={t.officerProjects.filters.label}
      noValidate
      autoComplete="off"
      className="card p-4 sm:p-5"
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <TextField
          label={t.officerProjects.filters.search}
          icon={Search}
          value={draftSearch}
          onChange={(e) => setDraftSearch(e.target.value)}
          placeholder={t.officerProjects.filters.searchPlaceholder}
          maxLength={100}
        />
        <SelectField
          label={t.officerProjects.filters.status}
          value={draftStatus}
          onChange={(e) => setDraftStatus(e.target.value)}
        >
          <option value="">{t.officerProjects.filters.allStatuses}</option>
          {PROJECT_STATUSES.map((s) => (
            <option key={`status-${s}`} value={s}>
              {t.adminOps.status.project[s]}
            </option>
          ))}
        </SelectField>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
        <button
          type="submit"
          disabled={busy}
          aria-busy={busy}
          className="btn-primary focus-ring inline-flex items-center justify-center gap-2 rounded-full px-6 py-2.5 text-sm"
        >
          {busy ? (
            <Loader2 size={16} className="animate-spin" aria-hidden />
          ) : (
            <Search size={16} strokeWidth={1.8} aria-hidden />
          )}
          {t.officerProjects.filters.apply}
        </button>
        {hasFilters && (
          <button
            type="button"
            onClick={onClear}
            className="btn-ghost focus-ring rounded-full px-5 py-2.5 text-sm font-medium"
          >
            {t.officerProjects.filters.clear}
          </button>
        )}
      </div>
    </form>
  );
}