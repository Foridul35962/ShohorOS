import { Suspense } from "react";
import { AdminPageShell } from "@/components/admin/AdminUi";
import { OfficerProjectsPageClient } from "@/components/officer/OfficerProjectsPageClient";

export default function OfficerProjectsPage() {
  return (
    <AdminPageShell>
      <Suspense
        fallback={
          <div className="flex flex-col gap-3" aria-busy="true">
            {[0, 1, 2, 3].map((n) => (
              <div key={`sk-${n}`} className="card h-24 animate-pulse" style={{ opacity: 1 - n * 0.2 }} />
            ))}
          </div>
        }
      >
        <OfficerProjectsPageClient />
      </Suspense>
    </AdminPageShell>
  );
}