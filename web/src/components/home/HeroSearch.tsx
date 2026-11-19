"use client";

import { CalendarDays, MapPin, Search, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CATEGORY_GROUPS } from "@/lib/catalog";
import { todayIst } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { useMeta } from "@/lib/meta";

/** Frosted-glass search panel: location, artist type and event date. */
export function HeroSearch() {
  const meta = useMeta();
  const { t, lang } = useLang();
  const router = useRouter();
  const [district, setDistrict] = useState("");
  const [category, setCategory] = useState("");
  const [date, setDate] = useState("");

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const q = new URLSearchParams();
        if (district) q.set("district", district);
        if (category) q.set("category", category);
        if (date) q.set("date", date);
        router.push(`/artists${q.toString() ? `?${q}` : ""}`);
      }}
      className="glass grid gap-2 p-2 text-ink md:grid-cols-[1.2fr_1.1fr_1fr_auto]"
    >
      <label className="flex items-center gap-3 rounded-xl bg-white px-4 py-2.5 md:rounded-l-[12px]">
        <MapPin className="h-5 w-5 shrink-0 text-charcoal" strokeWidth={1.6} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">{t("search.location")}</span>
          <select className="w-full appearance-none bg-transparent text-[15px] font-medium outline-none" value={district} onChange={(e) => setDistrict(e.target.value)}>
            <option value="">{t("search.anywhere")}</option>
            {(["AP", "TS"] as const).map((s) => (
              <optgroup key={s} label={s === "AP" ? "Andhra Pradesh" : "Telangana"}>
                {meta?.districts.filter((d) => d.state === s).map((d) => <option key={d.id} value={d.slug}>{lang === "te" && d.name_te ? d.name_te : d.name}</option>)}
              </optgroup>
            ))}
          </select>
        </span>
      </label>
      <label className="flex items-center gap-3 rounded-xl bg-white px-4 py-2.5">
        <Sparkles className="h-5 w-5 shrink-0 text-charcoal" strokeWidth={1.6} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">{t("search.category")}</span>
          <select className="w-full appearance-none bg-transparent text-[15px] font-medium outline-none" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">{t("search.any")}</option>
            {CATEGORY_GROUPS.map((c) => <option key={c.key} value={c.api}>{lang === "te" ? c.te : c.label}</option>)}
          </select>
        </span>
      </label>
      <label className="flex items-center gap-3 rounded-xl bg-white px-4 py-2.5">
        <CalendarDays className="h-5 w-5 shrink-0 text-charcoal" strokeWidth={1.6} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">{t("search.date")}</span>
          <input type="date" className="w-full bg-transparent text-[15px] font-medium outline-none" min={todayIst(3)} value={date} onChange={(e) => setDate(e.target.value)} />
        </span>
      </label>
      <button type="submit" className="btn-primary h-auto min-h-14 rounded-xl px-8 md:rounded-[12px]">
        <Search className="h-4 w-4" aria-hidden /> {t("search.go")}
      </button>
    </form>
  );
}
