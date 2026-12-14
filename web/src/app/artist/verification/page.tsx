"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, Field, Loading, LoadError, PageHeader } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { dateTime } from "@/lib/format";
import type { MyProfile } from "@/lib/types";
import { useMyProfile } from "@/lib/useProfile";

export default function VerificationPage() {
  const { profile, loading, error: loadError, reload, setProfile } = useMyProfile();
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setErrors({});
    const fd = new FormData(e.currentTarget);
    fd.set("accept_agreement", fd.get("accept_agreement") ? "true" : "false");
    fd.set("listing_consent", fd.get("listing_consent") ? "true" : "false");
    // IFSC codes are upper case (e.g. SBIN0001234); the CSS `uppercase` class only changes how it looks.
    const ifsc = String(fd.get("payout_ifsc") ?? "").trim().toUpperCase();
    fd.set("payout_ifsc", ifsc);
    try {
      setProfile(await api<MyProfile>("/artist/verification", { form: fd }));
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setErrors(err.fieldErrors());
      }
    } finally {
      setBusy(false);
    }
  }

  if (loadError && !profile) return <LoadError message={loadError} onRetry={reload} />;
  if (loading) return <Loading />;
  if (!profile) return <Alert tone="warn">Create your profile first. <Link href="/artist/profile" className="underline">Go to profile</Link></Alert>;

  const status = profile.verification_status;
  if (status === "pending" || status === "approved") {
    return (
      <>
        <PageHeader eyebrow="Step 3 of 3" title="Verification" />
        <div className="card p-8">
          <p className="h3">{status === "approved" ? "✓ You are verified" : "♩ Under review"}</p>
          <p className="mt-2 text-muted">
            {status === "approved"
              ? `Verified on ${dateTime(profile.verified_at)}. We re-verify every 12 months.`
              : "Our team will check your ID, call your reference and review your audition. We will notify you by SMS."}
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader eyebrow="Step 3 of 3" title="Submit for verification">
        This is what makes the &quot;Verified&quot; badge mean something. Your ID document is stored privately and seen only by our verification team.
      </PageHeader>
      {profile.review_notes && <Alert tone="warn" className="mb-6">Note from our team: {profile.review_notes}</Alert>}
      {error && <Alert tone="error" className="mb-6">{error}</Alert>}
      <form onSubmit={submit} className="space-y-6">
        <section className="card grid gap-5 p-6 md:grid-cols-2">
          <h2 className="h3 md:col-span-2">Identity</h2>
          <Field label="ID type" error={errors.id_type}>
            <select name="id_type" className="input" defaultValue="aadhaar">
              <option value="aadhaar">Aadhaar</option><option value="voter_id">Voter ID</option><option value="driving_licence">Driving licence</option><option value="passport">Passport</option><option value="pan">PAN</option>
            </select>
          </Field>
          <Field label="ID number" error={errors.id_number} hint="We keep only the last 4 characters"><input name="id_number" className="input" required minLength={4} maxLength={20} autoComplete="off" /></Field>
          <Field label="ID document (PDF or photo, max 5 MB)" className="md:col-span-2" error={errors.id_document}>
            <input name="id_document" type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp" className="input file:mr-3 file:rounded-full file:border-0 " />
          </Field>
        </section>
        <section className="card grid gap-5 p-6 md:grid-cols-2">
          <h2 className="h3 md:col-span-2">Reference &amp; audition</h2>
          <Field label="Reference name (pastor or past organiser)" error={errors.reference_name}><input name="reference_name" className="input" required maxLength={120} /></Field>
          <Field label="Reference phone" error={errors.reference_phone}><input name="reference_phone" className="input" required maxLength={16} inputMode="tel" /></Field>
          <Field label="Audition video link (optional)" className="md:col-span-2" hint="A recent live performance. We may also schedule a video call audition." error={errors.audition_link}>
            <input name="audition_link" type="url" className="input" />
          </Field>
        </section>
        <section className="card grid gap-5 p-6 md:grid-cols-2">
          <h2 className="h3 md:col-span-2">Payouts</h2>
          <Field label="UPI ID" className="md:col-span-2" error={errors.payout_upi}><input name="payout_upi" className="input" maxLength={80} placeholder="name@bank" /></Field>
          <p className="text-xs text-muted md:col-span-2">Or a bank account:</p>
          <Field label="Account holder name"><input name="payout_account_name" className="input" maxLength={120} /></Field>
          <Field label="Account number"><input name="payout_account_number" className="input" maxLength={30} inputMode="numeric" /></Field>
          <Field label="IFSC" error={errors.payout_ifsc}><input name="payout_ifsc" className="input uppercase" maxLength={11} autoCapitalize="characters" autoComplete="off" spellCheck={false}
            onChange={(e) => { const el = e.currentTarget; const up = el.value.toUpperCase(); if (up !== el.value) { const pos = el.selectionStart; el.value = up; if (pos !== null) el.setSelectionRange(pos, pos); } }} /></Field>
        </section>
        <section className="panel space-y-3 p-6 text-sm">
          <label className="flex items-start gap-3"><input type="checkbox" name="accept_agreement" required className="mt-1 h-5 w-5" /> <span>I accept the <Link href="/policies#artists" target="_blank" className="underline">artist agreement and code of conduct</Link>, including the cancellation penalties and the security deposit.</span></label>
          <label className="flex items-start gap-3"><input type="checkbox" name="listing_consent" required className="mt-1 h-5 w-5" /> <span>I agree to be listed on Prazio and for my profile, photos and recordings to be shown to customers.</span></label>
          {errors.non_field_errors && <p className="text-danger">{errors.non_field_errors}</p>}
        </section>
        <button type="submit" className="btn-primary !px-8 !py-3" disabled={busy}>{busy ? "Submitting…" : "Submit for verification"}</button>
      </form>
    </>
  );
}
