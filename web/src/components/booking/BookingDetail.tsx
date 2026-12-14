"use client";

import { AlertTriangle, CalendarDays, Check, CircleDot, Loader2, Lock, MapPin, MapPinned, Phone, Star } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Alert, Countdown, Field, Loading, StatusBadge } from "@/components/ui";
import { api, ApiError, mediaUrl, newIdempotencyKey } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fallbackPhoto } from "@/lib/catalog";
import { dateTime, inr } from "@/lib/format";
import { useMeta } from "@/lib/meta";
import { payOrder } from "@/lib/payments";
import { daysLabel, rulesOf } from "@/lib/rules";
import type { Booking, PaymentOrder } from "@/lib/types";

const SUB_LABEL: Record<string, string> = {
  pending: "In progress", approved: "Verified", rejected: "Not verified", accepted: "Accepted", declined: "Declined", expired: "No response",
};
type Preview = Record<string, string | boolean | number | null>;
type Panel = "" | "cancel" | "dispute" | "review" | "noshow" | "decline";

function Sub({ label, value, done, note }: { label: string; value: string; done: boolean; note?: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${done ? "bg-ink text-white" : "border border-line"}`}>
        {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Loader2 className="h-3.5 w-3.5 animate-spin text-muted" aria-hidden />}
      </span>
      <div>
        <p className="text-xs text-muted">{label}</p>
        <p className="font-semibold">{value}</p>
        {note && <div className="mt-1 text-xs text-muted">{note}</div>}
      </div>
    </div>
  );
}

export function BookingDetail({ id, as }: { id: string; as: "customer" | "artist" }) {
  const { user } = useAuth();
  const freeCancel = daysLabel(rulesOf(useMeta()).free_cancel_hours);
  const [b, setB] = useState<Booking | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel>("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [text, setText] = useState("");
  const [rating, setRating] = useState(5);
  const [now] = useState(() => Date.now());

  const load = useCallback(() => api<Booking>(`/bookings/${id}/`).then(setB).catch((e) => setError(e instanceof ApiError ? e.message : "Could not load booking.")), [id]);
  useEffect(() => {
    api<Booking>(`/bookings/${id}/`).then(setB).catch((e) => setError(e instanceof ApiError ? e.message : "Could not load booking."));
  }, [id]);

  // Refresh while waiting for something to change.
  useEffect(() => {
    if (!b || !["held", "pending"].includes(b.status)) return;
    const t = window.setInterval(load, 20000);
    return () => window.clearInterval(t);
  }, [b, load]);

  async function run(fn: () => Promise<unknown>, success?: string) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await fn();
      if (success) setNotice(success);
      setPanel("");
      setText("");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const pay = () => run(async () => {
    const order = await api<PaymentOrder>(`/bookings/${id}/pay`, { method: "POST", idempotencyKey: newIdempotencyKey() });
    await payOrder(order, { name: user?.full_name, phone: user?.phone, description: `${order.kind} for ${b?.reference}` });
  }, "Payment received. Thank you.");

  async function openCancel() {
    setPanel("cancel");
    setPreview(null);
    try {
      setPreview(await api<Preview>(`/bookings/${id}/cancel-preview`));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load the cancellation details.");
    }
  }

  function checkIn() {
    if (!navigator.geolocation) {
      setError("Your browser cannot share location. Try another browser or the mobile app.");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => run(() => api(`/bookings/${id}/check-in`, { body: { lat: pos.coords.latitude.toFixed(6), lng: pos.coords.longitude.toFixed(6) } }), "Checked in. Have a blessed performance."),
      () => {
        setBusy(false);
        setError("We need your location to check you in at the venue. Allow location access and try again.");
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  if (!b) return error ? <Alert tone="error">{error}</Alert> : <Loading label="Loading booking" />;

  const isCustomer = as === "customer";
  const started = new Date(b.start_at).getTime() <= now;
  const canCancel = isCustomer
    ? ["held", "pending", "confirmed", "fully_paid"].includes(b.status)
    : (b.status === "pending" && b.artist_response === "accepted") || ["confirmed", "fully_paid"].includes(b.status);
  const photo = mediaUrl(b.artist.photo) || fallbackPhoto("");

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_380px] lg:gap-12">
      <div className="min-w-0 space-y-6">
        <header className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-6 py-4">
            <StatusBadge status={b.status} label={b.status_label} />
            <span className="font-mono text-xs text-muted">{b.reference}</span>
            {b.is_out_of_state && <span className="badge">Out of state</span>}
          </div>
          <div className="p-6 md:p-8">
            <h1 className="h2">{b.event_type_label}</h1>
            <p className="mt-4 flex items-center gap-2 text-[15px]"><CalendarDays className="h-4 w-4" strokeWidth={1.6} aria-hidden />{dateTime(b.start_at)}</p>
            <p className="mt-1.5 flex items-start gap-2 text-[15px] text-charcoal"><MapPin className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.6} aria-hidden />{b.venue_name}, {b.venue_address}{b.district_name ? `, ${b.district_name}` : ""}</p>
            <div className="mt-6 flex items-center gap-3 border-t border-line pt-6">
              {isCustomer ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo} alt="" className="h-12 w-12 rounded-full object-cover" />
                  <div>
                    <Link href={`/artists/${b.artist.slug}`} className="font-semibold hover:underline">{b.artist.stage_name}</Link>
                    <p className="text-[13px] text-muted">{b.artist.category} · {b.package_name}</p>
                  </div>
                  {b.artist.phone && <a href={`tel:${b.artist.phone}`} className="btn-secondary btn-sm ml-auto"><Phone className="h-4 w-4" aria-hidden />Call</a>}
                </>
              ) : (
                <div className="flex w-full flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold">{b.customer.name} {b.customer.verified && <span className="badge-dark ml-2 h-6 text-[11px]">Verified customer</span>}</p>
                    <p className="text-[13px] text-muted">{b.package_name}{b.customer.phone ? "" : " · contact details unlock after confirmation"}</p>
                  </div>
                  {b.customer.phone && <a href={`tel:${b.customer.phone}`} className="btn-secondary btn-sm"><Phone className="h-4 w-4" aria-hidden />{b.customer.phone}</a>}
                </div>
              )}
            </div>
          </div>
        </header>

        {notice && <Alert tone="success">{notice}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}

        {b.order && isCustomer && (
          <div className="panel flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
            <span>Part of booking <b>{b.order.reference}</b> with other artists for this event ({b.order.plan === "full" ? "paid in full" : "advance plan"}).</span>
            <Link href={`/orders/${b.order.id}`} className="btn-secondary btn-sm">View whole booking</Link>
          </div>
        )}
        {b.status === "held" && isCustomer && b.hold_expires_at && b.order && (
          <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
            <Countdown until={b.hold_expires_at} label="Hold expires in" onExpire={load} />
            <Link href={`/orders/${b.order.id}`} className="btn-primary"><Lock className="h-4 w-4" aria-hidden />Pay for the whole booking</Link>
          </div>
        )}
        {b.status === "held" && isCustomer && b.hold_expires_at && !b.order && (
          <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
            <Countdown until={b.hold_expires_at} label="Hold expires in" onExpire={load} />
            <button type="button" className="btn-primary" disabled={busy} onClick={pay}><Lock className="h-4 w-4" aria-hidden />Pay advance {inr(b.advance_amount)}</button>
          </div>
        )}

        {b.status === "pending" && (
          <div className="card p-6">
            <p className="font-semibold">Waiting for two confirmations</p>
            <div className="mt-5 grid gap-6 sm:grid-cols-2">
              <Sub label="Event verification" value={SUB_LABEL[b.verification_status]} done={b.verification_status === "approved"}
                note={<>
                  {b.verification_deadline && b.verification_status === "pending" && <>By {dateTime(b.verification_deadline)}</>}
                  {isCustomer && b.verification_status === "pending" && user && !user.is_verified_customer && <p className="mt-1"><Link href="/account" className="link text-ink">Complete your ID verification</Link> so we can confirm.</p>}
                </>} />
              <Sub label="Artist response" value={SUB_LABEL[b.artist_response]} done={b.artist_response === "accepted"}
                note={b.artist_deadline && b.artist_response === "pending" ? <>By {dateTime(b.artist_deadline)}</> : undefined} />
            </div>
            {!isCustomer && b.artist_response === "pending" && (
              <div className="mt-6 flex flex-wrap gap-3 border-t border-line pt-6">
                <button type="button" className="btn-primary" disabled={busy} onClick={() => run(() => api(`/bookings/${id}/respond`, { body: { accept: true } }), "You accepted. We will confirm once the event is verified.")}><Check className="h-4 w-4" aria-hidden />Accept booking</button>
                <button type="button" className="btn-secondary" disabled={busy} onClick={() => setPanel("decline")}>Decline</button>
              </div>
            )}
          </div>
        )}

        {b.status === "confirmed" && isCustomer && Number(b.balance_amount) > 0 && (
          <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
            <div>
              <p className="text-xs text-muted">Balance due</p>
              <p className="price text-2xl">{inr(b.balance_amount)}</p>
              <p className="mt-1 text-xs text-muted">Pay by {dateTime(b.balance_due_at)}. If unpaid, the booking is cancelled and the advance is kept.</p>
            </div>
            <button type="button" className="btn-primary" disabled={busy} onClick={pay}>Pay balance</button>
          </div>
        )}

        {!isCustomer && ["confirmed", "fully_paid"].includes(b.status) && (
          <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
            <div className="max-w-md">
              <p className="font-semibold">Event day check-in</p>
              <p className="mt-1 text-sm text-charcoal">Check in when you reach the venue. It opens 4 hours before the start and uses your location.</p>
            </div>
            <button type="button" className="btn-primary" disabled={busy} onClick={checkIn}><MapPinned className="h-4 w-4" aria-hidden />Check in at venue</button>
          </div>
        )}

        {isCustomer && ["in_progress", "fully_paid", "confirmed"].includes(b.status) && started && (
          <div className="card flex flex-wrap gap-3 p-6">
            {["in_progress", "fully_paid"].includes(b.status) && (
              <button type="button" className="btn-primary" disabled={busy} onClick={() => run(() => api(`/bookings/${id}/complete`, { method: "POST" }), "Thank you. The event is marked complete.")}><Check className="h-4 w-4" aria-hidden />The event went well</button>
            )}
            {!b.checked_in_at && b.status !== "in_progress" && <button type="button" className="btn-danger" disabled={busy} onClick={() => setPanel("noshow")}>The artist did not come</button>}
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          {["in_progress", "completed"].includes(b.status) && !b.open_dispute && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => setPanel("dispute")}><AlertTriangle className="h-4 w-4" aria-hidden />Report a problem</button>
          )}
          {isCustomer && ["completed", "paid_out", "resolved"].includes(b.status) && !b.has_review && (
            <button type="button" className="btn-primary btn-sm" onClick={() => setPanel("review")}><Star className="h-4 w-4" aria-hidden />Review {b.artist.stage_name}</button>
          )}
        </div>

        <AnimatePresence>
          {panel && (
            <motion.div key={panel} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.2 }} className="card space-y-5 p-6">
              {panel === "cancel" && (
                <>
                  <h3 className="h3">Cancel this booking?</h3>
                  {!preview ? <Loading label="Calculating" /> : isCustomer ? (
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <p className="col-span-2 text-charcoal">{preview.free ? `You are cancelling more than ${freeCancel} before the event, so there is no fee.` : `You are within ${freeCancel} of the event, so the advance is kept as a cancellation fee.`}</p>
                      <div className="panel p-4"><p className="text-xs text-muted">Fee</p><p className="price text-lg">{inr(String(preview.fee))}</p></div>
                      <div className="panel p-4"><p className="text-xs text-muted">Refund</p><p className="price text-lg">{inr(String(preview.refund))}</p></div>
                    </div>
                  ) : (
                    <p className="text-sm text-charcoal">
                      {preview.penalty_reason ? <>You are within {freeCancel} of the event. A penalty of <b className="text-ink">{inr(String(preview.penalty))}</b> and one strike will apply.</> : `You are cancelling more than ${freeCancel} before the event, so there is no penalty.`} The customer receives a full refund.
                    </p>
                  )}
                  <Field label={isCustomer ? "Reason (optional)" : "Reason, shared with the customer"} htmlFor="reason">
                    <textarea id="reason" className="input min-h-20" maxLength={255} value={text} onChange={(e) => setText(e.target.value)} />
                  </Field>
                  <div className="flex flex-wrap gap-3">
                    <button type="button" className="btn-danger" disabled={busy || !preview || (!isCustomer && !text.trim())} onClick={() => run(() => api(`/bookings/${id}/cancel`, { body: { reason: text } }), "Booking cancelled.")}>Yes, cancel booking</button>
                    <button type="button" className="btn-secondary" onClick={() => setPanel("")}>Keep booking</button>
                  </div>
                </>
              )}
              {panel === "decline" && (
                <>
                  <h3 className="h3">Decline this request</h3>
                  <Field label="Reason (optional, shared with the customer)" htmlFor="decline"><input id="decline" className="input" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} /></Field>
                  <div className="flex gap-3">
                    <button type="button" className="btn-danger" disabled={busy} onClick={() => run(() => api(`/bookings/${id}/respond`, { body: { accept: false, reason: text } }), "Declined. The customer will be refunded.")}>Decline request</button>
                    <button type="button" className="btn-secondary" onClick={() => setPanel("")}>Back</button>
                  </div>
                </>
              )}
              {panel === "noshow" && (
                <>
                  <h3 className="h3">Report a no-show</h3>
                  <p className="text-sm text-charcoal">Our team reviews this quickly. If confirmed, you receive a full refund.</p>
                  <Field label="What happened?" htmlFor="noshow"><textarea id="noshow" className="input min-h-20" maxLength={255} value={text} onChange={(e) => setText(e.target.value)} /></Field>
                  <button type="button" className="btn-danger" disabled={busy} onClick={() => run(() => api(`/bookings/${id}/no-show`, { body: { details: text } }), "Reported. Our team will contact you.")}>Report no-show</button>
                </>
              )}
              {panel === "dispute" && (
                <>
                  <h3 className="h3">Report a problem</h3>
                  <p className="text-sm text-charcoal">The payout is paused while our team reviews and speaks with both sides.</p>
                  <Field label="Describe the problem" hint="At least 10 characters" htmlFor="dispute"><textarea id="dispute" className="input min-h-28" maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} /></Field>
                  <button type="button" className="btn-primary" disabled={busy || text.trim().length < 10} onClick={() => run(() => api(`/bookings/${id}/dispute`, { body: { reason: text } }), "Submitted. Our team will contact both sides.")}>Submit</button>
                </>
              )}
              {panel === "review" && (
                <>
                  <h3 className="h3">How was {b.artist.stage_name}?</h3>
                  <div className="flex gap-1" role="radiogroup" aria-label="Rating">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => setRating(n)} className="p-1">
                        <Star className={`h-7 w-7 ${n <= rating ? "text-ink" : "text-line"}`} fill="currentColor" strokeWidth={0} />
                      </button>
                    ))}
                  </div>
                  <Field label="Your review (optional)" htmlFor="review"><textarea id="review" className="input min-h-24" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></Field>
                  <button type="button" className="btn-primary" disabled={busy} onClick={() => run(() => api(`/bookings/${id}/review`, { body: { rating, text } }), "Thank you for your review.")}>Submit review</button>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <section className="card p-6">
          <h2 className="font-semibold">Booking history</h2>
          <ol className="mt-5 space-y-5">
            {b.timeline.map((e, i) => (
              <li key={i} className="relative flex gap-4">
                {i < b.timeline.length - 1 && <span aria-hidden className="absolute left-[7px] top-5 h-full w-px bg-line" />}
                <CircleDot className="relative h-4 w-4 shrink-0 bg-white" strokeWidth={2} aria-hidden />
                <div className="-mt-0.5">
                  <p className="text-sm font-medium">{e.reason || e.to.replaceAll("_", " ")}</p>
                  <p className="text-xs text-muted">{dateTime(e.at)} · {e.actor}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-24 lg:h-fit">
        <div className="card overflow-hidden">
          <div className="border-b border-line px-6 py-4"><p className="font-semibold">Payment details</p></div>
          <dl className="space-y-3 px-6 py-5 text-sm">
            {[["Performance", b.package_price], ["Travel", b.travel_charge], ...(Number(b.stay_charge) > 0 ? [["Stay", b.stay_charge]] : []), ["Service fee", b.service_fee]].map(([k, v]) => (
              <div key={k} className="flex justify-between"><dt className="text-charcoal">{k}</dt><dd className="price">{inr(v)}</dd></div>
            ))}
            <div className="flex justify-between border-t border-line pt-3 text-base"><dt className="font-semibold">Total</dt><dd className="price">{inr(b.total)}</dd></div>
            <div className="flex justify-between"><dt className="text-charcoal">Paid</dt><dd className="price">{inr(b.amount_paid)}</dd></div>
            {Number(b.amount_refunded) > 0 && <div className="flex justify-between"><dt className="text-charcoal">Refunded</dt><dd className="price">{inr(b.amount_refunded)}</dd></div>}
            {Number(b.cancellation_fee) > 0 && <div className="flex justify-between"><dt className="text-charcoal">Cancellation fee</dt><dd className="price">{inr(b.cancellation_fee)}</dd></div>}
          </dl>
          {isCustomer && b.payments.length > 0 && (
            <ul className="border-t border-line px-6 py-4 text-xs text-muted">
              {b.payments.map((p) => <li key={p.id} className="flex justify-between py-1"><span className="capitalize">{p.kind} · {p.status}</span><span>{inr(p.amount)}</span></li>)}
            </ul>
          )}
        </div>
        <div className="card space-y-3 p-6 text-sm">
          <p className="text-xs text-muted">Contact on site</p>
          <p className="font-medium">{b.local_contact.name}{b.local_contact.phone ? ` · ${b.local_contact.phone}` : ""}</p>
          {b.notes && (<><p className="pt-2 text-xs text-muted">Song list &amp; requirements</p><p className="whitespace-pre-line text-charcoal">{b.notes}</p></>)}
          {b.close_reason && <p className="pt-2 text-danger">Closed: {b.close_reason}</p>}
          {b.cancellation_reason && <p className="pt-2 text-danger">Reason: {b.cancellation_reason}</p>}
        </div>
        {canCancel && panel !== "cancel" && (
          <button type="button" className="w-full py-2 text-center text-sm text-muted underline underline-offset-4 hover:text-danger" onClick={openCancel}>Cancel booking</button>
        )}
        <p className="text-center text-xs text-muted"><Link href="/policies" className="link">Cancellation and refund policy</Link></p>
      </aside>
    </div>
  );
}
