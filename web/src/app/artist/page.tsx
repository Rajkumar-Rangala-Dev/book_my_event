"use client";

import { ArrowUpRight, BadgeCheck, Check, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert, Loading, LoadError, Rating, StatusBadge } from "@/components/ui";
import { api, mediaUrl } from "@/lib/api";
import { fallbackPhoto } from "@/lib/catalog";
import { dateTime, inr } from "@/lib/format";
import type { Booking, Media, Package, Paged } from "@/lib/types";
import { useMyProfile } from "@/lib/useProfile";

const STATUS: Record<string, [string, string]> = {
  not_submitted: ["Not submitted", "Finish your profile and submit it for verification to go live."],
  pending: ["Under review", "Our team is checking your ID, reference and audition. We will notify you."],
  changes_requested: ["Changes requested", "Please update your details and submit again."],
  approved: ["Live", "Customers can find and book you."],
  rejected: ["Not approved", "Contact support if you think this is a mistake."],
};

export default function ArtistHome() {
  const router = useRouter();
  const { profile, missing, loading, error, reload } = useMyProfile();
  const [packages, setPackages] = useState<Package[]>([]);
  const [media, setMedia] = useState<Media[]>([]);
  const [requests, setRequests] = useState<Booking[]>([]);
  const [upcoming, setUpcoming] = useState<Booking[]>([]);

  useEffect(() => {
    if (missing) router.replace("/artist/profile");
  }, [missing, router]);

  useEffect(() => {
    if (!profile) return;
    api<Package[]>("/artist/packages/").then(setPackages).catch(() => {});
    api<Media[]>("/artist/media/").then(setMedia).catch(() => {});
    api<Paged<Booking>>("/bookings/", { query: { when: "upcoming" } }).then((r) => {
      setRequests(r.results.filter((b) => b.status === "pending" && b.artist_response === "pending"));
      setUpcoming(r.results.filter((b) => ["confirmed", "fully_paid", "in_progress"].includes(b.status)));
    }).catch(() => {});
  }, [profile]);

  if (error && !profile) return <LoadError message={error} onRetry={reload} />;
  if (loading || !profile) return <Loading label="Loading your studio" />;
  const [statusLabel, statusText] = STATUS[profile.verification_status] ?? [profile.verification_status, ""];
  const live = profile.verification_status === "approved";
  const checklist = [
    { done: Boolean(profile.photo), label: "Add a profile photo", href: "/artist/profile" },
    { done: packages.length > 0, label: "Add at least one package", href: "/artist/music" },
    { done: media.length > 0, label: "Add a photo, recording or video", href: "/artist/music" },
    { done: profile.has_id_document, label: "Submit ID, reference and payout details", href: "/artist/verification" },
    { done: profile.deposit_ok, label: "Security deposit (when required)", href: "/artist/earnings" },
  ];

  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-center gap-6 border-b border-line pb-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={mediaUrl(profile.photo) || fallbackPhoto(profile.category)} alt="" className="h-20 w-20 rounded-full object-cover" />
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Artist studio</p>
          <h1 className="h2 mt-2">{profile.stage_name}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span className={live ? "badge-dark" : "badge"}>{live && <BadgeCheck className="h-3.5 w-3.5" aria-hidden />}{statusLabel}</span>
            <span className="text-charcoal">{statusText}</span>
          </p>
          {profile.review_notes && !live && <p className="mt-2 text-sm text-danger">Note from our team: {profile.review_notes}</p>}
        </div>
        {live && <Link href={`/artists/${profile.slug}`} className="btn-secondary btn-sm">View public profile <ExternalLink className="h-4 w-4" aria-hidden /></Link>}
      </header>

      {!profile.deposit_ok && (
        <Alert tone="warn">A security deposit of {inr(profile.required_deposit)} is required before you can accept new bookings. <Link href="/artist/earnings" className="link">Pay deposit</Link></Alert>
      )}

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-line bg-line xl:grid-cols-4">
        <div className="bg-white p-5"><dt className="text-xs text-muted">Reliability</dt><dd className="price mt-2 text-3xl">{Math.round(Number(profile.reliability_score))}<span className="text-base text-muted">/100</span></dd>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-ink" style={{ width: `${Math.min(100, Number(profile.reliability_score))}%` }} /></div></div>
        <div className="bg-white p-5"><dt className="text-xs text-muted">Rating</dt><dd className="mt-2"><Rating value={Number(profile.rating_avg)} count={profile.rating_count} className="text-2xl [&_svg]:h-6 [&_svg]:w-6" /></dd></div>
        <div className="bg-white p-5"><dt className="text-xs text-muted">Events completed</dt><dd className="price mt-2 text-3xl">{profile.completed_bookings}</dd></div>
        <div className="bg-white p-5"><dt className="text-xs text-muted">Strikes in 12 months</dt><dd className="price mt-2 text-3xl">{profile.active_strikes}<span className="text-base text-muted">/3</span></dd><p className="mt-1 text-xs text-muted">3 strikes suspend the account</p></div>
      </dl>

      {!live && (
        <section className="card p-6 md:p-8">
          <h2 className="h3">Get ready to go live</h2>
          <ul className="mt-5 divide-y divide-line">
            {checklist.map((c) => (
              <li key={c.label}>
                <Link href={c.href} className="flex items-center gap-4 py-3.5 hover:text-ink">
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full ${c.done ? "bg-ink text-white" : "border border-line"}`}>{c.done && <Check className="h-3.5 w-3.5" aria-hidden />}</span>
                  <span className={`flex-1 text-sm ${c.done ? "text-muted line-through" : "font-medium"}`}>{c.label}</span>
                  <ArrowUpRight className="h-4 w-4 text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <div className="flex items-center justify-between"><h2 className="h3">Requests waiting for you</h2><Link href="/artist/bookings" className="link text-sm">All bookings</Link></div>
        {requests.length === 0 ? <p className="mt-3 text-sm text-charcoal">No new requests right now.</p> : (
          <ul className="mt-4 space-y-3">
            {requests.map((b) => (
              <li key={b.id}>
                <Link href={`/artist/bookings/${b.id}`} className="card flex flex-wrap items-center justify-between gap-4 border-ink p-5">
                  <span><span className="block font-semibold">{b.event_type_label} · {b.customer.name}</span><span className="text-[13px] text-muted">{dateTime(b.start_at)} · {b.venue_name}</span></span>
                  <span className="text-right"><span className="price block text-lg">{inr(b.package_price)}</span><span className="text-xs font-semibold">Answer by {dateTime(b.artist_deadline)}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="h3">Coming up</h2>
        {upcoming.length === 0 ? <p className="mt-3 text-sm text-charcoal">No confirmed events yet.</p> : (
          <ul className="mt-4 space-y-3">
            {upcoming.map((b) => (
              <li key={b.id}>
                <Link href={`/artist/bookings/${b.id}`} className="card flex flex-wrap items-center justify-between gap-4 p-5 hover:border-ink">
                  <span><span className="block font-semibold">{b.event_type_label}</span><span className="text-[13px] text-muted">{dateTime(b.start_at)} · {b.venue_name}</span></span>
                  <StatusBadge status={b.status} label={b.status_label} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
