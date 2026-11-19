"use client";

import { BadgeCheck, Bell, Bookmark, CreditCard, LogOut, ReceiptText, ShieldCheck, Star, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { Alert, Empty, Field, Loading, StatusBadge } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dateTime, inr } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { useMeta } from "@/lib/meta";
import { useSaved } from "@/lib/saved";
import type { Booking, Paged, User } from "@/lib/types";

type Kyc = { status: string; id_type?: string; id_last4?: string; review_notes?: string; expires_at?: string | null };
const KYC_TEXT: Record<string, string> = {
  not_submitted: "Not submitted",
  pending: "Under review. We usually finish within a few hours.",
  changes_requested: "Please update and submit again.",
  approved: "Verified",
  rejected: "Not approved",
};
const TABS = [
  { key: "overview", label: "Overview", Icon: UserRound },
  { key: "verification", label: "ID verification", Icon: ShieldCheck },
  { key: "payments", label: "Payment history", Icon: CreditCard },
  { key: "reviews", label: "Reviews", Icon: Star },
  { key: "profile", label: "Profile", Icon: UserRound },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default function AccountPage() {
  return (
    <RequireAuth>
      <Suspense fallback={<Loading />}><Account /></Suspense>
    </RequireAuth>
  );
}

function Account() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const tab = (TABS.find((t) => t.key === params.get("tab"))?.key ?? "overview") as Tab;
  const [kyc, setKyc] = useState<Kyc | null>(null);
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const { saved } = useSaved();

  useEffect(() => {
    api<Kyc>("/me/kyc").then(setKyc).catch(() => setKyc({ status: "not_submitted" }));
    Promise.all([api<Paged<Booking>>("/bookings/", { query: { when: "upcoming" } }), api<Paged<Booking>>("/bookings/", { query: { when: "past" } })])
      .then(([u, p]) => setBookings([...u.results, ...p.results]))
      .catch(() => setBookings([]));
  }, []);

  if (user?.role === "artist") {
    return <div className="container-x max-w-xl py-24"><Alert>Artist accounts are managed in the <Link href="/artist/profile" className="link">artist studio</Link>.</Alert></div>;
  }

  return (
    <div className="container-x py-10 md:py-14">
      <header className="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-8">
        <div>
          <p className="eyebrow">My account</p>
          <h1 className="h2 mt-3">{user?.full_name ? `Hello, ${user.full_name.split(" ")[0]}` : "Your account"}</h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-charcoal">{user?.phone}{user?.is_verified_customer && <span className="badge-dark h-6 text-[11px]"><BadgeCheck className="h-3.5 w-3.5" aria-hidden />Verified</span>}</p>
        </div>
        <button type="button" className="btn-secondary btn-sm" onClick={() => { logout(); router.push("/"); }}><LogOut className="h-4 w-4" aria-hidden />Sign out</button>
      </header>

      <div className="mt-8 grid gap-10 lg:grid-cols-[230px_1fr]">
        <nav aria-label="Account sections" className="-mx-5 overflow-x-auto px-5 lg:mx-0 lg:px-0 no-scrollbar">
          <ul className="flex gap-1 lg:flex-col">
            {TABS.map(({ key, label, Icon }) => (
              <li key={key} className="shrink-0">
                <Link href={`/account?tab=${key}`} scroll={false} aria-current={tab === key ? "page" : undefined}
                  className={`flex h-11 items-center gap-3 rounded-xl px-4 text-sm font-medium transition ${tab === key ? "bg-ink text-white" : "text-charcoal hover:bg-paper"}`}>
                  <Icon className="h-4 w-4" strokeWidth={1.7} aria-hidden />{label}
                </Link>
              </li>
            ))}
            <li className="shrink-0 lg:mt-4 lg:border-t lg:border-line lg:pt-4"><Link href="/bookings" className="flex h-11 items-center gap-3 rounded-xl px-4 text-sm font-medium text-charcoal hover:bg-paper"><ReceiptText className="h-4 w-4" strokeWidth={1.7} aria-hidden />Bookings</Link></li>
            <li className="shrink-0"><Link href="/saved" className="flex h-11 items-center gap-3 rounded-xl px-4 text-sm font-medium text-charcoal hover:bg-paper"><Bookmark className="h-4 w-4" strokeWidth={1.7} aria-hidden />Saved artists</Link></li>
            <li className="shrink-0"><Link href="/notifications" className="flex h-11 items-center gap-3 rounded-xl px-4 text-sm font-medium text-charcoal hover:bg-paper"><Bell className="h-4 w-4" strokeWidth={1.7} aria-hidden />Notifications</Link></li>
          </ul>
        </nav>

        <div className="min-w-0">
          {tab === "overview" && <Overview kyc={kyc} bookings={bookings} savedCount={saved.length} />}
          {tab === "verification" && <Verification kyc={kyc} onChange={setKyc} />}
          {tab === "payments" && <Payments bookings={bookings} />}
          {tab === "reviews" && <Reviews bookings={bookings} />}
          {tab === "profile" && <Profile />}
        </div>
      </div>
    </div>
  );
}

