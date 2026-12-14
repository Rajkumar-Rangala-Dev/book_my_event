/* Booking rules come from the API (/meta `rules`) so web and the mobile apps stay in step.
   These defaults are only used if the API cannot be reached. */
import { serverGet } from "./api";
import type { Meta } from "./types";

export type Rules = Meta["rules"];

export const DEFAULT_RULES: Rules = {
  hold_minutes: 15,
  min_notice_hours: 72,
  free_cancel_hours: 72,
  balance_due_hours: 48,
  advance_percent: "30",
  service_fee_percent: "5",
  artist_response_hours: 24,
};

export const rulesOf = (meta: Pick<Meta, "rules"> | null | undefined): Rules => ({ ...DEFAULT_RULES, ...(meta?.rules ?? {}) });

/** "30%" from "30.00". */
export const percent = (p: string | number) => `${Number(p)}%`;

/** 48 -> "48 hours". */
export const hoursLabel = (h: number) => `${h} hour${h === 1 ? "" : "s"}`;

/** Short form for whole days: 72 -> "3 days", 36 -> "36 hours". */
export function daysLabel(h: number) {
  if (h >= 48 && h % 24 === 0) return `${h / 24} days`;
  return hoursLabel(h);
}

/** Rules for server components. Falls back to the defaults if the API is unavailable. */
export async function serverRules(): Promise<Rules> {
  return rulesOf(await serverGet<Meta>("/meta", 300));
}
