"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDispatch } from "react-redux";
import { Loader2, LogOut } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { DialogShell } from "@/components/issues/ModerationDialogs";
import { FormAlert } from "@/components/auth/AuthShell";
import { getErrorMessage } from "@/lib/auth-rules";
import { logout } from "@/store/slice/authSlice"; // TODO: tomar path thik koro
import type { AppDispatch } from "@/store/store"; // TODO: tomar path thik koro

export function LogoutDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const handleLogout = async () => {
    setBusy(true);
    setServerError(null);
    try {
      await dispatch(logout(null)).unwrap();
      router.replace("/login"); // busy true thakbe, page change hobe
    } catch (error) {
      setServerError(getErrorMessage(error, t.auth.errors.generic));
      setBusy(false);
    }
  };

  return (
    <DialogShell
      icon={LogOut}
      danger
      title={t.sidebar.logout.title}
      text={t.sidebar.logout.text}
      role="alertdialog"
      busy={busy}
      onClose={onClose}
    >
      <FormAlert message={serverError ?? undefined} />
      <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
        <button
          type="button"
          onClick={handleLogout}
          disabled={busy}
          aria-busy={busy}
          className="focus-ring inline-flex items-center justify-center gap-2 rounded-full px-6 py-2.5 text-sm font-medium disabled:opacity-60"
          style={{ background: "var(--warm)", color: "var(--bg)" }}
        >
          {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}
          {t.sidebar.logout.confirm}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="btn-ghost focus-ring rounded-full px-5 py-2.5 text-sm font-medium"
        >
          {t.sidebar.logout.cancel}
        </button>
      </div>
    </DialogShell>
  );
}