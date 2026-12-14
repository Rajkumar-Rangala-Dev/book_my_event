"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { todayIst } from "@/lib/format";

type Availability = { busy: { start: string; end: string }[]; weekly_unavailability: { weekday: number; start_time: string; end_time: string; note: string }[] };

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
/** Sets (or replaces) `date` on a relative link such as `/book/x?date=…&package=2`. */
function withDate(href: string, date: string) {
  const url = new URL(href, "http://local");
  url.searchParams.set("date", date);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Month view of an artist's calendar. Shows days that are fully or partly booked.
 * It is a guide only: the exact time is checked when the customer gets a price.
 */
export function AvailabilityCalendar({ slug, bookHref }: { slug: string; bookHref: string }) {
  const today = todayIst();
  const minDate = todayIst(3);
  const [y0, m0] = today.split("-").map(Number);
  const [cursor, setCursor] = useState({ y: y0, m: m0 - 1 });
  const [result, setResult] = useState<{ key: string; data: Availability } | null>(null);

  const from = ymd(cursor.y, cursor.m, 1);
  const last = new Date(Date.UTC(cursor.y, cursor.m + 1, 0)).getUTCDate();
  const to = ymd(cursor.y, cursor.m, last);
  const key = `${from}:${to}`;

  useEffect(() => {
    api<Availability>(`/artists/${slug}/availability`, { auth: false, query: { from, to } })
      .then((data) => setResult({ key: `${from}:${to}`, data }))
      .catch(() => {});
  }, [slug, from, to]);

  const data = result?.key === key ? result.data : null;

  const busyHours = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of data?.busy ?? []) {
      let t = new Date(b.start).getTime();
      const end = new Date(b.end).getTime();
      while (t < end) {
        const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(t));
        const next = Math.min(end, t + 3600000);
        map.set(day, (map.get(day) ?? 0) + (next - t) / 3600000);
        t = next;
      }
    }
    return map;
  }, [data]);

  const firstDow = (new Date(Date.UTC(cursor.y, cursor.m, 1)).getUTCDay() + 6) % 7;
  const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(cursor.y, cursor.m, 1)));
  const atStart = cursor.y === y0 && cursor.m === m0 - 1;
  const move = (d: number) => setCursor((c) => {
    const m = c.m + d;
    return { y: c.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 };
  });

  return (
    <div className="card p-5 md:p-6">
      <div className="flex items-center justify-between">
        <p className="font-display text-lg font-bold">{monthLabel}</p>
        <div className="flex gap-1">
          <button type="button" onClick={() => move(-1)} disabled={atStart} className="flex h-9 w-9 items-center justify-center rounded-full border border-line hover:border-ink disabled:opacity-30" aria-label="Previous month"><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" onClick={() => move(1)} className="flex h-9 w-9 items-center justify-center rounded-full border border-line hover:border-ink" aria-label="Next month"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-7 gap-1 text-center" role="grid" aria-label={`Availability for ${monthLabel}`}>
        {DOW.map((d) => <div key={d} className="pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{d}</div>)}
        {Array.from({ length: firstDow }).map((_, i) => <div key={`e${i}`} />)}
        {Array.from({ length: last }).map((_, i) => {
          const d = ymd(cursor.y, cursor.m, i + 1);
          const hours = busyHours.get(d) ?? 0;
          const past = d < minDate;
          const full = hours >= 12;
          const partly = hours > 0 && !full;
          const state = past ? "Not bookable" : full ? "Booked" : partly ? "Partly booked" : "Available";
          const cls = past
            ? "text-line"
            : full
              ? "bg-paper text-muted line-through decoration-muted/60"
              : partly
                ? "border border-dashed border-charcoal/40 hover:border-ink"
                : "hover:bg-ink hover:text-white";
          const content = <span className="text-sm font-medium tabular-nums">{i + 1}</span>;
          return past || full ? (
            <div key={d} role="gridcell" aria-label={`${d}: ${state}`} className={`flex aspect-square items-center justify-center rounded-lg ${cls}`}>{content}</div>
          ) : (
            <Link key={d} role="gridcell" href={withDate(bookHref, d)} aria-label={`${d}: ${state}. Book this date`} className={`flex aspect-square items-center justify-center rounded-lg transition ${cls}`}>{content}</Link>
          );
        })}
      </div>
      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-4 text-xs text-charcoal">
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded border border-line" />Available</span>
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded border border-dashed border-charcoal/50" />Partly booked</span>
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-paper" />Booked</span>
      </div>
      {data && data.weekly_unavailability.length > 0 && (
        <p className="mt-3 text-xs text-muted">Usually unavailable: {data.weekly_unavailability.map((r) => `${DOW[r.weekday]} ${r.start_time.slice(0, 5)}–${r.end_time.slice(0, 5)}${r.note ? ` (${r.note})` : ""}`).join(" · ")}</p>
      )}
      <p className="mt-2 text-xs text-muted">Exact times, including travel, are confirmed when you get a price.</p>
    </div>
  );
}
