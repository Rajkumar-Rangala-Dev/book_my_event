import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/animation/Reveal";

export const metadata: Metadata = { title: "About" };

export default function About() {
  return (
    <div className="container-x py-16 md:py-24">
      <Reveal className="max-w-3xl">
        <p className="eyebrow">About</p>
        <h1 className="display mt-5 text-5xl md:text-7xl">Music for the church, booked with care.</h1>
      </Reveal>
      <div className="mt-16 grid gap-12 md:grid-cols-12">
        <Reveal className="md:col-span-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/event-church.webp" alt="" className="aspect-[4/5] w-full rounded-[14px] object-cover" />
        </Reveal>
        <Reveal delay={0.08} className="space-y-6 text-[17px] leading-[1.75] text-charcoal md:col-span-6 md:col-start-7">
          <p>Book My Event connects Christian families, churches and ministries in Andhra Pradesh and Telangana with singers, worship leaders, choirs and musicians.</p>
          <p>Most artists are found today through personal contacts and WhatsApp forwards, so it is hard to know who will actually arrive, or whether a listing is even genuine. We set out to fix that.</p>
          <p>Every artist on the platform signs up personally, completes ID checks, gives a pastor or organiser reference and auditions. Every customer and every event is verified too, so artists are safe as well.</p>
          <p>Bookings are protected by an advance held by the platform, clear cancellation rules and penalties for artists who cancel late or do not attend.</p>
          <div className="flex flex-wrap gap-3 pt-4"><Link href="/artists" className="btn-primary">Explore artists</Link><Link href="/support" className="btn-secondary">Contact us</Link></div>
        </Reveal>
      </div>
    </div>
  );
}
