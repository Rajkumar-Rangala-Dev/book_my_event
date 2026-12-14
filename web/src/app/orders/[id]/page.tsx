"use client";

import { ArrowLeft, ArrowUpRight, CalendarDays, Loader2, Lock, MapPin } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, use, useCallback, useEffect, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { Alert, Countdown, Loading, StatusBadge } from "@/components/ui";
import { api, ApiError, mediaUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fallbackPhoto } from "@/lib/catalog";
import { dateTime, inr } from "@/lib/format";
import { useMeta } from "@/lib/meta";
import { payOrder } from "@/lib/payments";
import { hoursLabel, rulesOf } from "@/lib/rules";
import type { Order, PaymentOrder } from "@/lib/types";

const RESPONSE: Record<string, string> = { pending: "Waiting for reply", accepted: "Accepted", declined: "Declined", expired: "No reply" };

export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <RequireAuth role="customer">
      <Suspense fallback={<Loading />}><OrderView id={id} /></Suspense>
    </RequireAuth>
  );
}

function OrderView({ id }: { id: string }) {
  const { user } = useAuth();
  const rules = rulesOf(useMeta());
  const sp = useSearchParams();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(sp.get("paid") ? "Payment received. We are verifying the event and asking each artist to confirm." : "");
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const load = useCallback(() => api<Order>(`/orders/${id}/`).then(setOrder).catch((e) => setError(e instanceof ApiError ? e.message : "Could not load this booking.")), [id]);
  useEffect(() => {
    api<Order>(`/orders/${id}/`).then(setOrder).catch((e) => setError(e instanceof ApiError ? e.message : "Could not load this booking."));
  }, [id]);
  useEffect(() => {
    if (!order || !order.bookings.some((b) => ["held", "pending"].includes(b.status))) return;
    const t = window.setInterval(load, 20000);
    return () => window.clearInterval(t);
  }, [order, load]);

  async function pay() {
    setBusy(true);
    setError("");
    try {
      const p = await api<PaymentOrder>(`/orders/${id}/pay`, { method: "POST" });
      await payOrder(p, { name: user?.full_name, phone: user?.phone, description: `Payment for ${order?.reference}` });
      setNotice("Payment received. We are verifying the event and asking each artist to confirm.");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelAll() {
    setBusy(true);
    setError("");
    try {
      setOrder(await api<Order>(`/orders/${id}/cancel`, { body: { reason: "Cancelled by customer" } }));
      setConfirmCancel(false);
      setNotice("Booking cancelled. Any refund goes back to your original payment method.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not cancel.");
    } finally {
      setBusy(false);
    }
  }

  if (!order) return error ? <div className="container-x max-w-xl py-24"><Alert tone="error">{error}</Alert></div> : <Loading />;
  const t = order.totals;
  const due = Number(t.due_now);
  const cancellable = order.bookings.some((b) => ["held", "pending", "confirmed", "fully_paid"].includes(b.status));

  return (
    <div className="container-x py-10 md:py-14">
      <Link href="/bookings" className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-charcoal hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden />All bookings</Link>
      <div className="grid gap-8 lg:grid-cols-[1fr_380px] lg:gap-12">
        <div className="min-w-0 space-y-6">
          <header className="card p-6 md:p-8">
            <div className="flex flex-wrap items-center gap-3"><span className="badge-dark">{order.plan_label}</span><span className="font-mono text-xs text-muted">{order.reference}</span></div>
            <h1 className="h2 mt-5">{order.event_type_label}</h1>
            <p className="mt-4 flex items-center gap-2 text-[15px]"><CalendarDays className="h-4 w-4" strokeWidth={1.6} aria-hidden />{dateTime(order.start_at)}</p>
            <p className="mt-1.5 flex items-start gap-2 text-[15px] text-charcoal"><MapPin className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.6} aria-hidden />{order.venue_name}, {order.venue_address}{order.district_name ? `, ${order.district_name}` : ""}</p>
          </header>

          {notice && <Alert tone="success">{notice}</Alert>}
          {error && <Alert tone="error">{error}</Alert>}

          {due > 0 && t.hold_expires_at && (
            <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
              <Countdown until={t.hold_expires_at} label="Everyone is held for" onExpire={load} />
              <button type="button" className="btn-primary" disabled={busy} onClick={pay}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Lock className="h-4 w-4" aria-hidden />}Pay {inr(due)}</button>
            </div>
          )}

          <section className="card p-6">
            <h2 className="font-semibold">Your line-up</h2>
            <p className="mt-1 text-sm text-charcoal">Each artist confirms separately. Open an artist to see their status, pay a balance or cancel just that artist.</p>
            <ul className="mt-5 space-y-3">
              {order.bookings.map((b) => (
                <li key={b.id}>
                  <Link href={`/bookings/${b.id}`} className="group flex flex-col gap-4 rounded-xl border border-line p-4 transition hover:border-ink sm:flex-row sm:items-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={mediaUrl(b.artist.photo) || fallbackPhoto(b.artist.category)} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{b.artist.stage_name}</p>
                      <p className="text-[13px] text-muted">{b.artist.category_label} · {b.package_name}</p>
                      {b.status === "pending" && <p className="mt-1 text-xs text-charcoal">Artist: {RESPONSE[b.artist_response] ?? b.artist_response} · Event check: {b.verification_status === "approved" ? "Verified" : "In progress"}</p>}
                    </div>
                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <StatusBadge status={b.status} label={b.status_label} />
                      <span className="price w-24 text-right">{inr(b.total)}</span>
                      <ArrowUpRight className="hidden h-4 w-4 text-muted group-hover:text-ink sm:block" aria-hidden />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:h-fit">
          <div className="card overflow-hidden">
            <div className="border-b border-line px-6 py-4"><p className="font-semibold">Payment details</p></div>
            <dl className="space-y-3 px-6 py-5 text-sm">
              <div className="flex justify-between"><dt className="text-charcoal">Total</dt><dd className="price">{inr(t.total)}</dd></div>
              <div className="flex justify-between"><dt className="text-charcoal">Paid</dt><dd className="price">{inr(t.paid)}</dd></div>
              {Number(t.refunded) > 0 && <div className="flex justify-between"><dt className="text-charcoal">Refunded</dt><dd className="price">{inr(t.refunded)}</dd></div>}
              {order.payment_plan === "advance" && <p className="border-t border-line pt-3 text-xs text-muted">The balance for each artist is due {hoursLabel(rules.balance_due_hours)} before the event, from that artist&apos;s booking page.</p>}
            </dl>
          </div>
          {cancellable && !confirmCancel && <button type="button" className="w-full py-2 text-center text-sm text-muted underline underline-offset-4 hover:text-danger" onClick={() => setConfirmCancel(true)}>Cancel the whole booking</button>}
          {confirmCancel && (
            <div className="card space-y-4 p-5 text-sm">
              <p className="font-semibold">Cancel every artist in this booking?</p>
              <p className="text-charcoal">Free until {hoursLabel(rules.free_cancel_hours)} before the event. Within {hoursLabel(rules.free_cancel_hours)}, each artist&apos;s advance is kept as a cancellation fee.</p>
              <div className="flex gap-2"><button type="button" className="btn-danger btn-sm" disabled={busy} onClick={cancelAll}>Yes, cancel</button><button type="button" className="btn-secondary btn-sm" onClick={() => setConfirmCancel(false)}>Keep</button></div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
