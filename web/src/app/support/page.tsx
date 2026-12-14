import { Mail, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { hoursLabel, serverRules } from "@/lib/rules";

export const metadata: Metadata = { title: "Customer support" };

const EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@prazio.in";
const PHONE = process.env.NEXT_PUBLIC_SUPPORT_PHONE || "";

export default async function Support() {
  const rules = await serverRules();
  const FAQ = [
    ["When is my booking confirmed?", `After you pay the advance, our team verifies the event and the artist accepts, usually within ${hoursLabel(rules.artist_response_hours)}. You get a notification and an SMS when it is confirmed.`],
    ["What if the artist declines?", "Your advance is refunded in full, automatically, to your original payment method. Refunds usually arrive within 5–7 working days."],
    ["Can I cancel?", `Yes. Cancellation is free until ${hoursLabel(rules.free_cancel_hours)} before the event. Within ${hoursLabel(rules.free_cancel_hours)}, the advance is kept as a cancellation fee.`],
    ["Why do you need my ID?", "We verify every customer so artists know they are going to a genuine event. Your document is private and only seen by our verification team."],
    ["My event is outside AP and Telangana.", "Send an event request. We verify the organiser, a reference, the venue and the travel before asking artists."],
  ];
  return (
    <div className="container-x grid gap-16 py-16 md:grid-cols-12 md:py-24">
      <div className="md:col-span-5">
        <p className="eyebrow">Customer support</p>
        <h1 className="h2 mt-4">We are here to help.</h1>
        <p className="mt-4 text-[15px] leading-relaxed text-charcoal">For a question about a booking, include your booking reference (for example BME-AB12CD).</p>
        <ul className="mt-8 space-y-3">
          <li><a href={`mailto:${EMAIL}`} className="card flex items-center gap-4 p-5 hover:border-ink"><Mail className="h-5 w-5" strokeWidth={1.5} aria-hidden /><span><span className="block text-xs text-muted">Email</span><span className="font-semibold">{EMAIL}</span></span></a></li>
          {PHONE && <li><a href={`tel:${PHONE}`} className="card flex items-center gap-4 p-5 hover:border-ink"><Phone className="h-5 w-5" strokeWidth={1.5} aria-hidden /><span><span className="block text-xs text-muted">Phone</span><span className="font-semibold">{PHONE}</span></span></a></li>}
        </ul>
      </div>
      <div className="md:col-span-6 md:col-start-7">
        <h2 className="h3">Common questions</h2>
        <div className="mt-6 divide-y divide-line border-y border-line">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                {q}<span aria-hidden className="text-xl leading-none transition-transform duration-200 group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 leading-relaxed text-charcoal">{a}</p>
            </details>
          ))}
        </div>
        <p className="mt-8 text-sm text-charcoal">See also the <Link href="/policies" className="link">cancellation, artist and privacy policies</Link>.</p>
      </div>
    </div>
  );
}
