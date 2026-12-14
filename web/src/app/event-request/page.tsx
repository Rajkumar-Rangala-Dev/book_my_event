"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PriceSummary } from "@/components/booking/PriceSummary";
import { Alert, Field, PageHeader, StatusBadge } from "@/components/ui";
import { api, ApiError, newIdempotencyKey } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dateTime, istToIso, todayIst } from "@/lib/format";
import { useMeta } from "@/lib/meta";
import type { Booking, EventRequest, Paged } from "@/lib/types";

export default function EventRequestPage() {
  const { user, loading } = useAuth();
  const meta = useMeta();
  const router = useRouter();
  const [mine, setMine] = useState<EventRequest[]>([]);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user?.role === "customer") api<Paged<EventRequest>>("/event-requests/").then((r) => setMine(r.results)).catch(() => {});
  }, [user, done]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // React clears e.currentTarget once the handler yields, so keep the form element for after the await.
    const form = e.currentTarget;
    const f = new FormData(form);
    const get = (k: string) => String(f.get(k) || "").trim();
    setBusy(true);
    setError("");
    setFieldErrors({});
    try {
      await api("/event-requests/", {
        body: {
          event_type: get("event_type"),
          start_at: istToIso(get("date"), get("start")),
          end_at: istToIso(get("date"), get("end")),
          venue_name: get("venue_name"),
          venue_address: get("venue_address"),
          venue_city: get("venue_city"),
          venue_state_name: get("venue_state_name"),
          organiser_name: get("organiser_name"),
          organiser_phone: get("organiser_phone"),
          church_name: get("church_name"),
          pastor_name: get("pastor_name"),
          pastor_phone: get("pastor_phone"),
          budget: get("budget") || null,
          audience_size: get("audience_size") ? Number(get("audience_size")) : null,
          travel_stay_arrangement: get("travel_stay_arrangement"),
          notes: get("notes"),
        },
      });
      form.reset();
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFieldErrors(err.fieldErrors());
      }
    } finally {
      setBusy(false);
    }
  }

  async function acceptQuote(quoteId: string) {
    setBusy(true);
    setError("");
    try {
      const b = await api<Booking>("/bookings/", {
        body: { quote_id: quoteId, local_contact_name: user?.full_name || "Organiser", local_contact_phone: user?.phone || "" },
        idempotencyKey: newIdempotencyKey(),
      });
      router.push(`/bookings/${b.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not hold the booking.");
      setBusy(false);
    }
  }

  return (
    <div className="container-x max-w-5xl py-10 md:py-14">
      <PageHeader eyebrow="Outside Andhra Pradesh & Telangana" title="Request an artist for your event">
        For artists&apos; safety, events in other states are by request only. Our team verifies the organiser, the church or pastor reference, the venue and the travel and stay before any artist is asked. This usually takes up to 3 working days.
      </PageHeader>

      {mine.length > 0 && (
        <section className="mb-10 space-y-4">
          <h2 className="h3">Your requests</h2>
          {mine.map((r) => (
            <div key={r.id} className="card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">{r.venue_name}, {r.venue_city}, {r.venue_state_name}</p>
                  <p className="text-sm text-muted">{dateTime(r.start_at)}</p>
                </div>
                <StatusBadge status={r.status} label={r.status_label} />
              </div>
              {r.review_notes && <p className="text-sm text-muted">{r.review_notes}</p>}
              {r.quotes.filter((q) => !q.used).map((q) => (
                <div key={q.id} className="space-y-3">
                  <PriceSummary quote={q} artistName={q.artist_name} />
                  <button type="button" className="btn-primary" disabled={busy} onClick={() => acceptQuote(q.id)}>Accept quote and hold the date</button>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

      {done && <Alert tone="success" className="mb-6">Request received. Our team will call the organiser and your reference, then share a quote here.</Alert>}
      {error && <Alert tone="error" className="mb-6">{error}</Alert>}

      {loading ? null : !user ? (
        <div className="card flex flex-col items-center gap-4 p-10 text-center">
          <p className="text-charcoal">Please sign in to send a request.</p>
          <Link href="/login?next=/event-request" className="btn-primary">Sign in</Link>
        </div>
      ) : user.role !== "customer" ? (
        <Alert tone="warn">Event requests are made from a customer account.</Alert>
      ) : (
        <form onSubmit={submit} className="card grid gap-5 p-6 md:grid-cols-2 md:p-8">
          <Field label="Event type" error={fieldErrors.event_type}>
            <select name="event_type" className="input" required>
              <option value="">Choose…</option>
              {meta?.event_types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="Date" error={fieldErrors.start_at}><input name="date" type="date" className="input" required min={todayIst(7)} /></Field>
          <Field label="Start time"><input name="start" type="time" className="input" required defaultValue="10:00" /></Field>
          <Field label="End time" error={fieldErrors.end_at}><input name="end" type="time" className="input" required defaultValue="13:00" /></Field>
          <Field label="Venue name" error={fieldErrors.venue_name}><input name="venue_name" className="input" required maxLength={150} /></Field>
          <Field label="City" error={fieldErrors.venue_city}><input name="venue_city" className="input" required maxLength={80} /></Field>
          <Field label="State" error={fieldErrors.venue_state_name}><input name="venue_state_name" className="input" required maxLength={60} placeholder="e.g. Tamil Nadu" /></Field>
          <Field label="Venue address" error={fieldErrors.venue_address}><input name="venue_address" className="input" required maxLength={500} /></Field>
          <Field label="Organiser name" error={fieldErrors.organiser_name}><input name="organiser_name" className="input" required maxLength={120} defaultValue={user.full_name} /></Field>
          <Field label="Organiser phone" error={fieldErrors.organiser_phone}><input name="organiser_phone" className="input" required maxLength={16} defaultValue={user.phone} /></Field>
          <Field label="Church / ministry" error={fieldErrors.church_name}><input name="church_name" className="input" maxLength={150} /></Field>
          <Field label="Pastor's name"><input name="pastor_name" className="input" maxLength={120} /></Field>
          <Field label="Pastor's phone" error={fieldErrors.pastor_phone}><input name="pastor_phone" className="input" maxLength={16} /></Field>
          <Field label="Budget (₹, optional)"><input name="budget" type="number" min={0} className="input" /></Field>
          <Field label="Expected audience (optional)"><input name="audience_size" type="number" min={1} className="input" /></Field>
          <Field label="Travel and stay" error={fieldErrors.travel_stay_arrangement} className="md:col-span-2" hint="Who books train/flight tickets and accommodation? Tickets must be confirmed before the booking.">
            <textarea name="travel_stay_arrangement" className="input min-h-20" required />
          </Field>
          <Field label="Preferred artists or other notes" className="md:col-span-2"><textarea name="notes" className="input min-h-20" /></Field>
          <div className="md:col-span-2">
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Sending…" : "Send request for verification"}</button>
          </div>
        </form>
      )}
    </div>
  );
}
