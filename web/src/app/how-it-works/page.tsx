import { ArrowRight, BadgeCheck, CalendarCheck, CreditCard, MapPinned, Search, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { StaffRibbon } from "@/components/animation/StaffRibbon";
import { Reveal } from "@/components/animation/Reveal";
import { hoursLabel, percent, serverRules } from "@/lib/rules";

export const metadata: Metadata = { title: "How booking works" };

export default async function HowItWorks() {
  const rules = await serverRules();
  const STEPS = [
    { Icon: Search, title: "Discover a verified artist", body: "Search by district, date and occasion. Only artists who are verified and free at that time are shown. Every artist set their own packages; travel is added per km from the artist's base." },
    { Icon: BadgeCheck, title: "See the full price first", body: "Before paying you see the performance fee, travel, any overnight stay and the service fee. Once you book, the price is locked." },
    { Icon: CreditCard, title: "Hold the time and pay the advance", body: `Booking holds the artist's time for you alone for ${rules.hold_minutes} minutes. Pay a ${percent(rules.advance_percent)} advance with UPI, card or net banking.` },
    { Icon: ShieldCheck, title: "We verify, the artist accepts", body: `Within ${hoursLabel(rules.artist_response_hours)} our team checks the event and the artist accepts. If either cannot happen, your advance is refunded in full, automatically.` },
    { Icon: CalendarCheck, title: "Pay the balance", body: `The balance is due ${hoursLabel(rules.balance_due_hours)} before the event. Phone numbers and the song list are shared once the booking is confirmed.` },
    { Icon: MapPinned, title: "Enjoy the music", body: "The artist checks in at the venue using their location. Afterwards, confirm the event went well and leave a review. The artist is paid after the event." },
  ];
  const freeCancel = hoursLabel(rules.free_cancel_hours);
  return (
    <>
      <section className="container-x py-16 md:py-24">
        <Reveal className="max-w-3xl">
          <p className="eyebrow">How it works</p>
          <h1 className="display mt-5 text-5xl md:text-7xl">A booking you can rely on, from search to the last song.</h1>
        </Reveal>
        <ol className="mt-16 grid gap-px overflow-hidden rounded-[14px] border border-line bg-line md:grid-cols-2 lg:grid-cols-3">
          {STEPS.map(({ Icon, title, body }, i) => (
            <Reveal as="li" key={title} delay={(i % 3) * 0.06} className="bg-white p-8">
              <div className="flex items-center justify-between">
                <span className="price text-sm text-muted">{String(i + 1).padStart(2, "0")}</span>
                <Icon className="h-6 w-6" strokeWidth={1.4} aria-hidden />
              </div>
              <h2 className="h3 mt-10 text-2xl">{title}</h2>
              <p className="mt-3 leading-relaxed text-charcoal">{body}</p>
            </Reveal>
          ))}
        </ol>
        <StaffRibbon tone="dark" height={220} amp={24} className="mt-16" />
      </section>
      <section className="bg-paper py-20">
        <div className="container-x grid gap-6 md:grid-cols-2">
          <div className="card p-8">
            <h2 className="h3 text-2xl">Plans changed?</h2>
            <p className="mt-3 leading-relaxed text-charcoal">Cancel free of charge until {freeCancel} before the event. Within {freeCancel}, the advance is kept as a cancellation fee and part of it goes to the artist.</p>
            <Link href="/policies" className="link mt-5 inline-block text-sm">Full cancellation policy</Link>
          </div>
          <div className="card p-8">
            <h2 className="h3 text-2xl">Event in another state?</h2>
            <p className="mt-3 leading-relaxed text-charcoal">Send an event request. We verify the organiser, a church or pastor reference, the venue and the travel before any artist is asked.</p>
            <Link href="/event-request" className="link mt-5 inline-block text-sm">Send a request</Link>
          </div>
        </div>
        <div className="container-x mt-12 text-center"><Link href="/artists" className="btn-primary">Explore artists <ArrowRight className="h-4 w-4" aria-hidden /></Link></div>
      </section>
    </>
  );
}
