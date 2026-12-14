import { ArrowRight, Award, BadgeCheck, CalendarCheck2, Church, Clock, Languages, MapPin, PlayCircle, ShieldCheck, Trophy, Truck, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Reveal } from "@/components/animation/Reveal";
import { AddToBooking } from "@/components/artist/AddToBooking";
import { ArtistCard } from "@/components/artist/ArtistCard";
import { AvailabilityCalendar } from "@/components/artist/AvailabilityCalendar";
import { Gallery } from "@/components/artist/Gallery";
import { SaveButton } from "@/components/artist/SaveButton";
import { Rating } from "@/components/ui";
import { mediaUrl, serverGet } from "@/lib/api";
import { fallbackPhoto, isSingerCategory, MUSICIAN_CATEGORIES } from "@/lib/catalog";
import { inr, minutesLabel } from "@/lib/format";
import { daysLabel, serverRules } from "@/lib/rules";
import type { ArtistCard as Card, ArtistDetail, Media, Paged } from "@/lib/types";
import { AudioTrack } from "./AudioTrack";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> };

const SONG_TYPES: Record<string, string> = {
  hymn: "Hymns", keerthana: "Keerthanalu", contemporary: "Contemporary worship", wedding: "Wedding songs",
  carol: "Christmas carols", gospel: "Gospel songs", instrumental: "Instrumental",
};
const LANGS: Record<string, string> = { te: "Telugu", en: "English", ta: "Tamil", hi: "Hindi", kn: "Kannada", ml: "Malayalam" };
const EVENTS: Record<string, string> = {
  church_wedding: "Church weddings", engagement: "Engagements", reception: "Receptions", gospel_meeting: "Gospel meetings",
  christmas: "Christmas programs", church_anniversary: "Church anniversaries", baptism: "Baptisms & dedications",
  prayer_meeting: "Prayer meetings", memorial: "Memorial services", worship_night: "Worship nights", convention: "Conventions",
};

async function load(slug: string) {
  return serverGet<ArtistDetail>(`/artists/${encodeURIComponent(slug)}/`, 60);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const a = await load(slug);
  if (!a) return { title: "Artist not found" };
  return {
    title: `${a.stage_name} · ${a.category_label} in ${a.base_city}`,
    description: a.tagline || `Book ${a.stage_name}, a verified ${a.category_label.toLowerCase()} from ${a.base_city}.`,
    openGraph: { images: a.photo ? [mediaUrl(a.photo)!] : [] },
  };
}

function youtubeId(url: string) {
  return url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/)?.[1] ?? null;
}

function Video({ m }: { m: Media }) {
  if (m.kind === "video" && m.file) {
    return (
      <figure className="overflow-hidden rounded-[14px] border border-line bg-ink">
        <video className="aspect-video w-full" src={mediaUrl(m.file)!} controls preload="metadata" playsInline />
        {m.caption && <figcaption className="bg-white p-4 text-sm text-charcoal">{m.caption}</figcaption>}
      </figure>
    );
  }
  const id = youtubeId(m.url);
  if (!id) {
    return (
      <a href={m.url} target="_blank" rel="noopener noreferrer" className="card flex items-center gap-3 p-5 hover:border-ink">
        <PlayCircle className="h-6 w-6" strokeWidth={1.5} aria-hidden /><span className="text-sm font-medium">{m.caption || "Watch performance"}</span>
      </a>
    );
  }
  return (
    <figure className="overflow-hidden rounded-[14px] border border-line">
      <iframe className="aspect-video w-full" src={`https://www.youtube-nocookie.com/embed/${id}`} title={m.caption || "Performance video"}
        allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen loading="lazy" />
      {m.caption && <figcaption className="p-4 text-sm text-charcoal">{m.caption}</figcaption>}
    </figure>
  );
}

function Section({ id, eyebrow, title, children }: { id?: string; eyebrow: string; title: string; children: React.ReactNode }) {
  return (
    <Reveal as="section" className="border-t border-line pt-10">
      {id && <div id={id} className="scroll-mt-28" />}
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="h3 mt-3 text-2xl md:text-3xl">{title}</h2>
      <div className="mt-6">{children}</div>
    </Reveal>
  );
}

