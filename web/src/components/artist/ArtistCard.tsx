import { ArrowUpRight, MapPin } from "lucide-react";
import Link from "next/link";
import { Rating } from "@/components/ui";
import { mediaUrl } from "@/lib/api";
import { fallbackPhoto } from "@/lib/catalog";
import { inr } from "@/lib/format";
import type { ArtistCard as Card } from "@/lib/types";
import { SaveButton } from "./SaveButton";

/**
 * Artist card as a print taped into the notebook: an ink-printed photo inside a cream border,
 * a typewriter price and a rubber "Verified" stamp. Featured artists (set by admin) get a red
 * border and a red "Featured" stamp. The photo regains some colour on hover.
 */
export function ArtistCard({ artist, query = "", priority = false }: { artist: Card; query?: string; priority?: boolean }) {
  const photo = mediaUrl(artist.photo) || fallbackPhoto(artist.category);
  const featured = artist.is_featured;
  return (
    <article className={`card-pop tape group relative flex flex-col p-2.5 ${featured ? "card-featured" : "card"}`}>
      <div className="halftone relative aspect-[4/3] overflow-hidden rounded-[3px] bg-paper">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo} alt={artist.photo ? artist.stage_name : ""} loading={priority ? "eager" : "lazy"} className="print zoom-img h-full w-full object-cover" />
        {featured && <span className="badge-featured absolute left-3 top-3 z-10">Featured</span>}
        <div className="absolute right-3 top-3 z-10">
          <SaveButton artist={artist} />
        </div>
      </div>
      <div className="flex flex-1 flex-col px-2.5 pb-2 pt-4">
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
        <div className="mt-5 flex items-end justify-between gap-3 border-t border-dashed border-ink/30 pt-4">
          <div>
            <span className="stamp">Verified</span>
            {artist.starting_price && (
              <p className="mt-2 text-[13px] text-muted">From <span className="price text-base text-ink">{inr(artist.starting_price)}</span></p>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink">
            View profile <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
          </span>
        </div>
      </div>
    </article>
  );
}
