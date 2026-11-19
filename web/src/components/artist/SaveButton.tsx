"use client";

import { Bookmark } from "lucide-react";
import { type SavedArtist, useSaved } from "@/lib/saved";

export function SaveButton({ artist, variant = "overlay" }: { artist: SavedArtist; variant?: "overlay" | "inline" }) {
  const { isSaved, toggle } = useSaved();
  const saved = isSaved(artist.slug);
  const label = saved ? `Remove ${artist.stage_name} from saved` : `Save ${artist.stage_name}`;
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={label}
      title={saved ? "Saved on this device" : "Save to your shortlist"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(artist);
      }}
      className={
        variant === "overlay"
          ? "flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-ink shadow-sm backdrop-blur transition hover:bg-white"
          : "btn-secondary btn-sm"
      }
    >
      <Bookmark className="h-4 w-4" strokeWidth={1.8} fill={saved ? "currentColor" : "none"} />
      {variant === "inline" && (saved ? "Saved" : "Save")}
    </button>
  );
}