export default async function ArtistPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const a = await load(slug);
  if (!a) notFound();
  const singer = isSingerCategory(a.category);
  const [related, musicians, rules] = await Promise.all([
    serverGet<Paged<Card>>(`/artists/?category=${a.category}&exclude=${a.slug}`, 120),
    // Only offer "add musicians" once there are musicians to add.
    singer ? serverGet<Paged<Card>>(`/artists/?category=${MUSICIAN_CATEGORIES.join(",")}&page_size=1`, 300) : Promise.resolve(null),
    serverRules(),
  ]);
  const hasMusicians = (musicians?.count ?? 0) > 0;
  const relatedList = (related?.results.length ? related.results : (await serverGet<Paged<Card>>(`/artists/?exclude=${a.slug}`, 120))?.results ?? []).slice(0, 3);

  const carry = new URLSearchParams();
  for (const k of ["date", "time", "event_type", "district"]) if (sp[k]) carry.set(k, sp[k]!);
  const bookHref = (pkg?: number) => {
    const q = new URLSearchParams(carry);
    if (pkg) q.set("package", String(pkg));
    return `/book/${a.slug}${q.toString() ? `?${q}` : ""}`;
  };
  const photo = mediaUrl(a.photo) || fallbackPhoto(a.category);
  const songsByType = a.repertoire.reduce<Record<string, string[]>>((acc, r) => {
    (acc[r.song_type] ??= []).push(r.title);
    return acc;
  }, {});
  const videos = a.media.filter((m) => m.kind === "video_link" || (m.kind === "video" && m.file));
  const audio = a.media.filter((m) => m.kind === "audio" && m.file);
  const demoTitle = singer ? "Singing demo" : "Playing demo";
  const achievements = a.achievements.split("\n").map((x) => x.trim()).filter(Boolean);
  const hasHighlights = Boolean(a.biggest_event || a.performed_with || achievements.length || a.years_experience);
  const images = a.media.filter((m) => m.kind === "image" && m.file).map((m) => ({ src: mediaUrl(m.file)!, alt: m.caption || `${a.stage_name} performing` }));
  const featured = a.is_featured;
  const saveData = { slug: a.slug, stage_name: a.stage_name, category_label: a.category_label, photo: a.photo, base_city: a.base_city, district: a.district, starting_price: a.starting_price, is_featured: a.is_featured };

  return (
    <>
      {/* Hero: large artist photograph */}
      <section className="on-dark relative isolate overflow-hidden bg-ink text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo} alt={a.photo ? a.stage_name : ""} className="absolute inset-0 -z-10 h-full w-full object-cover opacity-70" fetchPriority="high" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,#090909_5%,rgb(9_9_9/0.55)_50%,rgb(9_9_9/0.2))]" />
        <div className="container-x flex min-h-[460px] flex-col justify-end pb-12 pt-24 md:min-h-[560px] md:pb-16">
          <div className="flex flex-wrap items-center gap-2">
            {featured && <span className="badge-featured">Featured artist</span>}
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-semibold text-ink"><BadgeCheck className="h-3.5 w-3.5" aria-hidden />Verified by Prazio</span>
          </div>
          <h1 className="display mt-6 text-5xl md:text-7xl lg:text-8xl">{a.stage_name}</h1>
          <p className="mt-4 max-w-2xl text-lg text-white/80">{a.tagline || a.category_label}</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-white/80">
            <span>{a.category_label}{a.group_size > 1 ? ` · ${a.group_size} members` : ""}</span>
            <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" strokeWidth={1.6} aria-hidden />{a.base_city}, {a.district}</span>
            <Rating value={Number(a.rating_avg)} count={a.rating_count} className="text-white" />
          </div>
        </div>
      </section>

      <div className="container-x grid gap-12 py-12 lg:grid-cols-[1fr_380px] lg:gap-16 lg:py-16">
        <div className="min-w-0 space-y-12">
          {/* Quick facts */}
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-line bg-line md:grid-cols-4">
            {[
              ["Experience", a.years_experience ? `${a.years_experience} years` : "—", Clock],
              ["Events completed", String(a.completed_bookings), CalendarCheck2],
              // The score starts at a default for every artist, so it only means something after real events.
              ["Reliability", a.completed_bookings > 0 ? `${Math.round(Number(a.reliability_score))}/100` : "New on Prazio", ShieldCheck],
              ["Languages", a.languages.map((l) => LANGS[l] ?? l).join(", ") || "—", Languages],
            ].map(([k, v, Icon]) => {
              const I = Icon as typeof Clock;
              return (
                <div key={k as string} className="bg-white p-5">
                  <I className="h-5 w-5" strokeWidth={1.5} aria-hidden />
                  <dt className="mt-4 text-xs text-muted">{k as string}</dt>
                  <dd className="mt-1 font-semibold">{v as string}</dd>
                </div>
              );
            })}
          </dl>

          {(videos.length > 0 || audio.length > 0) ? (
            <Section id="demo" eyebrow="Demo" title={demoTitle}>
              {videos.length > 0 && <div className="grid gap-6 md:grid-cols-2">{videos.map((m) => <Video key={m.id} m={m} />)}</div>}
              {audio.length > 0 && <div className={`space-y-3 ${videos.length ? "mt-6" : ""}`}>{audio.map((m) => <AudioTrack key={m.id} src={mediaUrl(m.file)!} title={m.caption || (singer ? "Singing sample" : "Playing sample")} />)}</div>}
            </Section>
          ) : (
            <Section id="demo" eyebrow="Demo" title={demoTitle}>
              <p className="text-[15px] text-charcoal">{a.stage_name} has not added a demo yet. Our team heard their audition during verification.</p>
            </Section>
          )}

          {hasHighlights && (
            <Section eyebrow="Career" title="Experience and highlights">
              <dl className="grid gap-px overflow-hidden rounded-[14px] border border-line bg-line sm:grid-cols-2">
                <div className="bg-white p-5"><dt className="flex items-center gap-2 text-xs text-muted"><Clock className="h-4 w-4" strokeWidth={1.5} aria-hidden />Years of experience</dt><dd className="price mt-2 text-3xl">{a.years_experience || "—"}</dd></div>
                <div className="bg-white p-5"><dt className="flex items-center gap-2 text-xs text-muted"><Trophy className="h-4 w-4" strokeWidth={1.5} aria-hidden />Biggest event</dt><dd className="mt-2 font-semibold leading-snug">{a.biggest_event || "—"}</dd>{a.biggest_audience ? <dd className="mt-1 text-sm text-muted">Audience of about {a.biggest_audience.toLocaleString("en-IN")}</dd> : null}</div>
              </dl>
              {a.performed_with && <p className="mt-6 flex gap-3 text-[15px] text-charcoal"><Users className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.5} aria-hidden /><span><span className="font-semibold text-ink">Performed with: </span>{a.performed_with}</span></p>}
              {achievements.length > 0 && (
                <ul className="mt-5 space-y-2">
                  {achievements.map((x) => <li key={x} className="flex gap-3 text-[15px] text-charcoal"><Award className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.5} aria-hidden />{x}</li>)}
                </ul>
              )}
              <p className="mt-5 text-xs text-muted">Shared by the artist and checked by our team during verification.</p>
            </Section>
          )}

          {a.bio && (
            <Section eyebrow="Introduction" title={`About ${a.stage_name}`}>
              <p className="whitespace-pre-line text-[17px] leading-[1.75] text-charcoal">{a.bio}</p>
            </Section>
          )}

          <Section eyebrow="Event experience" title="Performs at">
            <ul className="flex flex-wrap gap-2">
              {a.event_types.map((e) => <li key={e} className="badge h-9 px-4 text-[13px]">{EVENTS[e] ?? e}</li>)}
            </ul>
            <ul className="mt-6 grid gap-4 text-sm text-charcoal md:grid-cols-2">
              <li className="flex gap-3"><Truck className="h-5 w-5 shrink-0" strokeWidth={1.5} aria-hidden /><span>{a.serves_all_districts ? "Travels to every district in Andhra Pradesh and Telangana." : `Serves ${a.districts_served.join(", ") || a.district}.`}{a.accepts_out_of_state ? " Accepts verified requests from other states." : ""}</span></li>
              {a.equipment_provided && <li className="flex gap-3"><Users className="h-5 w-5 shrink-0" strokeWidth={1.5} aria-hidden /><span>Brings: {a.equipment_provided}</span></li>}
              {a.home_church && <li className="flex gap-3"><Church className="h-5 w-5 shrink-0" strokeWidth={1.5} aria-hidden /><span>Home church: {a.home_church}</span></li>}
            </ul>
          </Section>

          {images.length > 0 && <Section eyebrow="Portfolio" title="Gallery"><Gallery images={images} /></Section>}

          {Object.keys(songsByType).length > 0 && (
            <Section eyebrow="Listen" title="Repertoire">
              {Object.keys(songsByType).length > 0 && (
                <dl className="grid gap-x-10 gap-y-6 md:grid-cols-2">
                  {Object.entries(songsByType).map(([type, titles]) => (
                    <div key={type} className="border-b border-line pb-4">
                      <dt className="font-semibold">{SONG_TYPES[type] ?? type}</dt>
                      <dd className="mt-1 text-sm text-charcoal">{titles.filter(Boolean).join(" · ") || "On request"}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </Section>
          )}

          <Section id="packages" eyebrow="Pricing" title="Booking packages">
            <ul className="space-y-3">
              {a.packages.map((p, i) => (
                <li key={p.id} className={`${featured && i === 0 ? "card-featured" : "card"} flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between md:p-6`}>
                  <div>
                    <p className="font-display text-lg font-bold">{p.name}</p>
                    <p className="mt-1 text-sm text-charcoal">{minutesLabel(p.duration_minutes)}{p.event_types.length > 0 && ` · ${p.event_types.map((e) => EVENTS[e] ?? e).join(", ")}`}</p>
                    {p.inclusions && <p className="mt-2 text-sm text-muted">{p.inclusions}</p>}
                  </div>
                  <div className="flex items-center justify-between gap-5 md:justify-end">
                    <p className="price text-2xl">{inr(p.price)}</p>
                    <AddToBooking artist={a} packageId={p.id} size="sm" />
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[13px] text-muted">Travel is charged per km from {a.base_city} and shown in full before you pay. Need something different? <Link href="/event-request" className="link">Request a custom quote</Link>.</p>
          </Section>

          <Section id="availability" eyebrow="Calendar" title="Availability">
            <AvailabilityCalendar slug={a.slug} bookHref={bookHref()} />
          </Section>

          <Section eyebrow="Reviews" title={a.rating_count ? `${Number(a.rating_avg).toFixed(1)} from ${a.rating_count} review${a.rating_count === 1 ? "" : "s"}` : "Reviews"}>
            {a.reviews.length === 0 ? (
              <p className="text-[15px] text-charcoal">No reviews yet. Reviews come only from customers who completed a booking.</p>
            ) : (
              <ul className="divide-y divide-line">
                {a.reviews.map((r) => (
                  <li key={r.id} className="py-6 first:pt-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">{r.author_name} <span className="font-normal text-muted">· {EVENTS[r.event_type] ?? r.event_type}</span></p>
                      <Rating value={r.rating} />
                    </div>
                    {r.text && <p className="mt-3 leading-relaxed text-charcoal">{r.text}</p>}
                    {(r.punctuality || r.conduct) && <p className="mt-2 text-xs text-muted">{r.punctuality ? `Punctuality ${r.punctuality}/5` : ""}{r.punctuality && r.conduct ? " · " : ""}{r.conduct ? `Conduct ${r.conduct}/5` : ""}</p>}
                    {r.artist_reply && <p className="mt-4 border-l-2 border-ink pl-4 text-sm text-charcoal"><span className="font-semibold">Reply from {a.stage_name}:</span> {r.artist_reply}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        {/* Sticky booking panel (desktop) */}
        <aside className="hidden lg:block">
          <div className={`${featured ? "card-featured" : "card"} sticky top-24 p-6`}>
            <p className="text-sm text-muted">Starting from</p>
            <p className="price mt-1 text-4xl">{a.starting_price ? inr(a.starting_price) : "—"}</p>
            <p className="mt-1 text-xs text-muted">plus travel and a small service fee</p>
            <AddToBooking artist={a} featured={featured} className="mt-6 w-full" />
            <div className="mt-3 flex gap-2">
              <a href="#packages" className="btn-secondary btn-sm flex-1">View packages</a>
              <SaveButton artist={saveData} variant="inline" />
            </div>
            {(!singer || hasMusicians) && (
              <Link href={singer ? "/musicians" : "/singers"} className="mt-5 flex items-center justify-between rounded-xl bg-paper px-4 py-3 text-sm font-medium hover:bg-line">
                {singer ? "Add keyboard, pads, drums or violin" : "Pair with a singer"}<ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            )}
            <ul className="mt-6 space-y-3 border-t border-line pt-6 text-[13px] text-charcoal">
              <li className="flex gap-2.5"><ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.6} aria-hidden />Free cancellation up to {daysLabel(rules.free_cancel_hours)} before the event</li>
              <li className="flex gap-2.5"><ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.6} aria-hidden />Full refund if the artist declines or we cannot verify the event</li>
              <li className="flex gap-2.5"><ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.6} aria-hidden />Pay the advance or the full amount at checkout</li>
            </ul>
          </div>
        </aside>
      </div>

      {relatedList.length > 0 && (
        <section className="bg-paper py-20">
          <div className="container-x">
            <div className="flex items-end justify-between gap-6">
              <div><p className="eyebrow">You may also like</p><h2 className="h2 mt-3">Related artists</h2></div>
              <Link href="/artists" className="link hidden text-sm sm:inline">Explore all</Link>
            </div>
            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{relatedList.map((r) => <ArtistCard key={r.id} artist={r} />)}</div>
          </div>
        </section>
      )}

      {/* Sticky booking action (mobile) */}
      <div className="fixed inset-x-0 bottom-[var(--tabbar-h,0px)] z-30 border-t border-line bg-white/95 p-3 backdrop-blur-xl md:bottom-0 lg:hidden">
        <div className="container-x flex items-center justify-between gap-4 !px-2">
          <div>
            <p className="text-xs text-muted">From</p>
            <p className="price text-lg">{a.starting_price ? inr(a.starting_price) : "—"}</p>
          </div>
          <AddToBooking artist={a} featured={featured} className="flex-1 sm:flex-none" />
        </div>
      </div>
      <div className="h-20 lg:hidden" aria-hidden />
    </>
  );
}
