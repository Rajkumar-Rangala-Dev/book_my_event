"use client";

import { BadgeCheck, Search, SlidersHorizontal, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArtistCard } from "@/components/artist/ArtistCard";
import { Alert, Empty, Loading } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { CATEGORY_GROUPS, MUSICIAN_CATEGORIES, SINGER_CATEGORIES } from "@/lib/catalog";
import { todayIst } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { useMeta } from "@/lib/meta";
import type { ArtistCard as Card, Paged } from "@/lib/types";

const FILTER_KEYS = ["q", "district", "date", "time", "event_type", "category", "language", "song_type", "max_price", "min_rating", "featured", "ordering"] as const;
type Filters = Record<(typeof FILTER_KEYS)[number], string>;
export type Section = "singers" | "musicians";
const SECTION_CATS: Record<Section, string[]> = { singers: SINGER_CATEGORIES, musicians: MUSICIAN_CATEGORIES };
const SECTION_COPY: Record<Section, { title: string; sub: string }> = {
  singers: { title: "Singers", sub: "Solo singers, worship leaders, duets, choirs and worship bands. Book a lead voice, then add musicians to accompany them." },
  musicians: { title: "Musicians", sub: "Keyboard, pads, drums, guitar, violin and more. Add them on to a singer, or book them on their own." },
};
const groupsFor = (section?: Section) =>
  section ? CATEGORY_GROUPS.filter((g) => g.api.split(",").every((c) => SECTION_CATS[section].includes(c))) : CATEGORY_GROUPS;

