import { ArrowRight, BadgeCheck, CalendarDays, IdCard, Mic, ShieldCheck, Upload, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { StaffRibbon } from "@/components/animation/StaffRibbon";
import { Reveal } from "@/components/animation/Reveal";

export const metadata: Metadata = {
  title: "Become an artist",
  description: "Join Book My Event as a verified Christian singer or musician and receive bookings from churches and families across Andhra Pradesh and Telangana.",
};

const BENEFITS = [
  { Icon: ShieldCheck, title: "Only verified events", body: "Every customer and every event is checked before you are committed. Out-of-state events are verified in detail, with travel and stay confirmed." },
  { Icon: Wallet, title: "Secure payment", body: "Customers pay an advance when booking. You are paid after the event, minus a 10% commission. Travel and stay are passed to you in full." },
  { Icon: CalendarDays, title: "Your calendar, your rules", body: "Set your packages, the districts you serve and your weekly rest times. You are never double-booked; travel time between venues is included." },
  { Icon: BadgeCheck, title: "A badge that means something", body: "Verification includes ID, a pastor or organiser reference and an audition, so customers trust what they see." },
];
const STEPS = [
  { Icon: Mic, title: "Create your profile", body: "Stage name, category, base location, languages and the events you perform at." },
  { Icon: Upload, title: "Add packages and media", body: "Your pricing, repertoire, photos, recordings and performance videos." },
  { Icon: IdCard, title: "Submit for verification", body: "ID document, a reference, payout details, and acceptance of the artist agreement." },
];

export default function BecomeAnArtist() {
  return (
    <>
      <section className="on-dark relative isolate overflow-hidden bg-ink text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/artist-singer.webp" alt="" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-45" fetchPriority="high" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,#090909_25%,rgb(9_9_9/0.3))]" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-[8%] -z-[5]">
          <StaffRibbon tone="light" height={300} amp={30} slope={-0.06} opacity={0.45} />
        </div>
        <div className="container-x relative py-28 md:py-40">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-white/60">For artists</p>
          <h1 className="display mt-6 max-w-3xl text-5xl md:text-8xl">Your talent deserves a stage.</h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/75">Showcase your music, connect with churches, pastors and families, and grow your performance opportunities across Andhra Pradesh and Telangana.</p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/login?role=artist&mode=register" className="btn-light">Create your artist profile <ArrowRight className="h-4 w-4" aria-hidden /></Link>
            <Link href="/login?role=artist" className="btn-outline-light">Artist sign in</Link>
          </div>
        </div>
      </section>

      <section className="container-x py-24">
        <Reveal className="max-w-2xl"><p className="eyebrow">Why join</p><h2 className="h2 mt-4">Built to protect artists, not just to list them.</h2></Reveal>
        <div className="mt-14 grid gap-10 md:grid-cols-2">
          {BENEFITS.map(({ Icon, title, body }, i) => (
            <Reveal key={title} delay={(i % 2) * 0.06} className="flex gap-5 border-t border-line pt-8">
              <Icon className="h-6 w-6 shrink-0" strokeWidth={1.4} aria-hidden />
              <div><h3 className="h3">{title}</h3><p className="mt-2 leading-relaxed text-charcoal">{body}</p></div>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="bg-paper py-24">
        <div className="container-x">
          <Reveal className="max-w-2xl"><p className="eyebrow">Getting started</p><h2 className="h2 mt-4">Three steps to go live.</h2></Reveal>
          <ol className="mt-14 grid gap-6 md:grid-cols-3">
            {STEPS.map(({ Icon, title, body }, i) => (
              <Reveal as="li" key={title} delay={i * 0.06} className="card p-8">
                <span className="price text-sm text-muted">0{i + 1}</span>
                <Icon className="mt-8 h-6 w-6" strokeWidth={1.4} aria-hidden />
                <h3 className="h3 mt-4">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-charcoal">{body}</p>
              </Reveal>
            ))}
          </ol>
          <p className="mt-10 text-sm text-charcoal">A refundable security deposit may be required before you accept bookings. Read the <Link href="/policies#artists" className="link">artist agreement</Link>.</p>
          <Link href="/login?role=artist&mode=register" className="btn-primary mt-8">Start your application <ArrowRight className="h-4 w-4" aria-hidden /></Link>
        </div>
      </section>
    </>
  );
}
