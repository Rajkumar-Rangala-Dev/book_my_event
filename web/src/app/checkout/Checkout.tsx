"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowLeft, ArrowRight, Check, Loader2, Lock, MapPin, Mic, Music4, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { MapPicker } from "@/components/Map";
import { Alert, Empty, Field } from "@/components/ui";
import { api, ApiError, mediaUrl, newIdempotencyKey } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { type CartItem, CART_LIMIT, cartItemFrom, useCart } from "@/lib/cart";
import { fallbackPhoto, isSingerCategory, MUSICIAN_CATEGORIES } from "@/lib/catalog";
import { dateTime, inr, istToIso, minutesLabel, todayIst } from "@/lib/format";
import { useMeta } from "@/lib/meta";
import { payOrder } from "@/lib/payments";
import { percent, rulesOf } from "@/lib/rules";
import { type DetailsForm, detailsSchema, type OrderEventForm, orderEventSchema } from "@/lib/schemas";
import type { ArtistCard, ArtistDetail, Order, OrderQuote, Paged } from "@/lib/types";

const fade = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] as const } };

function Section({ n, title, children, aside }: { n: number; title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="card p-6 md:p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h2 className="h3 flex items-center gap-3"><span className="price flex h-7 w-7 items-center justify-center rounded-full bg-ink text-xs text-white">{n}</span>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Checkout() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const meta = useMeta();
  const { items, add, remove, clear } = useCart();
  const [details, setDetails] = useState<Record<string, ArtistDetail>>({});
  const [suggestions, setSuggestions] = useState<ArtistCard[]>([]);
  const [adding, setAdding] = useState("");
  const [result, setResult] = useState<{ key: string; data: OrderQuote } | null>(null);
  const [plan, setPlan] = useState<"advance" | "full">("advance");
  const [error, setError] = useState("");
  const [paying, setPaying] = useState(false);
  const idemKey = useRef(newIdempotencyKey());

  const cartKey = items.map((i) => `${i.slug}:${i.package_id}`).join("|");
  const quote = result?.key === cartKey ? result.data : null;
  const singers = items.filter((i) => isSingerCategory(i.category));
  const musicians = items.filter((i) => !isSingerCategory(i.category));

  const eventForm = useForm<OrderEventForm>({
    resolver: zodResolver(orderEventSchema),
    defaultValues: { event_type: params.get("event_type") || "", date: params.get("date") || "", time: params.get("time") || "10:00", venue_name: "", venue_address: "", venue_district: "", lat: 17.385, lng: 78.4867 },
  });
  const detailsForm = useForm<DetailsForm>({ resolver: zodResolver(detailsSchema), defaultValues: { local_contact_name: "", local_contact_phone: "", audience_size: "", notes: "" } });
  const [lat, lng] = useWatch({ control: eventForm.control, name: ["lat", "lng"] });

  // Prefill the district from the link the customer came from.
  const prefilled = useRef(false);
  useEffect(() => {
    if (!meta || prefilled.current) return;
    prefilled.current = true;
    const d = params.get("district");
    const match = d ? meta.districts.find((x) => x.slug === d || String(x.id) === d) : undefined;
    if (match) {
      eventForm.setValue("venue_district", String(match.id));
      eventForm.setValue("lat", match.lat);
      eventForm.setValue("lng", match.lng);
    }
  }, [meta, params, eventForm]);

  // Load package lists for artists in the cart, so customers can switch packages here.
  useEffect(() => {
    const missing = items.filter((i) => !details[i.slug]).map((i) => i.slug);
    if (!missing.length) return;
    Promise.all(missing.map((s) => api<ArtistDetail>(`/artists/${s}/`, { auth: false }).catch(() => null))).then((list) => {
      setDetails((d) => ({ ...d, ...Object.fromEntries(list.filter(Boolean).map((a) => [a!.slug, a!])) }));
    });
  }, [items, details]);

  // Musicians to suggest as add-ons.
  useEffect(() => {
    api<Paged<ArtistCard>>("/artists/", { auth: false, query: { category: MUSICIAN_CATEGORIES.join(",") } }).then((r) => setSuggestions(r.results)).catch(() => {});
  }, []);
  const addable = suggestions.filter((s) => !items.some((i) => i.slug === s.slug)).slice(0, 6);
  const musiciansExist = suggestions.length > 0;
  const rules = rulesOf(meta);

  async function addArtist(slug: string) {
    setAdding(slug);
    setError("");
    try {
      const a = details[slug] ?? (await api<ArtistDetail>(`/artists/${slug}/`, { auth: false }));
      const item = cartItemFrom(a);
      if (!item) setError(`${a.stage_name} has no packages available yet.`);
      else if (!add(item)) setError(`You can book up to ${CART_LIMIT} artists in one booking.`);
    } catch {
      setError("Could not add this artist. Please try again.");
    } finally {
      setAdding("");
    }
  }

  function changePackage(slug: string, packageId: number) {
    const a = details[slug];
    const item = a && cartItemFrom(a, packageId);
    if (item) add(item);
  }

  const checkAvailability = (e: React.FormEvent) => eventForm.handleSubmit(async (v) => {
    setError("");
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(`${pathname}?${params}`)}`);
      return;
    }
    if (user.role !== "customer") {
      setError("Bookings are made from a customer account.");
      return;
    }
    try {
      const data = await api<OrderQuote>("/orders/quote", {
        body: {
          items: items.map((i) => ({ artist: i.slug, package: i.package_id })), event_type: v.event_type,
          start_at: istToIso(v.date, v.time), venue_name: v.venue_name, venue_address: v.venue_address,
          venue_district: Number(v.venue_district), venue_lat: v.lat.toFixed(6), venue_lng: v.lng.toFixed(6),
        },
      });
      setResult({ key: cartKey, data });
      idemKey.current = newIdempotencyKey();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not check availability.");
    }
  })(e);

  const placeOrder = (e: React.FormEvent) => detailsForm.handleSubmit(async (raw) => {
    if (!quote) return;
    setError("");
    const v = detailsSchema.parse(raw);
    try {
      const order = await api<Order>("/orders/", {
        body: {
          quote_ids: quote.items.map((i) => i.quote!.id), payment_plan: plan, local_contact_name: v.local_contact_name,
          local_contact_phone: v.local_contact_phone, notes: v.notes || "", ...(v.audience_size ? { audience_size: Number(v.audience_size) } : {}),
        },
        idempotencyKey: idemKey.current,
      });
      setPaying(true);
      clear();
      try {
        await payOrder(order.payment!, { name: user?.full_name, phone: user?.phone, description: `${plan === "full" ? "Full payment" : "Advance"} for ${order.reference}` });
        router.push(`/orders/${order.id}?paid=1`);
      } catch {
        // Payment window closed or failed: the time stays held; the order page lets them pay again.
        router.push(`/orders/${order.id}`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not place the booking.");
      if (err instanceof ApiError && ["SLOT_UNAVAILABLE", "QUOTE_EXPIRED", "QUOTE_USED"].includes(err.code)) setResult(null);
    }
  })(e);

  const ef = eventForm.formState.errors;
  const df = detailsForm.formState.errors;
  const failed = quote?.items.filter((i) => i.error) ?? [];
  const allOk = quote && failed.length === 0;
  const fullTotal = quote?.totals.total ?? "0";
  const advanceTotal = quote?.totals.advance ?? "0";
  const ev = eventForm.getValues();

  if (items.length === 0 && !paying) {
    return (
      <div className="container-x max-w-3xl py-16">
        <Empty title="Your booking is empty" action={{ href: "/singers", label: "Choose a singer" }}>
          {musiciansExist
            ? <>Start with a singer, worship leader or choir, then add keyboard, pads, drums, violin and more. Or <Link href="/musicians" className="link">book musicians</Link> on their own.</>
            : "Start with a singer, duet or choir. Pick a package on their profile and it appears here."}
        </Empty>
      </div>
    );
  }

  const renderItem = (i: CartItem) => {
    const d = details[i.slug];
    const q = quote?.items.find((x) => x.artist === i.slug);
    return (
      <li key={i.slug} className={`flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center ${q?.error ? "border-danger/40" : "border-line"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={mediaUrl(i.photo) || fallbackPhoto(i.category)} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
        <div className="min-w-0 flex-1">
          <Link href={`/artists/${i.slug}`} className="font-semibold hover:underline">{i.stage_name}</Link>
          <p className="text-[13px] text-muted">{i.category_label} · {i.base_city}</p>
          {d && d.packages.length > 1 && !quote ? (
            <select aria-label={`Package for ${i.stage_name}`} className="input mt-2 h-10 max-w-sm text-sm" value={i.package_id} onChange={(e) => changePackage(i.slug, Number(e.target.value))}>
              {d.packages.map((p) => <option key={p.id} value={p.id}>{p.name} · {minutesLabel(p.duration_minutes)} · {inr(p.price)}</option>)}
            </select>
          ) : (
            <p className="mt-1 text-sm">{i.package_name} · {minutesLabel(i.duration_minutes)}</p>
          )}
          {q?.error && <p className="mt-2 flex items-start gap-1.5 text-sm text-danger"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{q.error.message}</p>}
        </div>
        <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
          <span className="price">{inr(q?.quote?.total ?? i.package_price)}</span>
          {q?.quote ? <span className="text-xs text-muted">incl. travel {inr(q.quote.travel_charge)}</span> : <span className="text-xs text-muted">package</span>}
          <button type="button" onClick={() => remove(i.slug)} className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-danger" aria-label={`Remove ${i.stage_name}`}><Trash2 className="h-3.5 w-3.5" aria-hidden />Remove</button>
        </div>
      </li>
    );
  };

  return (
    <div className="container-x py-10 md:py-14">
      <header className="mb-10 flex flex-wrap items-end justify-between gap-6 border-b border-line pb-8">
        <div>
          <p className="eyebrow">Checkout</p>
          <h1 className="h2 mt-3">Your booking</h1>
          <p className="mt-2 text-[15px] text-charcoal">One date and venue for everyone. Each artist confirms separately, and if one declines only their share is refunded.</p>
        </div>
        <Link href="/singers" className="link text-sm">Continue browsing</Link>
      </header>

      {error && <Alert tone="error" className="mb-6">{error}</Alert>}

      <div className="grid gap-8 lg:grid-cols-[1fr_380px] lg:gap-10">
        <div className="min-w-0 space-y-6">
          <Section n={1} title="Your line-up" aside={<span className="text-sm text-muted">{items.length} of {CART_LIMIT}</span>}>
            {singers.length > 0 && (
              <>
                <p className="eyebrow mb-3 flex items-center gap-2"><Mic className="h-3.5 w-3.5" aria-hidden />Singers</p>
                <ul className="space-y-3">{singers.map(renderItem)}</ul>
              </>
            )}
            {musicians.length > 0 && (
              <>
                <p className={`eyebrow mb-3 flex items-center gap-2 ${singers.length ? "mt-6" : ""}`}><Music4 className="h-3.5 w-3.5" aria-hidden />Musicians</p>
                <ul className="space-y-3">{musicians.map(renderItem)}</ul>
              </>
            )}
            {singers.length === 0 && (
              <p className="mt-4 text-sm text-charcoal">No singer yet. <Link href="/singers" className="link">Add a singer</Link>{musicians.length > 0 ? ", or continue with musicians only" : ""}.</p>
            )}
          </Section>

          {!quote && addable.length > 0 && (
            <section className="panel p-6 md:p-8">
              <h2 className="h3">Add musicians</h2>
              <p className="mt-1 text-sm text-charcoal">Accompany your singer with keyboard, pads, drums, strings and more.</p>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {addable.map((a) => (
                  <li key={a.slug} className="card-pop card flex items-center gap-3 p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={mediaUrl(a.photo) || fallbackPhoto(a.category)} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                    <div className="min-w-0 flex-1">
                      <Link href={`/artists/${a.slug}`} className="block truncate text-sm font-semibold hover:underline">{a.stage_name}</Link>
                      <p className="truncate text-xs text-muted">{a.category_label}{a.starting_price ? ` · from ${inr(a.starting_price)}` : ""}</p>
                    </div>
                    <button type="button" className="btn-secondary btn-sm h-9 px-3" disabled={adding === a.slug || items.length >= CART_LIMIT} onClick={() => addArtist(a.slug)} aria-label={`Add ${a.stage_name}`}>
                      {adding === a.slug ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}Add
                    </button>
                  </li>
                ))}
              </ul>
              <Link href="/musicians" className="link mt-4 inline-block text-sm">See all musicians</Link>
            </section>
          )}

          <AnimatePresence mode="wait">
            {!quote ? (
              <motion.form key="event" {...fade} onSubmit={checkAvailability} noValidate>
                <Section n={2} title="Event details">
                  <div className="grid gap-5 md:grid-cols-2">
                    <Field label="Event type" error={ef.event_type?.message} className="md:col-span-2" htmlFor="event_type">
                      <select id="event_type" className="input" aria-invalid={!!ef.event_type} {...eventForm.register("event_type")}>
                        <option value="">Choose…</option>
                        {meta?.event_types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </Field>
                    <Field label="Date" error={ef.date?.message} hint={`At least ${rules.min_notice_hours} hours from now`} htmlFor="date">
                      <input id="date" type="date" min={todayIst(3)} className="input" aria-invalid={!!ef.date} {...eventForm.register("date")} />
                    </Field>
                    <Field label="Start time" error={ef.time?.message} htmlFor="time">
                      <input id="time" type="time" className="input" aria-invalid={!!ef.time} {...eventForm.register("time")} />
                    </Field>
                    <Field label="Venue name" error={ef.venue_name?.message} htmlFor="venue_name">
                      <input id="venue_name" className="input" placeholder="e.g. CSI Christ Church" aria-invalid={!!ef.venue_name} {...eventForm.register("venue_name")} />
                    </Field>
                    <Field label="District" error={ef.venue_district?.message} htmlFor="venue_district">
                      <select id="venue_district" className="input" aria-invalid={!!ef.venue_district}
                        {...eventForm.register("venue_district", { onChange: (e) => { const d = meta?.districts.find((x) => String(x.id) === e.target.value); if (d) { eventForm.setValue("lat", d.lat); eventForm.setValue("lng", d.lng); } } })}>
                        <option value="">Choose…</option>
                        {(["AP", "TS"] as const).map((s) => (
                          <optgroup key={s} label={s === "AP" ? "Andhra Pradesh" : "Telangana"}>
                            {meta?.districts.filter((d) => d.state === s).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                          </optgroup>
                        ))}
                      </select>
                    </Field>
                    <Field label="Venue address" error={ef.venue_address?.message} className="md:col-span-2" htmlFor="venue_address">
                      <textarea id="venue_address" className="input min-h-20" aria-invalid={!!ef.venue_address} {...eventForm.register("venue_address")} />
                    </Field>
                    <div className="md:col-span-2">
                      <p className="label">Pin the venue on the map</p>
                      <MapPicker lat={lat} lng={lng} onChange={(la, ln) => { eventForm.setValue("lat", la); eventForm.setValue("lng", ln); }} height={280} />
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted"><MapPin className="h-3.5 w-3.5" aria-hidden />Travel is worked out from each artist&apos;s base to this point.</p>
                    </div>
                  </div>
                  <button type="submit" className="btn-primary mt-8 w-full sm:w-auto" disabled={eventForm.formState.isSubmitting || authLoading}>
                    {eventForm.formState.isSubmitting ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Checking every artist</> : <>{user ? "Check availability and price" : "Sign in to check availability"} <ArrowRight className="h-4 w-4" aria-hidden /></>}
                  </button>
                </Section>
              </motion.form>
            ) : (
              <motion.div key="review" {...fade} className="space-y-6">
                <Section n={2} title="Event details" aside={<button type="button" className="btn-secondary btn-sm" onClick={() => setResult(null)}><Pencil className="h-4 w-4" aria-hidden />Change</button>}>
                  <p className="font-semibold">{meta?.event_types.find((e) => e.value === ev.event_type)?.label}</p>
                  <p className="mt-1 text-sm text-charcoal">{dateTime(istToIso(ev.date, ev.time))} · {ev.venue_name}, {ev.venue_address}</p>
                  {failed.length > 0 ? (
                    <Alert tone="error" className="mt-5">
                      {failed.length === 1 ? "One artist is" : `${failed.length} artists are`} not available for this event. Remove them, or change the date or time, then check again.
                    </Alert>
                  ) : (
                    <Alert tone="success" className="mt-5">Everyone in your line-up is available at this time.</Alert>
                  )}
                </Section>

                {allOk && (
                  <form onSubmit={placeOrder} noValidate className="space-y-6">
                    <Section n={3} title="How would you like to pay?">
                      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Payment option">
                        {([
                          ["advance", "Pay advance", advanceTotal, `Balance of ${inr(Number(fullTotal) - Number(advanceTotal))} due ${rules.balance_due_hours} hours before the event`],
                          ["full", "Pay full amount", fullTotal, "Nothing more to pay later"],
                        ] as const).map(([value, label, amount, sub]) => (
                          <label key={value} className={`cursor-pointer rounded-xl border p-5 transition ${plan === value ? "border-ink ring-1 ring-ink" : "border-line hover:border-charcoal/40"}`}>
                            <span className="flex items-center justify-between gap-3">
                              <span className="flex items-center gap-2 font-semibold"><input type="radio" name="plan" value={value} checked={plan === value} onChange={() => setPlan(value)} className="h-4 w-4 accent-ink" />{label}</span>
                              {plan === value && <Check className="h-4 w-4" aria-hidden />}
                            </span>
                            <span className="price mt-3 block text-2xl">{inr(amount)}</span>
                            <span className="mt-1 block text-xs text-muted">{sub}</span>
                          </label>
                        ))}
                      </div>
                      <p className="mt-4 text-xs text-muted">Either way, cancellation is free until {rules.free_cancel_hours} hours before the event, and if an artist declines or we cannot verify the event, their share is refunded in full.</p>
                    </Section>

                    <Section n={4} title="Contact and requirements">
                      <div className="grid gap-5 md:grid-cols-2">
                        <Field label="Contact person at the venue" error={df.local_contact_name?.message} htmlFor="lc_name">
                          <input id="lc_name" className="input" autoComplete="name" aria-invalid={!!df.local_contact_name} {...detailsForm.register("local_contact_name")} />
                        </Field>
                        <Field label="Their mobile number" error={df.local_contact_phone?.message} htmlFor="lc_phone">
                          <input id="lc_phone" className="input" inputMode="tel" placeholder="98765 43210" aria-invalid={!!df.local_contact_phone} {...detailsForm.register("local_contact_phone")} />
                        </Field>
                        <Field label="Expected guests (optional)" error={df.audience_size?.message} htmlFor="audience">
                          <input id="audience" className="input" inputMode="numeric" {...detailsForm.register("audience_size")} />
                        </Field>
                        <Field label="Song list, order of service or other requirements (optional)" className="md:col-span-2" htmlFor="notes">
                          <textarea id="notes" className="input min-h-28" placeholder="Shared with every artist in your booking" {...detailsForm.register("notes")} />
                        </Field>
                      </div>
                      {user && !user.is_verified_customer && (
                        <Alert tone="info" className="mt-5">We verify every customer before confirming. After paying, complete your ID check on your <Link href="/account?tab=verification" target="_blank" className="link">account page</Link>.</Alert>
                      )}
                      <button type="submit" className="btn-primary mt-8 w-full sm:w-auto" disabled={detailsForm.formState.isSubmitting || paying}>
                        {detailsForm.formState.isSubmitting || paying ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Holding everyone&apos;s time</> : <><Lock className="h-4 w-4" aria-hidden />Hold and pay {inr(plan === "full" ? fullTotal : advanceTotal)}</>}
                      </button>
                      <p className="mt-3 text-xs text-muted">All artists are held together for {rules.hold_minutes} minutes while you pay. UPI, cards and net banking through Razorpay.</p>
                    </Section>
                  </form>
                )}
                <button type="button" className="inline-flex items-center gap-2 text-sm font-medium text-charcoal hover:text-ink" onClick={() => setResult(null)}><ArrowLeft className="h-4 w-4" aria-hidden />Edit line-up or event</button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Order summary */}
        <aside className="lg:sticky lg:top-24 lg:h-fit">
          <div className="card overflow-hidden">
            <div className="border-b border-line px-6 py-4"><p className="font-semibold">Summary</p></div>
            <ul className="divide-y divide-line px-6">
              {items.map((i) => {
                const q = quote?.items.find((x) => x.artist === i.slug)?.quote;
                return (
                  <li key={i.slug} className="flex justify-between gap-3 py-3 text-sm">
                    <span className="min-w-0"><span className="block truncate font-medium">{i.stage_name}</span><span className="text-xs text-muted">{i.package_name}</span></span>
                    <span className="price shrink-0">{inr(q?.total ?? i.package_price)}</span>
                  </li>
                );
              })}
            </ul>
            <div className="space-y-2 bg-paper px-6 py-5 text-sm">
              {quote ? (
                <>
                  <div className="flex justify-between"><span>Total incl. travel and fees</span><span className="price text-lg">{inr(fullTotal)}</span></div>
                  <div className="flex justify-between text-charcoal"><span>Advance ({percent(rules.advance_percent)})</span><span className="price">{inr(advanceTotal)}</span></div>
                  <div className="flex justify-between border-t border-line pt-2 font-semibold"><span>Due today</span><span className="price text-lg">{inr(plan === "full" ? fullTotal : advanceTotal)}</span></div>
                </>
              ) : (
                <>
                  <div className="flex justify-between"><span>Packages</span><span className="price text-lg">{inr(items.reduce((s, i) => s + Number(i.package_price), 0))}</span></div>
                  <p className="text-xs text-muted">Travel from each artist&apos;s base and the service fee are added when you check availability.</p>
                </>
              )}
            </div>
          </div>
          <ul className="mt-4 space-y-2 px-1 text-[13px] text-charcoal">
            <li className="flex gap-2"><ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.6} aria-hidden />Every artist and every event is verified</li>
            <li className="flex gap-2"><ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.6} aria-hidden />Refund of an artist&apos;s share if they decline</li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
