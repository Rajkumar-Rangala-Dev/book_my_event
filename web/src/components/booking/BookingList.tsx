"use client";

import { ArrowUpRight, CalendarDays, MapPin } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert, Empty, Loading, LoadError, StatusBadge } from "@/components/ui";
import { api, ApiError, mediaUrl } from "@/lib/api";
import { fallbackPhoto } from "@/lib/catalog";
import { dateTime, inr } from "@/lib/format";
import type { Booking, Paged } from "@/lib/types";

export function BookingList({ as }: { as: "customer" | "artist" }) {
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [result, setResult] = useState<{ tab: string; data: Paged<Booking> } | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${tab}#${attempt}`;
  const data = result?.tab === tab ? result.data : null;
  const error = failure?.key === key ? failure.message : "";

  useEffect(() => {
    let alive = true;
    api<Paged<Booking>>("/bookings/", { query: { when: tab } })
      .then((d) => alive && setResult({ tab, data: d }))
      .catch((e) => alive && setFailure({ key: `${tab}#${attempt}`, message: e instanceof ApiError ? e.message : "Could not load bookings." }));
    return () => {
      alive = false;
    };
  }, [tab, attempt]);

  const base = as === "artist" ? "/artist/bookings" : "/bookings";

  return (
    <div>
      <div className="mb-8 inline-flex rounded-full border border-line p-1 text-sm" role="tablist" aria-label="Bookings">
        {(["upcoming", "past"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`h-10 rounded-full px-6 font-medium capitalize transition ${tab === t ? "bg-ink text-white" : "text-charcoal hover:text-ink"}`}>{t}</button>
        ))}
      </div>
      {error && data && <Alert tone="error" className="mb-6">{error}</Alert>}
      {!data ? (error ? <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /> : <Loading label="Loading bookings" />) : data.results.length === 0 ? (
        <Empty title={tab === "upcoming" ? "No upcoming bookings" : "No past bookings"} action={as === "customer" ? { href: "/artists", label: "Explore artists" } : undefined}>
          {as === "artist" ? "New requests appear here. Keep your calendar up to date so customers can find you." : "Artists you book will appear here."}
        </Empty>
      ) : (
        <ul className="space-y-3">
          {data.results.map((b) => {
            const needsAnswer = as === "artist" && b.status === "pending" && b.artist_response === "pending";
            return (
              <li key={b.id}>
                <Link href={`${base}/${b.id}`} className={`group card flex flex-col gap-4 p-5 transition hover:border-ink sm:flex-row sm:items-center ${needsAnswer ? "border-ink" : ""}`}>
                  {as === "customer" && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={mediaUrl(b.artist.photo) || fallbackPhoto("")} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{as === "artist" ? `${b.event_type_label} · ${b.customer.name}` : `${b.artist.stage_name} · ${b.event_type_label}`}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
                      <span className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" aria-hidden />{dateTime(b.start_at)}</span>
                      <span className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" aria-hidden />{b.venue_name}{b.district_name ? `, ${b.district_name}` : ""}</span>
                    </p>
                    {needsAnswer && <p className="mt-2 text-xs font-semibold text-ink">Needs your answer by {dateTime(b.artist_deadline)}</p>}
                  </div>
                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <StatusBadge status={b.status} label={b.status_label} />
                    <span className="price w-24 text-right">{inr(as === "artist" ? b.package_price : b.total)}</span>
                    <ArrowUpRight className="hidden h-4 w-4 text-muted transition group-hover:text-ink sm:block" aria-hidden />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
