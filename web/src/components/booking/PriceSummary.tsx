import { CalendarDays, MapPin } from "lucide-react";
import { dateTime, inr } from "@/lib/format";
import type { Quote } from "@/lib/types";

/** Transparent, itemised price for a quote. */
export function PriceSummary({ quote, artistName }: { quote: Quote; artistName: string }) {
  const rows: [string, string, string?][] = [
    ["Performance", quote.package_price, quote.package_name],
    [
      "Travel",
      quote.travel_charge,
      `${quote.distance_km} km each way from the artist's base${Number(quote.travel_charge) > 0 ? ` · ₹${quote.per_km_rate}/km, round trip` : " · within the free radius"}${quote.distance_source === "estimate" ? " · estimated road distance" : ""}`,
    ],
    ...(Number(quote.stay_charge) > 0 ? [["Overnight stay", quote.stay_charge, "Accommodation for the artist"] as [string, string, string]] : []),
    ["Service fee", quote.service_fee, "Covers verification, payment protection and support"],
  ];
  return (
    <section className="card overflow-hidden" aria-label="Price breakdown">
      <div className="border-b border-line p-6">
        <p className="eyebrow">Your booking</p>
        <h2 className="h3 mt-2 text-2xl">{artistName}</h2>
        <p className="mt-3 flex items-center gap-2 text-sm text-charcoal"><CalendarDays className="h-4 w-4" strokeWidth={1.7} aria-hidden />{dateTime(quote.start_at)} – {new Date(quote.end_at).toLocaleTimeString("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" })}</p>
        <p className="mt-1.5 flex items-start gap-2 text-sm text-charcoal"><MapPin className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.7} aria-hidden />{quote.venue_name}, {quote.venue_address}</p>
      </div>
      <dl className="divide-y divide-line px-6">
        {rows.map(([label, amount, sub]) => (
          <div key={label} className="flex items-start justify-between gap-6 py-4">
            <dt>
              <span className="text-[15px] font-medium">{label}</span>
              {sub && <span className="mt-0.5 block text-xs leading-relaxed text-muted">{sub}</span>}
            </dt>
            <dd className="price text-[15px]">{inr(amount)}</dd>
          </div>
        ))}
      </dl>
      <div className="bg-paper px-6 py-5">
        <div className="flex items-baseline justify-between"><span className="font-semibold">Total</span><span className="price text-2xl">{inr(quote.total)}</span></div>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-white p-3"><p className="text-xs text-muted">Advance today</p><p className="price mt-0.5 text-lg">{inr(quote.advance_amount)}</p></div>
          <div className="rounded-xl bg-white p-3"><p className="text-xs text-muted">Balance later</p><p className="price mt-0.5 text-lg">{inr(quote.balance_amount)}</p></div>
        </div>
      </div>
    </section>
  );
}
