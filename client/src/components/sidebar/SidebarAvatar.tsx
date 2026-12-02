"use client";

import { useState } from "react";
import { Camera, UserRound } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";

interface SidebarAvatarProps {
  url?: string;
  name?: string;
  onClick: () => void;
}

export function SidebarAvatar({ url, name, onClick }: SidebarAvatarProps) {
  const { t } = useI18n();
  // Image load fail korle fallback icon dekhabe
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = !!url && url !== failedUrl;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t.sidebar.profile.change}
      aria-haspopup="dialog"
      className="focus-ring relative h-11 w-11 shrink-0 rounded-full"
    >
      <span className="grid h-full w-full place-items-center overflow-hidden rounded-full bg-(--accent-soft) text-(--accent)">
        {showImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={t.sidebar.profile.alt.replace("{name}", name ?? "")}
            className="h-full w-full object-cover"
            onError={() => setFailedUrl(url ?? null)}
          />
        ) : (
          <UserRound size={20} strokeWidth={1.8} aria-hidden />
        )}
      </span>
      <span
        aria-hidden
        className="absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full border-2 border-(--surface) bg-(--accent) text-(--accent-ink)"
      >
        <Camera size={10} strokeWidth={2} />
      </span>
    </button>
  );
}