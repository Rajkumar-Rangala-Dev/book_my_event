import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Reveal } from "@/components/animation/Reveal";
import { ArtistCard } from "@/components/artist/ArtistCard";
import {
  CATEGORY_DOODLES,
  GuitarDoodle,
  HarmoniumDoodle,
  FluteDoodle,
  LotusCrossDoodle,
  MicDoodle,
  PaisleyDoodle,
  QuoteDoodle,
  TablaDoodle,
  TickDoodle,
  VeenaDoodle,
} from "@/components/doodles/Doodles";
import { SargamLine } from "@/components/doodles/SargamLine";
import { HeroCopy, HeroNote } from "@/components/home/HeroCopy";
import { HeroSearch } from "@/components/home/HeroSearch";
import { serverGet } from "@/lib/api";
import { CATEGORY_GROUPS, EVENT_SHOWCASE, MUSICIAN_CATEGORIES, SINGER_CATEGORIES } from "@/lib/catalog";
import { daysLabel, percent, serverRules } from "@/lib/rules";
import type { ArtistCard as Card, LatestReview, Paged } from "@/lib/types";

export default async function Home() {
  const [singers, musicians, reviews, rules] = await Promise.all([
    serverGet<Paged<Card>>(`/artists/?category=${SINGER_CATEGORIES.join(",")}`, 120),
    serverGet<Paged<Card>>(`/artists/?category=${MUSICIAN_CATEGORIES.join(",")}`, 120),
    serverGet<LatestReview[]>("/reviews/latest", 300),
    serverRules(),
  ]);
  const hasReviews = (reviews?.length ?? 0) > 0;
  const musicianList = (musicians?.results ?? []).slice(0, 3);
  const hasMusicians = musicianList.length > 0;
  const steps = [
    { n: "1", title: "Discover artists", body: "Search by district, date and occasion. Only verified artists who are free at your time appear." },
    {
      n: "2", title: "Compare and select",
      body: hasReviews
        ? "Listen to samples, read reviews from completed bookings and see the full price, including travel, before you commit."
        : "Listen to samples and see the full price, including travel, before you commit.",
    },
    { n: "3", title: "Book your performer", body: `Hold the time for ${rules.hold_minutes} minutes and pay a ${percent(rules.advance_percent)} advance. We verify the event; the artist confirms.` },
  ];
  const trust = ["Every artist ID-verified and auditioned", "Every event checked before confirmation", `Free cancellation up to ${daysLabel(rules.free_cancel_hours)} before`];
  const lineup = hasMusicians
    ? { title: "Choose a singer. Add the musicians.", steps: ["Pick a singer, worship leader or choir", "Add keyboard, pads, drums, violin and more", "Check one date for everyone, then pay the advance or the full amount"] }
    : { title: "Choose the voice for your event.", steps: ["Pick a singer, duet or choir", "Listen to their samples and check their calendar", "See the full price, then pay the advance or the full amount"] };
  const rows = [
    { key: "singers", eyebrow: "Lead voices", title: "Singers", href: "/singers", list: (singers?.results ?? []).slice(0, 3) },
    ...(hasMusicians ? [{ key: "musicians", eyebrow: "Accompaniment", title: "Musicians", href: "/musicians", list: musicianList }] : []),
  ];
  return (
    <>
      {/* 1 · Hero: ink on paper, instruments sketched in the margin */}
      <section className="relative isolate overflow-hidden">
        <div className="container-x relative pb-14 pt-14 md:pb-20 md:pt-20">
          <div className="grid items-start gap-10 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <HeroCopy />
            </div>
            {/* Margin sketches: a small evening line-up */}
            <div aria-hidden className="relative hidden h-[400px] lg:col-span-4 lg:block">
              <VeenaDoodle className="absolute -right-4 -top-2 w-[300px] -rotate-6 text-ink" />
              <HarmoniumDoodle bold className="absolute left-0 top-[44%] w-44 rotate-[3deg] text-ink" />
              <TablaDoodle bold boil className="absolute bottom-8 right-0 w-40 text-ink" />
              <p className="hand absolute left-0 top-4 -rotate-[8deg] text-lg text-madder">స రి గ మ ప ...</p>
              <p className="hand absolute bottom-0 left-6 -rotate-3 text-base text-muted">Sunday, 6 pm · voice, harmonium, tabla</p>
            </div>
          </div>
          {/* On phones the sketches shrink to a row */}
          <div aria-hidden className="mt-8 flex items-end gap-5 text-ink/80 lg:hidden">
            <MicDoodle bold className="h-12" />
            <TablaDoodle bold boil className="h-12" />
            <HarmoniumDoodle bold className="h-12" />
            <GuitarDoodle bold className="h-12" />
          </div>
          <div className="relative mt-12 max-w-5xl md:mt-24">
            <HeroNote />
            <HeroSearch />
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-8 gap-y-3 font-mono text-[13px] text-charcoal">
            {trust.map((t) => (
              <li key={t} className="flex items-center gap-2"><TickDoodle className="h-4 w-4 text-madder" /> {t}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* 2 · Categories: one sketch per kind of artist */}
      <section id="categories" className="container-x scroll-mt-24 py-20 md:py-28">
        <Reveal className="grid gap-6 md:grid-cols-12 md:items-end">
          <div className="md:col-span-7">
            <p className="eyebrow">Discover</p>
            <h2 className="h2 mt-4">Every voice and instrument your celebration needs.</h2>
          </div>
          <p className="lead md:col-span-4 md:col-start-9">From a single keyboard at a prayer meeting to a twenty-voice choir for Christmas.</p>
        </Reveal>
        <ul className="mt-14 grid grid-cols-2 gap-px overflow-hidden rounded-[6px] border-[1.5px] border-ink bg-ink/25 shadow-[4px_4px_0_var(--color-ink)] md:grid-cols-4">
          {CATEGORY_GROUPS.map(({ key, label, blurb, api }, i) => {
            const Doodle = CATEGORY_DOODLES[key];
            return (
              <Reveal as="li" key={key} delay={i * 0.04}>
                <Link href={`/artists?category=${api}`} className="group flex h-full min-h-44 flex-col justify-between bg-white p-6 transition-colors duration-200 hover:bg-madder-soft md:min-h-52 md:p-8">
                  <span className="flex h-20 items-end">
                    <Doodle bold className="doodle-jiggle h-full max-w-24 text-ink" />
                  </span>
                  <span>
                    <span className="block font-display text-lg font-semibold tracking-[-0.01em]">{label}</span>
                    <span className="mt-1 block text-[13px] text-muted">{blurb}</span>
                  </span>
                </Link>
              </Reveal>
            );
          })}
        </ul>
      </section>

      {/* The raga is written out as you scroll into the line-up */}
      <SargamLine className="pb-4" />

      {/* 3 · Featured artists */}
      <section className="border-y border-ink/15 bg-paper/60 py-20 md:py-28">
        <div className="container-x">
          <Reveal className="grid gap-8 md:grid-cols-12 md:items-end">
            <div className="md:col-span-7">
              <p className="eyebrow">Build your line-up</p>
              <h2 className="h2 mt-4">{lineup.title}</h2>
            </div>
            <ol className="grid gap-3 text-sm text-charcoal md:col-span-5">
              {lineup.steps.map((t, i) => (
                <li key={t} className="flex items-center gap-3">
                  <span className="hand flex h-7 w-7 shrink-0 -rotate-6 items-center justify-center rounded-full border-[1.5px] border-madder text-base font-bold leading-none text-madder" style={{ filter: "url(#ink-rough)" }}>{i + 1}</span>
                  {t}
                </li>
              ))}
            </ol>
          </Reveal>
          {rows.map((row) => (
            <div key={row.key} className="mt-16">
              <div className="flex items-end justify-between gap-4 border-b-[1.5px] border-dashed border-ink/35 pb-4">
                <div><p className="eyebrow">{row.eyebrow}</p><h3 className="h3 mt-2 text-2xl md:text-3xl">{row.title}</h3></div>
                <Link href={row.href} className="btn-secondary btn-sm">All {row.title.toLowerCase()} <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              </div>
              {row.list.length > 0 ? (
                <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
                  {row.list.map((a, i) => <Reveal key={a.id} delay={(i % 3) * 0.06}><ArtistCard artist={a} priority={row.key === "singers" && i < 3} /></Reveal>)}
                </div>
              ) : (
                <p className="card mt-8 p-10 text-center text-muted">{row.title} are being verified. Check back soon.</p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 4 · How it works: handwritten step numbers */}
      <section className="container-x py-20 md:py-28">
        <Reveal className="flex items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="eyebrow">How it works</p>
            <h2 className="h2 mt-4">Three steps to live music you can trust.</h2>
          </div>
          <FluteDoodle bold className="hidden h-20 text-ink/80 md:inline-block" />
        </Reveal>
        <ol className="mt-14 grid gap-10 md:grid-cols-3 md:gap-8">
          {steps.map(({ n, title, body }, i) => (
            <Reveal as="li" key={n} delay={i * 0.08} className="border-t-[1.5px] border-ink pt-6">
              <span className="hand block -rotate-3 text-6xl font-bold leading-none text-madder">{n}</span>
              <h3 className="h3 mt-5 text-2xl">{title}</h3>
              <p className="mt-3 text-[15px] leading-relaxed text-charcoal">{body}</p>
            </Reveal>
          ))}
        </ol>
        <div className="mt-14 text-center"><Link href="/how-it-works" className="link text-sm">Read the full booking and cancellation policy</Link></div>
      </section>

      {/* 5 · Browse by occasion: prints pinned to the page */}
      <section className="container-x pb-20 md:pb-28">
        <Reveal className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="eyebrow">Browse by occasion</p>
            <h2 className="h2 mt-4">Music for every Christian celebration.</h2>
          </div>
          <LotusCrossDoodle bold className="h-24 text-madder" />
        </Reveal>
        <div className="mt-14 grid auto-rows-[240px] gap-5 md:grid-cols-4 md:auto-rows-[250px]">
          {EVENT_SHOWCASE.map((e, i) => {
            const span = i === 0 ? "md:col-span-2 md:row-span-2" : i === 3 ? "md:col-span-2" : "";
            return (
              <Reveal key={e.value} delay={(i % 4) * 0.05} className={span}>
                <Link href={`/artists?event_type=${e.value}`} className="card card-pop group flex h-full flex-col p-2">
                  <span className="halftone relative block min-h-0 flex-1 overflow-hidden rounded-[3px] bg-paper">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={e.img} alt="" loading="lazy" className="print zoom-img absolute inset-0 h-full w-full object-cover" />
                  </span>
                  <span className="flex items-end justify-between gap-3 px-2 pb-1 pt-3">
                    <span className="min-w-0">
                      <span className={`block truncate font-display font-semibold tracking-[-0.015em] ${i === 0 ? "text-2xl md:text-3xl" : "text-lg"}`}>{e.label}</span>
                      <span className="hand block truncate text-[15px] leading-snug text-muted">{e.sub}</span>
                    </span>
                    <ArrowUpRight className="h-5 w-5 shrink-0 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* 6 · Become an artist: an ink-black page */}
      <section className="on-dark grain relative isolate overflow-hidden bg-ink text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/artist-singer.webp" alt="" loading="lazy" className="print absolute inset-y-0 right-0 -z-10 h-full w-full object-cover opacity-30 md:w-3/5" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,var(--color-ink)_38%,rgb(28_24_20/0.5)_75%,rgb(28_24_20/0.3))]" />
        <PaisleyDoodle bold className="absolute right-10 top-12 hidden h-20 rotate-12 text-white/40 md:inline-block" />
        <div className="container-x py-20 md:py-32">
          <Reveal className="max-w-xl">
            <p className="font-mono text-[12px] font-bold uppercase tracking-[0.2em] text-madder-soft">For artists</p>
            <h2 className="display mt-5 text-5xl md:text-7xl">Your talent deserves a stage.</h2>
            <p className="mt-6 text-lg leading-relaxed text-white/80">Showcase your music, connect with churches and families across Andhra Pradesh and Telangana, and grow your ministry and performance opportunities.</p>
            <div className="mt-10 flex flex-wrap gap-4">
              <Link href="/become-an-artist" className="btn-light">Become an artist <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              <Link href="/login?role=artist" className="btn-outline-light">Artist sign in</Link>
            </div>
          </Reveal>
        </div>
        <SargamLine tone="light" label={null} opacity={0.45} className="-mt-10 pb-6" />
      </section>

      {/* 7 · Testimonials: real reviews only */}
      <section className="container-x py-20 md:py-28">
        <Reveal className="max-w-2xl">
          <p className="eyebrow">In their words</p>
          <h2 className="h2 mt-4">From families and churches who booked.</h2>
        </Reveal>
        {reviews && reviews.length > 0 ? (
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {reviews.slice(0, 3).map((r, i) => (
              <Reveal key={r.id} delay={i * 0.06} as="div" className="card flex flex-col p-8">
                <QuoteDoodle className="h-6 w-8 text-madder" />
                <blockquote className="mt-6 flex-1 font-display text-lg font-medium leading-snug">“{r.text}”</blockquote>
                <footer className="mt-8 border-t border-dashed border-ink/30 pt-5 text-sm">
                  <p className="font-semibold">{r.author_name}</p>
                  <p className="text-muted">Booked <Link href={`/artists/${r.artist_slug}`} className="link">{r.artist_name}</Link> · <span className="price">{r.rating}/5</span></p>
                </footer>
              </Reveal>
            ))}
          </div>
        ) : (
          <Reveal className="mt-14 grid gap-8 border-y-[1.5px] border-dashed border-ink/35 py-14 md:grid-cols-12">
            <QuoteDoodle className="h-8 w-11 text-madder md:col-span-1" />
            <p className="font-display text-2xl font-medium leading-snug tracking-[-0.01em] md:col-span-8 md:text-3xl">
              Reviews here come only from completed bookings, never from the artists or from us. The first ones will appear after this season&apos;s events.
            </p>
          </Reveal>
        )}
      </section>
    </>
  );
}
