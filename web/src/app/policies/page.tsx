import type { Metadata } from "next";
import { hoursLabel, percent, serverRules } from "@/lib/rules";

export const metadata: Metadata = { title: "Cancellation, artist agreement and privacy" };

export default async function Policies() {
  const r = await serverRules();
  return (
    <div className="container-x max-w-3xl py-16 md:py-24">
      <p className="eyebrow">Policies</p>
      <h1 className="h2 mt-4">Cancellation, artist agreement and privacy</h1>
      <p className="mt-4 text-sm text-muted">Draft for legal review before launch. Amounts and time limits are the platform defaults and may be changed by the platform with notice.</p>

      <section className="mt-12 space-y-4 border-t border-line pt-10 leading-7">
        <h2 className="h3 text-2xl">For customers</h2>
        <ul className="list-disc space-y-2 pl-5 text-charcoal">
          <li>An advance of {percent(r.advance_percent)} of the total is paid when booking. The artist&apos;s time is held for {r.hold_minutes} minutes while you pay.</li>
          <li>Every customer and every event is verified before a booking is confirmed. If we cannot verify the event, or the artist declines or does not respond within {hoursLabel(r.artist_response_hours)}, the advance is refunded in full.</li>
          <li>The balance is due {hoursLabel(r.balance_due_hours)} before the event (7 days before for events outside Andhra Pradesh and Telangana). If it is not paid in time, the booking is cancelled as a late cancellation.</li>
          <li>Cancel free of charge more than {hoursLabel(r.free_cancel_hours)} before the event start. Within {hoursLabel(r.free_cancel_hours)}, the advance is kept as a cancellation fee; 70% of it is paid to the artist. Any balance already paid is refunded.</li>
          <li>If the artist cancels, or does not attend, you receive a full refund.</li>
          <li>Refunds go back to the original payment method and usually arrive within 5–7 working days.</li>
        </ul>
      </section>

      <section id="artists" className="mt-12 scroll-mt-24 space-y-4 border-t border-line pt-10 leading-7">
        <h2 className="h3 text-2xl">Artist agreement (summary)</h2>
        <ul className="list-disc space-y-2 pl-5 text-charcoal">
          <li>You create your own profile and agree to be listed. We never list an artist without their consent.</li>
          <li>You complete ID verification, give a pastor or organiser reference and an audition. Verification is renewed every 12 months.</li>
          <li>You answer booking requests within 24 hours and keep your calendar accurate. Once you accept, you attend the event and check in at the venue.</li>
          <li>Cancelling more than 72 hours before the event carries no penalty. Within 72 hours, a penalty of 20% of your performance fee applies (50% within 24 hours) plus one strike. A no-show carries a penalty of up to 100% of the fee, capped at ₹25,000.</li>
          <li>Penalties are deducted from your security deposit, or from future payouts. Three strikes in 12 months suspend your account pending review. Medical emergencies and force majeure with proof can be waived.</li>
          <li>The platform commission is 10% of the performance fee. Travel and stay charges are passed to you in full. Payouts are made after the event is completed.</li>
          <li>You follow the code of conduct for Christian events: appropriate songs and dress, punctuality and respect for the order of service.</li>
        </ul>
      </section>

      <section id="privacy" className="mt-12 scroll-mt-24 space-y-4 border-t border-line pt-10 leading-7">
        <h2 className="h3 text-2xl">Privacy</h2>
        <ul className="list-disc space-y-2 pl-5 text-charcoal">
          <li>ID documents are stored in private storage, are never public, and are viewed only by our verification team. Every view is logged. We keep only the last 4 characters of ID numbers.</li>
          <li>Phone numbers are shared between customer and artist only after a booking is confirmed.</li>
          <li>Card and UPI details are handled by our payment partner (Razorpay). We never see or store them.</li>
          <li>You can ask us to delete your account. Payment records are kept as required by law.</li>
        </ul>
      </section>
    </div>
  );
}
