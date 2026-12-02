"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useDispatch } from "react-redux";
import { Camera, Loader2, UserRound } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { DialogShell } from "@/components/issues/ModerationDialogs";
import { FormAlert } from "@/components/auth/AuthShell";
import { getErrorMessage } from "@/lib/auth-rules";
import { changeProfilePic } from "@/store/slice/authSlice"; // TODO: tomar path thik koro
import type { AppDispatch } from "@/store/store"; // TODO: tomar path thik koro

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_MB = 3;
const FIELD = "profilePic"; // backend: upload.array("profilePic", 1)

interface ProfilePicDialogProps {
  currentUrl?: string;
  onClose: () => void;
}

export function ProfilePicDialog({ currentUrl, onClose }: ProfilePicDialogProps) {
  const { t } = useI18n();
  const dispatch = useDispatch<AppDispatch>();
  const inputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Dialog bondho hole preview URL memory theke chhere dao
  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  const handlePick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = ""; // same file abar select kora jabe
    if (!picked) return;

    if (!ACCEPTED_TYPES.includes(picked.type)) {
      setError(t.sidebar.profile.badType);
      return;
    }
    if (picked.size > MAX_MB * 1024 * 1024) {
      setError(t.sidebar.profile.tooBig);
      return;
    }

    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    const url = URL.createObjectURL(picked);
    previewRef.current = url;
    setPreview(url);
    setFile(picked);
    setError(null);
  };

  const handleSave = async () => {
    if (!file) {
      setError(t.sidebar.profile.noFile);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const formData = new FormData(); // Content-Type set korbe na
      formData.append(FIELD, file);
      await dispatch(changeProfilePic(formData)).unwrap();
      onClose(); // Redux user update hoye sidebar e notun pic dekhabe
    } catch (err) {
      setError(getErrorMessage(err, t.auth.errors.generic));
      setBusy(false);
    }
  };

  const shown = preview ?? currentUrl ?? null;

  return (
    <DialogShell
      icon={Camera}
      title={t.sidebar.profile.title}
      text={t.sidebar.profile.text}
      role="dialog"
      busy={busy}
      onClose={onClose}
    >
      <div className="mt-4 flex flex-col items-center gap-3">
        <span className="grid h-28 w-28 place-items-center overflow-hidden rounded-full bg-(--accent-soft) text-(--accent)">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={shown}
              alt={t.sidebar.profile.previewAlt}
              className="h-full w-full object-cover"
            />
          ) : (
            <UserRound size={40} strokeWidth={1.6} aria-hidden />
          )}
        </span>

        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_TYPES.join(",")}
          onChange={handlePick}
          className="hidden"
          tabIndex={-1}
          aria-hidden
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="btn-ghost focus-ring inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium"
        >
          <Camera size={16} strokeWidth={1.8} aria-hidden />
          {file ? t.sidebar.profile.chooseAnother : t.sidebar.profile.choose}
        </button>
      </div>

      <div className="mt-4">
        <FormAlert message={error ?? undefined} />
      </div>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
        <button
          type="button"
          onClick={handleSave}
          disabled={busy}
          aria-busy={busy}
          className="btn-primary focus-ring inline-flex items-center justify-center gap-2 rounded-full px-6 py-2.5 text-sm"
        >
          {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}
          {t.sidebar.profile.save}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="btn-ghost focus-ring rounded-full px-5 py-2.5 text-sm font-medium"
        >
          {t.sidebar.profile.cancel}
        </button>
      </div>
    </DialogShell>
  );
}