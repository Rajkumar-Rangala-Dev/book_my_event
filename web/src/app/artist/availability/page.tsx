"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Field, Loading, LoadError, PageHeader } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { dateTime, istToIso, todayIst } from "@/lib/format";
import type { Rule } from "@/lib/types";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
type Block = { id: number; start: string; end: string; note: string };

function fetchAll() {
  return Promise.all([api<Rule[]>("/artist/availability-rules/"), api<Block[]>("/artist/blocks/")]);
}

export default function AvailabilityPage() {
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const apply = useCallback(([r, b]: [Rule[], Block[]]) => {
    setRules(r);
    setBlocks(b);
  }, []);
  const load = useCallback(() => fetchAll().then(apply), [apply]);

  const firstLoad = useCallback(
    () => fetchAll().then(apply).catch((e) => setError(e instanceof ApiError ? e.message : "Could not load your calendar.")),
    [apply],
  );

  useEffect(() => {
    void firstLoad();
  }, [firstLoad]);
  const retry = () => {
    setError("");
    void firstLoad();
  };

  async function act(fn: () => Promise<unknown>, ok: string) {
    setError("");
    setMsg("");
    try {
      await fn();
      setMsg(ok);
      await load();
      return true;
    } catch (e) {
      if (e instanceof ApiError) setError(Object.values(e.fieldErrors())[0] || e.message);
      return false;
    }
  }

  if (!rules) return error ? <LoadError message={error} onRetry={retry} /> : <Loading />;

  return (
    <>
      <PageHeader eyebrow="Your calendar" title="Availability">
        Customers can only book times you are free. Confirmed bookings and the travel time around them are blocked automatically.
      </PageHeader>
      {msg && <Alert tone="success" className="mb-6">{msg}</Alert>}
      {error && <Alert tone="error" className="mb-6">{error}</Alert>}

      <section className="mb-10">
        <h2 className="h3">Every week · rests in the bar</h2>
        <p className="mt-1 text-sm text-muted">Times you are never available, such as your own Sunday service.</p>
        <div className="mt-4 grid grid-cols-7 gap-1 overflow-hidden rounded-[14px] border border-line text-center text-xs">
          {DAYS.map((d, i) => (
            <div key={d} className="min-h-28 bg-white p-2">
              <p className="font-semibold text-ink">{d.slice(0, 3)}</p>
              {rules.filter((r) => r.weekday === i).map((r) => (
                <div key={r.id} className="mt-2 rounded-xl bg-paper px-1 py-1.5">
                  <p>{r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)}</p>
                  {r.note && <p className="truncate text-muted">{r.note}</p>}
                  <button type="button" className="text-danger underline" onClick={() => act(() => api(`/artist/availability-rules/${r.id}/`, { method: "DELETE" }), "Removed.")}>remove</button>
                </div>
              ))}
            </div>
          ))}
        </div>
        <form className="card mt-4 grid gap-4 p-5 md:grid-cols-[1fr_1fr_1fr_2fr_auto] md:items-end" onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const form = e.currentTarget;
          if (await act(() => api("/artist/availability-rules/", { body: { weekday: Number(f.get("weekday")), start_time: f.get("start"), end_time: f.get("end"), note: f.get("note") } }), "Weekly rest added.")) form.reset();
        }}>
          <Field label="Day"><select name="weekday" className="input" defaultValue={6}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></Field>
          <Field label="From"><input name="start" type="time" className="input" required defaultValue="07:00" /></Field>
          <Field label="To"><input name="end" type="time" className="input" required defaultValue="12:00" /></Field>
          <Field label="Note"><input name="note" className="input" maxLength={100} placeholder="e.g. Sunday service" /></Field>
          <button type="submit" className="btn-primary">+ Add</button>
        </form>
      </section>

      <section>
        <h2 className="h3">Blocked dates</h2>
        <p className="mt-1 text-sm text-muted">Block dates when you are travelling or have a booking outside the platform.</p>
        <ul className="mt-4 space-y-2">
          {blocks.length === 0 && <li className="text-sm text-muted">No blocked dates.</li>}
          {blocks.map((b) => (
            <li key={b.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <span>{dateTime(b.start)} → {dateTime(b.end)}{b.note ? ` · ${b.note}` : ""}</span>
              <button type="button" className="text-xs text-danger underline" onClick={() => act(() => api(`/artist/blocks/${b.id}/`, { method: "DELETE" }), "Unblocked.")}>Unblock</button>
            </li>
          ))}
        </ul>
        <form className="card mt-4 grid gap-4 p-5 md:grid-cols-[1fr_1fr_1fr_1fr_2fr_auto] md:items-end" onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const form = e.currentTarget;
          const body = {
            start: istToIso(String(f.get("from_date")), String(f.get("from_time"))),
            end: istToIso(String(f.get("to_date")), String(f.get("to_time"))),
            note: f.get("note"),
          };
          if (await act(() => api("/artist/blocks/", { body }), "Dates blocked.")) form.reset();
        }}>
          <Field label="From date"><input name="from_date" type="date" className="input !px-3" required min={todayIst()} /></Field>
          <Field label="Time"><input name="from_time" type="time" className="input !px-3" required defaultValue="00:00" /></Field>
          <Field label="To date"><input name="to_date" type="date" className="input !px-3" required min={todayIst()} /></Field>
          <Field label="Time"><input name="to_time" type="time" className="input !px-3" required defaultValue="23:59" /></Field>
          <Field label="Note"><input name="note" className="input" maxLength={120} /></Field>
          <button type="submit" className="btn-primary">Block</button>
        </form>
      </section>
    </>
  );
}
