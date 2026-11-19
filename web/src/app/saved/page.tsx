"use client";

import { ArrowUpRight, MapPin } from "lucide-react";
import Link from "next/link";
import { SaveButton } from "@/components/artist/SaveButton";
import { Empty, PageHeader } from "@/components/ui";
import { mediaUrl } from "@/lib/api";
import { fallbackPhoto } from "@/lib/catalog";
import { inr } from "@/lib/format";
import { useSaved } from "@/lib/saved";

export default function SavedPage() {
  const { saved } = useSaved();
  return (
    <div className="container-x py-10 md:py-14">
      <PageHeader eyebrow="Shortlist" title="Saved artists">Saved on this device, so you can compare artists before booking.</PageHeader>
      {saved.length === 0 ? (
        <Empty title="No saved artists yet" action={{ href: "/artists", label: "Explore artists" }}>Tap the bookmark on any artist to keep them here.</Empty>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {saved.map((a) => (
            <li key={a.slug} className={`${a.is_featured ? "card-featured" : "card"} group relative flex items-center gap-4 p-4`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(a.photo) || fallbackPhoto("")} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover" />
              <div className="min-w-0 flex-1">
                <Link href={`/artists/${a.slug}`} className="font-semibold after:absolute after:inset-0">{a.stage_name}</Link>
                <p className="text-[13px] text-charcoal">{a.category_label}</p>
                <p className="mt-1 flex items-center gap-1 text-xs text-muted"><MapPin className="h-3 w-3" aria-hidden />{a.base_city}, {a.district}</p>
                {a.starting_price && <p className="mt-1 text-xs text-muted">From <span className="price text-sm text-ink">{inr(a.starting_price)}</span></p>}
              </div>
              <div className="relative z-10 flex flex-col items-end gap-2">
                <SaveButton artist={a} />
                <ArrowUpRight className="h-4 w-4 text-muted transition group-hover:text-ink" aria-hidden />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
