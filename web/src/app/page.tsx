import { ArrowRight, ArrowUpRight, CalendarCheck, Quote, Scale, Search, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { StaffRibbon } from "@/components/animation/StaffRibbon";
import { Reveal } from "@/components/animation/Reveal";
import { ArtistCard } from "@/components/artist/ArtistCard";
import { HeroCopy } from "@/components/home/HeroCopy";
import { HeroSearch } from "@/components/home/HeroSearch";
import { serverGet } from "@/lib/api";
import { CATEGORY_GROUPS, EVENT_SHOWCASE, MUSICIAN_CATEGORIES, SINGER_CATEGORIES } from "@/lib/catalog";
import type { ArtistCard as Card, LatestReview, Paged } from "@/lib/types";

const STEPS = [
  { n: "01", title: "Discover artists", body: "Search by district, date and occasion. Only verified artists who are free at your time appear.", Icon: Search },
  { n: "02", title: "Compare and select", body: "Listen to samples, read real reviews and see the full price, including travel, before you commit.", Icon: Scale },
  { n: "03", title: "Book your performer", body: "Hold the time for 15 minutes and pay a 30% advance. We verify the event; the artist confirms.", Icon: CalendarCheck },
];

export default async function Home() {
  const [singers, musicians, reviews] = await Promise.all([
    serverGet<Paged<Card>>(`/artists/?category=${SINGER_CATEGORIES.join(",")}`, 120),
    serverGet<Paged<Card>>(`/artists/?category=${MUSICIAN_CATEGORIES.join(",")}`, 120),
    serverGet<LatestReview[]>("/reviews/latest", 300),
  ]);
  const rows = [
    { key: "singers", eyebrow: "Lead voices", title: "Singers", href: "/singers", list: (singers?.results ?? []).slice(0, 3) },
    { key: "musicians", eyebrow: "Accompaniment", title: "Musicians", href: "/musicians", list: (musicians?.results ?? []).slice(0, 3) },
  ];

  return (
    <>
      {/* 1 · Hero: dark cinematic */}
      <section className="on-dark relative isolate overflow-hidden bg-ink text-white">
        {/* Stage with microphone, drums, guitar and keyboard; the image carries its own flowing staff. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/hero-stage-2000.webp"
          srcSet="/images/hero-stage-1200.webp 1200w, /images/hero-stage-2000.webp 2000w"
          sizes="100vw"
          alt=""
          className="absolute inset-0 -z-10 h-full w-full object-cover object-[72%_center] md:object-center"
          fetchPriority="high"
        />
        {/* Shade the left and top so the headline stays readable without hiding the stage */}
        <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgb(9_9_9/0.82)_0%,rgb(9_9_9/0.55)_38%,rgb(9_9_9/0.1)_70%,transparent_100%)]" />
        <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-40 bg-[linear-gradient(to_bottom,rgb(9_9_9/0.6),transparent)]" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-32 bg-[linear-gradient(to_top,rgb(9_9_9/0.85),transparent)]" />
        <div className="container-x relative pb-16 pt-20 md:pb-24 md:pt-28">
          <HeroCopy />
          <div className="mt-12 max-w-5xl">
            <HeroSearch />
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-[13px] text-white/70">
            <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" strokeWidth={1.6} aria-hidden /> Every artist ID-verified and auditioned</li>
            <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" strokeWidth={1.6} aria-hidden /> Every event checked before confirmation</li>
            <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" strokeWidth={1.6} aria-hidden /> Free cancellation up to 3 days before</li>
          </ul>
        </div>
      </section>

      {/* 2 · Categories */}
      <section id="categories" className="container-x scroll-mt-24 py-24 md:py-32">
        <Reveal className="grid gap-6 md:grid-cols-12 md:items-end">
          <div className="md:col-span-7">
            <p className="eyebrow">Discover</p>
            <h2 className="h2 mt-4">Every voice and instrument your celebration needs.</h2>
          </div>
          <p className="lead md:col-span-4 md:col-start-9">From a single keyboard at a prayer meeting to a twenty-voice choir for Christmas.</p>
        </Reveal>
        <ul className="mt-14 grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-line bg-line md:grid-cols-4">
          {CATEGORY_GROUPS.map(({ key, label, blurb, api, Icon }, i) => (
            <Reveal as="li" key={key} delay={i * 0.04}>
              <Link href={`/artists?category=${api}`} className="group flex h-full min-h-44 flex-col justify-between bg-white p-6 transition-colors duration-300 hover:bg-ink hover:text-white md:min-h-52 md:p-8">
                <span className="flex h-12 w-12 items-center justify-center rounded-full border border-line transition-colors duration-300 group-hover:border-white/30">
                  <Icon className="h-5 w-5" strokeWidth={1.5} aria-hidden />
                </span>
                <span>
                  <span className="block font-display text-lg font-bold tracking-[-0.01em]">{label}</span>
                  <span className="mt-1 block text-[13px] text-muted transition-colors group-hover:text-white/60">{blurb}</span>
                </span>
              </Link>
            </Reveal>
          ))}
        </ul>
      </section>

      {/* The staff carries the music from the categories into the line-up */}
      <StaffRibbon tone="dark" height={200} amp={22} slope={-0.025} opacity={0.85} className="-mb-6" />

      {/* 3 · Featured artists */}
      <section className="bg-paper py-24 md:py-32">
        <div className="container-x">
          <Reveal className="grid gap-8 md:grid-cols-12 md:items-end">
            <div className="md:col-span-7">
              <p className="eyebrow">Build your line-up</p>
              <h2 className="h2 mt-4">Choose a singer. Add the musicians.</h2>
            </div>
            <ol className="grid gap-3 text-sm text-charcoal md:col-span-5">
              {["Pick a singer, worship leader or choir", "Add keyboard, pads, drums, violin and more", "Check one date for everyone, then pay the advance or the full amount"].map((t, i) => (
                <li key={t} className="flex gap-3"><span className="price flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs text-white">{i + 1}</span>{t}</li>
              ))}
            </ol>
          </Reveal>
          {rows.map((row) => (
            <div key={row.key} className="mt-16">
              <div className="flex items-end justify-between gap-4 border-b border-line pb-4">
                <div><p className="eyebrow">{row.eyebrow}</p><h3 className="h3 mt-2 text-2xl md:text-3xl">{row.title}</h3></div>
                <Link href={row.href} className="btn-secondary btn-sm">All {row.title.toLowerCase()} <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              </div>
              {row.list.length > 0 ? (
                <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {row.list.map((a, i) => <Reveal key={a.id} delay={(i % 3) * 0.06}><ArtistCard artist={a} priority={row.key === "singers" && i < 3} /></Reveal>)}
                </div>
              ) : (
                <p className="card mt-8 p-10 text-center text-muted">{row.title} are being verified. Check back soon.</p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 4 · How it works */}
      <section className="container-x py-24 md:py-32">
        <Reveal className="max-w-2xl">
          <p className="eyebrow">How it works</p>
          <h2 className="h2 mt-4">Three steps to live music you can trust.</h2>
        </Reveal>
        <ol className="mt-14 grid gap-10 md:grid-cols-3 md:gap-8">
          {STEPS.map(({ n, title, body, Icon }, i) => (
            <Reveal as="li" key={n} delay={i * 0.08} className="border-t border-ink pt-8">
              <div className="flex items-center justify-between">
                <span className="price text-sm text-muted">{n}</span>
                <Icon className="h-6 w-6" strokeWidth={1.4} aria-hidden />
              </div>
              <h3 className="h3 mt-8 text-2xl">{title}</h3>
              <p className="mt-3 text-[15px] leading-relaxed text-charcoal">{body}</p>
            </Reveal>
          ))}
        </ol>
        <StaffRibbon tone="dark" height={220} amp={24} slope={0.03} wavelength={1100} className="mt-16" />
        <div className="mt-10 text-center"><Link href="/how-it-works" className="link text-sm">Read the full booking and cancellation policy</Link></div>
      </section>

      {/* 5 · Browse by event: editorial grid */}
      <section className="container-x pb-24 md:pb-32">
        <Reveal className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="eyebrow">Browse by occasion</p>
            <h2 className="h2 mt-4">Music for every Christian celebration.</h2>
          </div>
        </Reveal>
        <div className="mt-14 grid auto-rows-[220px] gap-4 md:grid-cols-4 md:auto-rows-[240px]">
          {EVENT_SHOWCASE.map((e, i) => {
            const span = i === 0 ? "md:col-span-2 md:row-span-2" : i === 3 ? "md:col-span-2" : "";
            return (
              <Reveal key={e.value} delay={(i % 4) * 0.05} className={span}>
                <Link href={`/artists?event_type=${e.value}`} className="on-dark group relative flex h-full overflow-hidden rounded-[14px] bg-ink">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={e.img} alt="" loading="lazy" className="zoom-img absolute inset-0 h-full w-full object-cover opacity-80" />
                  <span aria-hidden className="absolute inset-0 bg-[linear-gradient(to_top,rgb(9_9_9/0.85),rgb(9_9_9/0.1)_60%)]" />
                  <span className="relative mt-auto flex w-full items-end justify-between gap-4 p-6 text-white">
                    <span>
                      <span className={`block font-display font-bold tracking-[-0.02em] ${i === 0 ? "text-3xl md:text-4xl" : "text-xl"}`}>{e.label}</span>
                      <span className="mt-1 block text-[13px] text-white/70">{e.sub}</span>
                    </span>
                    <ArrowUpRight className="h-5 w-5 shrink-0 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* 6 · Become an artist: dark cinematic */}
      <section className="on-dark relative isolate overflow-hidden bg-ink text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/artist-singer.webp" alt="" loading="lazy" className="absolute inset-y-0 right-0 -z-10 h-full w-full object-cover opacity-50 md:w-3/5" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,#090909_35%,rgb(9_9_9/0.4)_75%,rgb(9_9_9/0.2))]" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-[5]">
          <StaffRibbon tone="light" height={230} amp={26} slope={-0.05} opacity={0.4} />
        </div>
        <div className="container-x py-24 md:py-36">
          <Reveal className="max-w-xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-white/60">For artists</p>
            <h2 className="display mt-5 text-5xl md:text-7xl">Your talent deserves a stage.</h2>
            <p className="mt-6 text-lg leading-relaxed text-white/75">Showcase your music, connect with churches and families across Andhra Pradesh and Telangana, and grow your ministry and performance opportunities.</p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link href="/become-an-artist" className="btn-light">Become an artist <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              <Link href="/login?role=artist" className="btn-outline-light">Artist sign in</Link>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 7 · Testimonials: real reviews only */}
      <section className="container-x py-24 md:py-32">
        <Reveal className="max-w-2xl">
          <p className="eyebrow">In their words</p>
          <h2 className="h2 mt-4">From families and churches who booked.</h2>
        </Reveal>
        {reviews && reviews.length > 0 ? (
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {reviews.slice(0, 3).map((r, i) => (
              <Reveal key={r.id} delay={i * 0.06} as="div" className="card flex flex-col p-8">
                <Quote className="h-6 w-6 text-muted" strokeWidth={1.4} aria-hidden />
                <blockquote className="mt-6 flex-1 font-display text-lg font-semibold leading-snug tracking-[-0.01em]">“{r.text}”</blockquote>
                <footer className="mt-8 border-t border-line pt-5 text-sm">
                  <p className="font-semibold">{r.author_name}</p>
                  <p className="text-muted">Booked <Link href={`/artists/${r.artist_slug}`} className="link">{r.artist_name}</Link> · {r.rating}/5</p>
                </footer>
              </Reveal>
            ))}
          </div>
        ) : (
          <Reveal className="mt-14 grid gap-8 border-y border-line py-14 md:grid-cols-12">
            <Quote className="h-8 w-8 text-muted md:col-span-1" strokeWidth={1.3} aria-hidden />
            <p className="font-display text-2xl font-semibold leading-snug tracking-[-0.015em] md:col-span-8 md:text-3xl">
              Reviews here come only from completed bookings, never from the artists or from us. The first ones will appear after this season&apos;s events.
            </p>
          </Reveal>
        )}
      </section>
    </>
  );
}
