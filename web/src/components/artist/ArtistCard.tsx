import { ArrowUpRight, BadgeCheck, MapPin } from "lucide-react";
import Link from "next/link";
import { Rating } from "@/components/ui";
import { mediaUrl } from "@/lib/api";
import { fallbackPhoto } from "@/lib/catalog";
import { inr } from "@/lib/format";
import type { ArtistCard as Card } from "@/lib/types";
import { SaveButton } from "./SaveButton";

/**
 * Photography-first artist card. Regular cards are white with a grey border.
 * Featured artists (set by admin) get the restrained champagne-gold treatment.
 */
export function ArtistCard({ artist, query = "", priority = false }: { artist: Card; query?: string; priority?: boolean }) {
  const photo = mediaUrl(artist.photo) || fallbackPhoto(artist.category);
  const featured = artist.is_featured;
  return (
    <article className={`card-pop group relative flex flex-col overflow-hidden ${featured ? "card-featured" : "card"}`}>
      <div className="relative aspect-[4/3] overflow-hidden bg-paper">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo} alt={artist.photo ? artist.stage_name : ""} loading={priority ? "eager" : "lazy"} className="zoom-img h-full w-full object-cover" />
        <div className="absolute left-3 top-3 flex gap-2">
          {featured && <span className="badge-featured">Featured</span>}
        </div>
        <div className="absolute right-3 top-3 z-10">
          <SaveButton artist={artist} />
        </div>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="h3 leading-snug">
            <Link href={`/artists/${artist.slug}${query}`} className="after:absolute after:inset-0">{artist.stage_name}</Link>
          </h3>
          <Rating value={Number(artist.rating_avg)} count={artist.rating_count} className="shrink-0 pt-0.5" />
        </div>
        <p className="mt-1 text-sm text-charcoal">{artist.category_label}</p>
        <p className="mt-2 flex items-center gap-1.5 text-[13px] text-muted">
          <MapPin className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />
          {artist.base_city}, {artist.district}
        </p>
        <div className="mt-5 flex items-end justify-between gap-3 border-t border-line pt-4">
          <div>
            <p className="flex items-center gap-1 text-[12px] font-medium text-ink">
              <BadgeCheck className={`h-4 w-4 ${featured ? "text-gold" : ""}`} strokeWidth={1.8} aria-hidden /> Verified
            </p>
            {artist.starting_price && (
              <p className="mt-1 text-[13px] text-muted">From <span className="price text-base text-ink">{inr(artist.starting_price)}</span></p>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink">
            View profile <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
          </span>
        </div>
      </div>
    </article>
  );
}
