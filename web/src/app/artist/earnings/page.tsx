"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Loading, PageHeader } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dateTime, inr } from "@/lib/format";
import { payOrder } from "@/lib/payments";
import type { PaymentOrder } from "@/lib/types";

type Earnings = {
  deposit_balance: string; required_deposit: string; deposit_required: boolean; deposit_ok: boolean; active_strikes: number;
  reliability_score: string;
  payouts: { id: number; booking: string | null; gross: string; commission: string; penalty_deducted: string; net: string; status: string; paid_at: string | null; created_at: string; notes: string }[];
  penalties: { id: number; booking: string; reason: string; amount: string; from_deposit: string; outstanding: string; status: string; created_at: string }[];
  deposit_ledger: { entry: string; amount: string; balance_after: string; reference: string; created_at: string }[];
};

export default function EarningsPage() {
  const { user } = useAuth();
  const [data, setData] = useState<Earnings | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api<Earnings>("/artist/earnings").then(setData).catch((e) => setError(e instanceof ApiError ? e.message : "Could not load.")), []);
  useEffect(() => {
    void load();
  }, [load]);

  async function payDeposit() {
    setBusy(true);
    setError("");
    try {
      const order = await api<PaymentOrder>("/artist/deposit/pay", { method: "POST" });
      await payOrder(order, { name: user?.full_name, phone: user?.phone, description: "Security deposit" });
      setMsg("Deposit received. Thank you!");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return error ? <Alert tone="error">{error}</Alert> : <Loading />;
  const due = Number(data.required_deposit) - Number(data.deposit_balance);
  const totalPaid = data.payouts.filter((p) => p.status === "paid").reduce((s, p) => s + Number(p.net), 0);

  return (
    <>
      <PageHeader eyebrow="Royalties" title="Earnings & deposit">Payouts are released after each completed event, minus the 10% platform commission and any penalties owed.</PageHeader>
      {msg && <Alert tone="success" className="mb-6">{msg}</Alert>}
      {error && <Alert tone="error" className="mb-6">{error}</Alert>}

      <div className="grid gap-4 md:grid-cols-3">
        <div className="card p-5"><p className="text-xs text-muted">Paid to you</p><p className="price mt-2 text-3xl">{inr(totalPaid)}</p></div>
        <div className="card p-5">
          <p className="text-xs text-muted">Reliability</p><p className="price mt-2 text-3xl">{Math.round(Number(data.reliability_score))}<span className="text-base text-muted">/100</span></p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-ink" style={{ width: `${Math.min(100, Number(data.reliability_score))}%` }} /></div>
        </div>
        <div className="card p-5"><p className="text-xs text-muted">Active strikes</p><p className="price mt-2 text-3xl">{data.active_strikes}<span className="text-base text-muted">/3</span></p></div>
      </div>

      <section className="panel mt-8 flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.3em] text-brass">Security deposit</p>
          <p className="price text-3xl font-semibold">{inr(data.deposit_balance)} <span className="text-base font-normal text-charcoal">of {inr(data.required_deposit)}</span></p>
          <p className="text-sm text-charcoal">{data.deposit_required ? "Required for your account." : "Not yet required for your account. You can pay early."} Penalties are deducted from the deposit. It is refundable when you leave.</p>
        </div>
        {due > 0 && <button type="button" className="btn-primary" disabled={busy} onClick={payDeposit}>{busy ? "Opening…" : `Pay ${inr(due)}`}</button>}
      </section>

      <section className="mt-10">
        <h2 className="h3">Payouts</h2>
        {data.payouts.length === 0 ? <p className="mt-2 text-sm text-muted">No payouts yet.</p> : (
          <div className="mt-4 overflow-x-auto rounded-[14px] border border-line">
            <table className="w-full text-left text-sm">
              <thead className="bg-paper text-xs text-muted"><tr><th className="p-3">Booking</th><th className="p-3">Gross</th><th className="p-3">Commission</th><th className="p-3">Penalty</th><th className="p-3">Net</th><th className="p-3">Status</th></tr></thead>
              <tbody className="divide-y divide-line">
                {data.payouts.map((p) => (
                  <tr key={p.id} className="bg-white">
                    <td className="p-3 font-mono text-xs">{p.booking}{p.notes && <span className="block font-sans text-muted">{p.notes}</span>}</td>
                    <td className="p-3">{inr(p.gross)}</td><td className="p-3">−{inr(p.commission)}</td><td className="p-3">−{inr(p.penalty_deducted)}</td>
                    <td className="p-3 font-semibold text-ink">{inr(p.net)}</td>
                    <td className="p-3">{p.status === "paid" ? `Paid ${dateTime(p.paid_at)}` : p.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-10">
        <h2 className="h3">Penalties</h2>
        {data.penalties.length === 0 ? <p className="mt-2 text-sm text-muted">No penalties. Keep it up!</p> : (
          <ul className="mt-4 space-y-2">
            {data.penalties.map((p) => (
              <li key={p.id} className="card flex flex-wrap justify-between gap-3 p-4 text-sm">
                <span><b>{p.reason}</b> · <span className="font-mono text-xs">{p.booking}</span> · {dateTime(p.created_at)}</span>
                <span>{inr(p.amount)} {p.status === "waived" ? "(waived)" : Number(p.outstanding) > 0 ? `· ${inr(p.outstanding)} still owed` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