function FilterPanel({ filters, set, clear, section, showRating }: { filters: Filters; set: (k: string, v: string) => void; clear: () => void; section?: Section; showRating: boolean }) {
  const meta = useMeta();
  const { lang } = useLang();
  return (
    <div className="space-y-6">
      <div>
        <label className="label" htmlFor="f-q">Artist name or city</label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input id="f-q" key={filters.q} className="input pl-11" defaultValue={filters.q} placeholder="e.g. Grace, Guntur"
            onKeyDown={(e) => { if (e.key === "Enter") set("q", (e.target as HTMLInputElement).value); }}
            onBlur={(e) => { if (e.target.value !== filters.q) set("q", e.target.value); }} />
        </div>
      </div>

      <fieldset>
        <legend className="label">Category</legend>
        <div className="flex flex-wrap gap-2">
          {groupsFor(section).map((c) => {
            const on = filters.category === c.api;
            return (
              <button key={c.key} type="button" aria-pressed={on} onClick={() => set("category", on ? "" : c.api)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition ${on ? "border-ink bg-ink text-white" : "border-line bg-white text-charcoal hover:border-ink"}`}>
                <c.Icon className="h-3.5 w-3.5" strokeWidth={1.7} aria-hidden />{lang === "te" ? c.te : c.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div>
        <label className="label" htmlFor="f-district">Location</label>
        <select id="f-district" className="input" value={filters.district} onChange={(e) => set("district", e.target.value)}>
          <option value="">All of AP &amp; Telangana</option>
          {(["AP", "TS"] as const).map((s) => (
            <optgroup key={s} label={s === "AP" ? "Andhra Pradesh" : "Telangana"}>
              {meta?.districts.filter((d) => d.state === s).map((d) => <option key={d.id} value={d.slug}>{lang === "te" && d.name_te ? d.name_te : d.name}</option>)}
            </optgroup>
          ))}
        </select>
      </div>

      <div>
        <label className="label" htmlFor="f-event">Event type</label>
        <select id="f-event" className="input" value={filters.event_type} onChange={(e) => set("event_type", e.target.value)}>
          <option value="">Any occasion</option>
          {meta?.event_types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      <fieldset>
        <legend className="label">Availability</legend>
        <div className="grid grid-cols-[1.4fr_1fr] gap-2">
          <input type="date" aria-label="Event date" className="input px-3" min={todayIst(3)} value={filters.date} onChange={(e) => set("date", e.target.value)} />
          <input type="time" aria-label="Start time" className="input px-3" value={filters.time} disabled={!filters.date} onChange={(e) => set("time", e.target.value)} />
        </div>
        <p className="mt-1.5 text-xs text-muted">Pick a date to see only artists who are free, including travel time.</p>
      </fieldset>

      <div>
        <label className="label" htmlFor="f-price">Starting price</label>
        <select id="f-price" className="input" value={filters.max_price} onChange={(e) => set("max_price", e.target.value)}>
          <option value="">Any budget</option>
          {[5000, 10000, 20000, 35000, 50000].map((p) => <option key={p} value={p}>Up to ₹{p.toLocaleString("en-IN")}</option>)}
        </select>
      </div>

      {showRating && (
        <fieldset>
          <legend className="label">Rating</legend>
          <div className="grid grid-cols-3 gap-2">
            {[["", "Any"], ["4", "4.0+"], ["4.5", "4.5+"]].map(([v, l]) => (
              <button key={l} type="button" aria-pressed={filters.min_rating === v} onClick={() => set("min_rating", v)}
                className={`h-10 rounded-xl border text-[13px] font-medium transition ${filters.min_rating === v ? "border-ink bg-ink text-white" : "border-line hover:border-ink"}`}>{l}</button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="space-y-3 border-t border-line pt-6">
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" className="check" checked disabled aria-describedby="verified-note" />
          <span className="flex items-center gap-1.5 font-medium"><BadgeCheck className="h-4 w-4" strokeWidth={1.8} aria-hidden />Verified artists only</span>
        </label>
        <p id="verified-note" className="pl-8 text-xs text-muted">Always on. Every listed artist is verified.</p>
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" className="check" checked={filters.featured === "1"} onChange={(e) => set("featured", e.target.checked ? "1" : "")} />
          <span className="font-medium">Featured artists</span>
        </label>
      </div>

      <button type="button" className="text-[13px] font-medium text-muted underline underline-offset-4 hover:text-ink" onClick={clear}>Clear all filters</button>
    </div>
  );
}

export function ArtistSearch({ section }: { section?: Section } = {}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const meta = useMeta();
  const [result, setResult] = useState<{ key: string; data: Paged<Card> } | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [paging, setPaging] = useState<{ query: string; page: number }>({ query: "", page: 1 });
  const [sheet, setSheet] = useState(false);

  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || ""])) as Filters, [params]);
  const queryString = params.toString();
  const page = paging.query === queryString ? paging.page : 1;
  const key = `${queryString}#${page}`;
  const loading = result?.key !== key;
  const data = result && result.key.split("#")[0] === queryString ? result.data : null;

  useEffect(() => {
    const ctrl = new AbortController();
    const category = filters.category || (section ? SECTION_CATS[section].join(",") : "");
    api<Paged<Card>>("/artists/", { query: { ...filters, category, page }, auth: false, signal: ctrl.signal })
      .then((r) => {
        setError("");
        setResult((prev) => ({
          key: `${queryString}#${page}`,
          data: page > 1 && prev && prev.key.split("#")[0] === queryString ? { ...r, results: [...prev.data.results, ...r.results] } : r,
        }));
      })
      .catch((e) => { if ((e as Error).name !== "AbortError") setError(e instanceof ApiError ? e.message : "Could not load artists."); });
    return () => ctrl.abort();
  }, [filters, page, queryString, section, attempt]);

  function set(k: string, value: string) {
    const q = new URLSearchParams(params.toString());
    if (value) q.set(k, value);
    else q.delete(k);
    if (k === "date" && !value) q.delete("time");
    router.replace(`${pathname}${q.toString() ? `?${q}` : ""}`, { scroll: false });
  }
  const clear = () => router.replace(pathname, { scroll: false });

  const active = FILTER_KEYS.filter((k) => k !== "ordering" && filters[k]);
  // Rating controls only help once someone has been reviewed; keep them while a rating choice is applied so it can be undone.
  const showRating = Boolean(data?.results.some((a) => a.rating_count > 0)) || Boolean(filters.min_rating);
  const showRatingSort = Boolean(data?.results.some((a) => a.rating_count > 0)) || filters.ordering === "rating";
  const comingSoon = section === "musicians" && active.length === 0;
  const label = (k: string, v: string) => {
    if (k === "category") return CATEGORY_GROUPS.find((c) => c.api === v)?.label ?? v;
    if (k === "district") return meta?.districts.find((d) => d.slug === v)?.name ?? v;
    if (k === "event_type") return meta?.event_types.find((e) => e.value === v)?.label ?? v;
    if (k === "max_price") return `Up to ₹${Number(v).toLocaleString("en-IN")}`;
    if (k === "min_rating") return `${v}+ rating`;
    if (k === "featured") return "Featured";
    if (k === "q") return `“${v}”`;
    return v;
  };

  const carry = new URLSearchParams();
  for (const k of ["date", "time", "event_type", "district"] as const) if (filters[k]) carry.set(k, filters[k]);
  const carryQuery = carry.toString() ? `?${carry}` : "";
  const heading = filters.category ? CATEGORY_GROUPS.find((c) => c.api === filters.category)?.label ?? "Artists" : section ? SECTION_COPY[section].title : "All artists";

  return (
    <div className="container-x py-12 md:py-16">
      <header className="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-8">
        <div>
          <p className="eyebrow">Explore</p>
          <h1 className="h2 mt-3">{heading}</h1>
          <p className="mt-3 max-w-xl text-[15px] text-charcoal">{section ? SECTION_COPY[section].sub : "Every artist here signed up personally, passed ID and reference checks, and agreed to be listed."}</p>
        </div>
        <div className="flex w-full items-center gap-3 sm:w-auto">
          <button type="button" className="btn-secondary btn-sm lg:hidden" onClick={() => setSheet(true)}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden /> Filters{active.length ? ` (${active.length})` : ""}
          </button>
          <label className="sr-only" htmlFor="sort">Sort artists</label>
          <select id="sort" className="input h-10 w-auto flex-1 rounded-full text-[13px] sm:flex-none" value={filters.ordering} onChange={(e) => set("ordering", e.target.value)}>
            <option value="">Recommended</option>
            {showRatingSort && <option value="rating">Highest rated</option>}
            <option value="price">Lowest price</option>
            <option value="experience">Most experienced</option>
          </select>
        </div>
      </header>

      <div className="mt-10 grid gap-12 lg:grid-cols-[280px_1fr]">
        <aside className="hidden lg:block" aria-label="Filters">
          <div className="sticky top-24"><FilterPanel filters={filters} set={set} clear={clear} section={section} showRating={showRating} /></div>
        </aside>

        <section aria-live="polite" aria-busy={loading}>
          <div className="mb-6 flex flex-wrap items-center gap-2">
            <p className="mr-2 text-sm text-charcoal">
              {data ? <><span className="font-semibold text-ink">{data.count}</span> artist{data.count === 1 ? "" : "s"}{filters.date ? " available" : ""}</> : "\u00a0"}
            </p>
            {active.map((k) => (
              <button key={k} type="button" onClick={() => set(k, "")} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-paper px-3 text-xs font-medium hover:bg-line" aria-label={`Remove filter ${label(k, filters[k])}`}>
                {label(k, filters[k])} <X className="h-3 w-3" aria-hidden />
              </button>
            ))}
          </div>
          {error && (
            <Alert tone="error" className="mb-6">
              {error}{" "}
              <button type="button" className="link" onClick={() => { setError(""); setAttempt((n) => n + 1); }}>Try again</button>
            </Alert>
          )}
          {error && !data ? null : loading && !data ? (
            <Loading label="Finding artists" />
          ) : data && data.results.length === 0 ? (
            comingSoon ? (
              <Empty title="Musicians are joining soon" action={{ href: "/singers", label: "Browse singers" }}>
                Keyboard players, drummers, guitarists and violinists are going through verification now. Until then, book a singer, choir or worship leader.
              </Empty>
            ) : (
              <Empty title="No artists match these filters" action={{ href: pathname, label: "Clear all filters" }}>
                Try another date, a nearby district or fewer filters. Planning an event outside Andhra Pradesh and Telangana? <Link href="/event-request" className="link">Send us a request</Link>.
              </Empty>
            )
          ) : (
            <>
              <div className={`grid gap-6 sm:grid-cols-2 xl:grid-cols-3 transition-opacity duration-200 ${loading ? "opacity-50" : ""}`}>
                {data?.results.map((a, i) => <ArtistCard key={a.id} artist={a} query={carryQuery} priority={i < 3} />)}
              </div>
              {data?.next && (
                <div className="mt-12 text-center">
                  <button type="button" className="btn-secondary" disabled={loading} onClick={() => setPaging({ query: queryString, page: page + 1 })}>
                    {loading ? "Loading…" : "Show more artists"}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <AnimatePresence>
        {sheet && (
          <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <button type="button" aria-label="Close filters" className="absolute inset-0 bg-ink/40" onClick={() => setSheet(false)} />
            <motion.div role="dialog" aria-modal="true" aria-label="Filters"
              className="absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-[22px] bg-white p-6 pb-28"
              initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
              <div className="mb-6 flex items-center justify-between">
                <h2 className="h3">Filters</h2>
                <button type="button" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-paper" onClick={() => setSheet(false)} aria-label="Close"><X className="h-5 w-5" /></button>
              </div>
              <FilterPanel filters={filters} set={set} clear={clear} section={section} showRating={showRating} />
              <div className="fixed inset-x-0 bottom-0 border-t border-line bg-white p-4">
                <button type="button" className="btn-primary w-full" onClick={() => setSheet(false)}>Show {data?.count ?? ""} artists</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