function Overview({ kyc, bookings, savedCount }: { kyc: Kyc | null; bookings: Booking[] | null; savedCount: number }) {
  const upcoming = (bookings ?? []).filter((b) => ["held", "pending", "confirmed", "fully_paid", "in_progress"].includes(b.status));
  const actions = upcoming.filter((b) => b.status === "held" || (b.status === "confirmed" && Number(b.balance_amount) > 0));
  return (
    <div className="space-y-8">
      {kyc && kyc.status !== "approved" && (
        <Alert tone="warn">We verify every customer before a booking is confirmed. <Link href="/account?tab=verification" className="link">Complete ID verification</Link> ({KYC_TEXT[kyc.status] ?? kyc.status}).</Alert>
      )}
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-line bg-line md:grid-cols-4">
        {[["Upcoming", upcoming.length], ["Needs action", actions.length], ["Completed", (bookings ?? []).filter((b) => ["completed", "paid_out"].includes(b.status)).length], ["Saved artists", savedCount]].map(([k, v]) => (
          <div key={k} className="bg-white p-5"><dt className="text-xs text-muted">{k}</dt><dd className="price mt-2 text-3xl">{bookings ? v : "–"}</dd></div>
        ))}
      </dl>
      <section>
        <div className="flex items-center justify-between"><h2 className="h3">Upcoming bookings</h2><Link href="/bookings" className="link text-sm">View all</Link></div>
        {!bookings ? <Loading /> : upcoming.length === 0 ? (
          <div className="mt-4"><Empty title="Nothing booked yet" action={{ href: "/artists", label: "Explore artists" }}>Find a verified artist for your next celebration.</Empty></div>
        ) : (
          <ul className="mt-4 space-y-3">
            {upcoming.slice(0, 4).map((b) => (
              <li key={b.id}>
                <Link href={`/bookings/${b.id}`} className="card flex flex-wrap items-center justify-between gap-4 p-5 hover:border-ink">
                  <div><p className="font-semibold">{b.artist.stage_name} · {b.event_type_label}</p><p className="text-[13px] text-muted">{dateTime(b.start_at)}</p></div>
                  <StatusBadge status={b.status} label={b.status_label} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel p-6">
        <h2 className="font-semibold">Messages</h2>
        <p className="mt-1 text-sm text-charcoal">In-app chat is coming soon. Once a booking is confirmed, you and the artist can see each other&apos;s phone number on the booking page.</p>
      </section>
    </div>
  );
}

function Verification({ kyc, onChange }: { kyc: Kyc | null; onChange: (k: Kyc) => void }) {
  const meta = useMeta();
  const { reload } = useAuth();
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setFieldErrors({});
    try {
      onChange(await api<Kyc>("/me/kyc", { form: new FormData(e.currentTarget) }));
      await reload();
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

  const canSubmit = kyc && ["not_submitted", "changes_requested", "rejected"].includes(kyc.status);
  return (
    <div className="space-y-6">
      <div>
        <h2 className="h3">ID verification</h2>
        <p className="mt-2 max-w-2xl text-[15px] text-charcoal">We verify every customer so artists know they are going to a genuine event. Your document is stored privately and seen only by our verification team. We keep only the last 4 characters of your ID number.</p>
      </div>
      <div className={`${kyc?.status === "approved" ? "card-featured" : "card"} flex items-center gap-4 p-5`}>
        <ShieldCheck className="h-6 w-6" strokeWidth={1.5} aria-hidden />
        <div>
          <p className="text-xs text-muted">Status</p>
          <p className="font-semibold">{kyc ? KYC_TEXT[kyc.status] ?? kyc.status : "…"}</p>
          {kyc?.status === "approved" && kyc.expires_at && <p className="text-xs text-muted">Valid until {dateTime(kyc.expires_at)}</p>}
          {kyc?.review_notes && kyc.status !== "approved" && <p className="mt-1 text-sm text-danger">{kyc.review_notes}</p>}
        </div>
      </div>
      {done && <Alert tone="success">Thank you. Your details were sent for verification.</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {canSubmit && (
        <form onSubmit={submit} className="card grid gap-5 p-6 md:grid-cols-2 md:p-8">
          <Field label="ID type" error={fieldErrors.id_type} htmlFor="id_type">
            <select id="id_type" name="id_type" className="input" required defaultValue="aadhaar">
              <option value="aadhaar">Aadhaar</option><option value="voter_id">Voter ID</option><option value="driving_licence">Driving licence</option><option value="passport">Passport</option><option value="pan">PAN</option>
            </select>
          </Field>
          <Field label="ID number" error={fieldErrors.id_number} htmlFor="id_number"><input id="id_number" name="id_number" className="input" required minLength={4} maxLength={20} autoComplete="off" /></Field>
          <Field label="Photo or PDF of your ID" hint="Up to 5 MB. For Aadhaar you may mask the first 8 digits." error={fieldErrors.id_document} className="md:col-span-2" htmlFor="id_document">
            <input id="id_document" name="id_document" type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp" className="input" />
          </Field>
          <Field label="Address" error={fieldErrors.address} className="md:col-span-2" htmlFor="address"><textarea id="address" name="address" className="input min-h-20" required maxLength={500} /></Field>
          <Field label="District" htmlFor="district">
            <select id="district" name="district" className="input"><option value="">—</option>{meta?.districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          </Field>
          <Field label="City or town" htmlFor="city"><input id="city" name="city" className="input" maxLength={80} /></Field>
          <Field label="Your church (optional, speeds up verification)" className="md:col-span-2" htmlFor="church_name"><input id="church_name" name="church_name" className="input" maxLength={150} /></Field>
          <Field label="Pastor's name" htmlFor="pastor_name"><input id="pastor_name" name="pastor_name" className="input" maxLength={120} /></Field>
          <Field label="Pastor's phone" htmlFor="pastor_phone"><input id="pastor_phone" name="pastor_phone" className="input" inputMode="tel" maxLength={16} /></Field>
          <div className="md:col-span-2"><button type="submit" className="btn-primary" disabled={busy}>{busy ? "Uploading…" : "Submit for verification"}</button></div>
        </form>
      )}
    </div>
  );
}

function Payments({ bookings }: { bookings: Booking[] | null }) {
  const rows = useMemo(() => (bookings ?? []).flatMap((b) => b.payments.map((p) => ({ ...p, booking: b }))).sort((a, b) => b.created_at.localeCompare(a.created_at)), [bookings]);
  if (!bookings) return <Loading />;
  return (
    <div>
      <h2 className="h3">Payment history</h2>
      {rows.length === 0 ? <div className="mt-6"><Empty title="No payments yet" /></div> : (
        <div className="card mt-6 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-line text-xs text-muted"><tr><th className="px-5 py-3 font-medium">Date</th><th className="px-5 py-3 font-medium">Booking</th><th className="px-5 py-3 font-medium">Type</th><th className="px-5 py-3 font-medium">Status</th><th className="px-5 py-3 text-right font-medium">Amount</th></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-4 text-charcoal">{dateTime(p.created_at)}</td>
                  <td className="px-5 py-4"><Link href={`/bookings/${p.booking.id}`} className="link">{p.booking.reference}</Link></td>
                  <td className="px-5 py-4 capitalize">{p.kind}</td>
                  <td className="px-5 py-4 capitalize text-charcoal">{p.status}</td>
                  <td className={`price px-5 py-4 text-right ${p.kind === "refund" ? "text-charcoal" : ""}`}>{p.kind === "refund" ? "−" : ""}{inr(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Reviews({ bookings }: { bookings: Booking[] | null }) {
  if (!bookings) return <Loading />;
  const done = bookings.filter((b) => ["completed", "paid_out", "resolved"].includes(b.status));
  const toReview = done.filter((b) => !b.has_review);
  return (
    <div className="space-y-6">
      <h2 className="h3">Reviews</h2>
      {done.length === 0 ? <Empty title="No completed events yet">After an event, you can review the artist here.</Empty> : (
        <ul className="space-y-3">
          {done.map((b) => (
            <li key={b.id} className="card flex flex-wrap items-center justify-between gap-4 p-5">
              <div><p className="font-semibold">{b.artist.stage_name}</p><p className="text-[13px] text-muted">{b.event_type_label} · {dateTime(b.start_at)}</p></div>
              {b.has_review ? <span className="badge">Reviewed</span> : <Link href={`/bookings/${b.id}`} className="btn-primary btn-sm">Write a review</Link>}
            </li>
          ))}
        </ul>
      )}
      {toReview.length > 0 && <p className="text-sm text-muted">{toReview.length} event{toReview.length > 1 ? "s" : ""} waiting for your review.</p>}
    </div>
  );
}

function Profile() {
  const { user, reload } = useAuth();
  const { setLang } = useLang();
  const [p, setP] = useState({ full_name: user?.full_name ?? "", email: user?.email ?? "", preferred_language: user?.preferred_language ?? "en" });
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="card max-w-xl space-y-5 p-6 md:p-8"
      onSubmit={async (e) => {
        e.preventDefault();
        setMsg("");
        setError("");
        try {
          await api<User>("/me", { method: "PATCH", body: p });
          setLang(p.preferred_language as "en" | "te");
          await reload();
          setMsg("Profile saved.");
        } catch (err) {
          setError(err instanceof ApiError ? err.message : "Could not save.");
        }
      }}
    >
      <h2 className="h3">Profile</h2>
      {msg && <Alert tone="success">{msg}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="Full name" htmlFor="pf_name"><input id="pf_name" className="input" maxLength={120} value={p.full_name} onChange={(e) => setP({ ...p, full_name: e.target.value })} /></Field>
      <Field label="Email (optional)" htmlFor="pf_email"><input id="pf_email" type="email" className="input" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} /></Field>
      <Field label="Language for messages" htmlFor="pf_lang">
        <select id="pf_lang" className="input" value={p.preferred_language} onChange={(e) => setP({ ...p, preferred_language: e.target.value as "en" | "te" })}>
          <option value="en">English</option><option value="te">తెలుగు (Telugu)</option>
        </select>
      </Field>
      <button type="submit" className="btn-primary">Save changes</button>
    </form>
  );
}
