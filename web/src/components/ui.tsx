"use client";

import { AlertCircle, CheckCircle2, Info, Loader2, Music2, RotateCw, Timer, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { BookingStatus } from "@/lib/types";

/** Form field. Pass `htmlFor` to link the label to an input by id; otherwise the label wraps the input. */
export function Field({ label, error, hint, children, className = "", htmlFor }: { label: string; error?: string; hint?: string; children: React.ReactNode; className?: string; htmlFor?: string }) {
  const notes = (
    <>
      {hint && !error && <span className="mt-1.5 block text-xs text-muted">{hint}</span>}
      {error && <span className="mt-1.5 flex items-center gap-1 text-xs text-danger" role="alert"><AlertCircle className="h-3.5 w-3.5" aria-hidden />{error}</span>}
    </>
  );
  if (!htmlFor) {
    return (
      <label className={`block ${className}`}>
        <span className="label">{label}</span>
        {children}
        {notes}
      </label>
    );
  }
  return (
    <div className={className}>
      <label className="label" htmlFor={htmlFor}>{label}</label>
      {children}
      {notes}
    </div>
  );
}

const ALERT = {
  info: { cls: "border-line bg-paper text-charcoal", Icon: Info },
  error: { cls: "border-danger/30 bg-danger/[0.04] text-danger", Icon: AlertCircle },
  success: { cls: "border-ink bg-white text-ink", Icon: CheckCircle2 },
  warn: { cls: "border-line bg-paper text-ink", Icon: TriangleAlert },
};

export function Alert({ tone = "info", children, className = "" }: { tone?: keyof typeof ALERT; children: React.ReactNode; className?: string }) {
  const { cls, Icon } = ALERT[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm leading-relaxed ${cls} ${className}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const STATUS_STYLE: Record<string, string> = {
  held: "border-ink text-ink bg-white",
  pending: "border-line text-charcoal bg-paper",
  confirmed: "border-ink bg-ink text-white",
  fully_paid: "border-ink bg-ink text-white",
  in_progress: "border-ink bg-ink text-white",
  completed: "border-line bg-white text-charcoal",
  paid_out: "border-line bg-white text-charcoal",
  disputed: "border-danger/40 text-danger bg-white",
  no_show_reported: "border-danger/40 text-danger bg-white",
};

export function StatusBadge({ status, label }: { status: BookingStatus | string; label: string }) {
  return (
    <span className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold ${STATUS_STYLE[status] ?? "border-line text-muted bg-white"}`}>
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${["confirmed", "fully_paid", "in_progress"].includes(status) ? "bg-white" : status.includes("cancel") || status === "closed" || status === "expired" ? "bg-muted" : "bg-current"}`} />
      {label}
    </span>
  );
}

/** Countdown to a deadline. */
export function Countdown({ until, onExpire, label }: { until: string; onExpire?: () => void; label?: string }) {
  const [left, setLeft] = useState(() => new Date(until).getTime() - Date.now());
  useEffect(() => {
    const id = window.setInterval(() => {
      const ms = new Date(until).getTime() - Date.now();
      setLeft(ms);
      if (ms <= 0) {
        window.clearInterval(id);
        onExpire?.();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [until, onExpire]);
  const s = Math.max(0, Math.floor(left / 1000));
  return (
    <span className="inline-flex items-center gap-3" role="timer" aria-live="off">
      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line"><Timer className="h-5 w-5" aria-hidden /></span>
      <span>
        {label && <span className="eyebrow block">{label}</span>}
        <span className={`price text-2xl ${s < 120 ? "text-danger" : ""}`}>{String(Math.floor(s / 60)).padStart(2, "0")}:{String(s % 60).padStart(2, "0")}</span>
      </span>
    </span>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-20 text-muted" role="status">
      <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
      <span className="text-sm">{label}…</span>
    </div>
  );
}

/** Shown instead of a spinner when the first load of a page fails. */
export function LoadError({ message, onRetry, className = "" }: { message: string; onRetry: () => void; className?: string }) {
  return (
    <div role="alert" className={`card flex flex-col items-center gap-4 px-6 py-14 text-center ${className}`}>
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-paper text-danger"><AlertCircle className="h-5 w-5" aria-hidden /></span>
      <p className="max-w-md text-[15px] text-charcoal">{message}</p>
      <button type="button" className="btn-secondary btn-sm" onClick={onRetry}><RotateCw className="h-4 w-4" aria-hidden />Retry</button>
    </div>
  );
}
export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: { href: string; label: string } }) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-16 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-paper"><Music2 className="h-5 w-5" aria-hidden /></span>
      <h3 className="h3">{title}</h3>
      {children && <p className="max-w-md text-sm text-muted">{children}</p>}
      {action && <Link href={action.href} className="btn-primary mt-2">{action.label}</Link>}
    </div>
  );
}

export function PageHeader({ eyebrow, title, children, action }: { eyebrow?: string; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <header className="mb-10 flex flex-wrap items-end justify-between gap-6 border-b border-line pb-8">
      <div className="max-w-2xl">
        {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
        <h1 className="h2">{title}</h1>
        {children && <div className="mt-3 text-[15px] leading-relaxed text-charcoal">{children}</div>}
      </div>
      {action}
    </header>
  );
}

/** Rating with a single star icon and numeric value. */
export function Rating({ value, count, className = "" }: { value: number; count?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 text-sm ${className}`} aria-label={value ? `Rated ${value.toFixed(1)} out of 5` : "No ratings yet"}>
      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden><path fill="currentColor" d="m12 17.3-5.4 3.2 1.4-6.1-4.7-4.1 6.2-.5L12 4l2.5 5.8 6.2.5-4.7 4.1 1.4 6.1z" /></svg>
      <span className="font-semibold">{value ? value.toFixed(1) : "New"}</span>
      {count ? <span className="text-muted">({count})</span> : null}
    </span>
  );
}
