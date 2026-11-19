const TZ = "Asia/Kolkata";

export function inr(value: string | number | null | undefined) {
  const n = Number(value ?? 0);
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
}

export function dateTime(iso: string | null | undefined, lang: "en" | "te" = "en") {
  if (!iso) return "—";
  return new Intl.DateTimeFormat(lang === "te" ? "te-IN" : "en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: TZ,
  }).format(new Date(iso));
}

export function dateOnly(iso: string, lang: "en" | "te" = "en") {
  return new Intl.DateTimeFormat(lang === "te" ? "te-IN" : "en-IN", { dateStyle: "full", timeZone: TZ }).format(new Date(iso));
}

export function minutesLabel(m: number) {
  const h = Math.floor(m / 60);
  const r = m % 60;
  return [h ? `${h} h` : "", r ? `${r} min` : ""].filter(Boolean).join(" ");
}

/** Build an ISO string for a date (YYYY-MM-DD) and time (HH:MM) in IST. */
export function istToIso(date: string, time: string) {
  return `${date}T${time}:00+05:30`;
}

export function todayIst(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
}

export function relative(iso: string) {
  const diff = new Date(iso).getTime() - Date.now();
  const abs = Math.abs(diff);
  const h = Math.round(abs / 3600000);
  const label = h >= 48 ? `${Math.round(h / 24)} days` : h >= 1 ? `${h} h` : `${Math.max(1, Math.round(abs / 60000))} min`;
  return diff >= 0 ? `in ${label}` : `${label} ago`;
}
