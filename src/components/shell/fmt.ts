// Display formatting only. Every number is computed by src/lib; these helpers turn numbers into text.
import { fmtN } from "@/lib/format";
import { monthLabel } from "@/lib/query";
import { capText, pctText } from "@/lib/v2";
import type { Measure } from "@/lib/types";

export const cap = (v: number) => capText(v);
export const count = (v: number) => fmtN(v);
export const share = (v: number | null) => (v === null ? "No total" : pctText(v));
export const measureValue = (v: { cap: number; n: number }, m: Measure) => (m === "cap" ? capText(v.cap) : fmtN(v.n));
export const MEASURE_NAME: Record<Measure, string> = { cap: "Capital", n: "Deals" };
export const OTHER: Record<Measure, Measure> = { cap: "n", n: "cap" };

/** "12 Mar 2025" style date from YYYY-MM-DD, without time zone effects. */
export function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-");
  if (!d) return monthLabel(`${y}-${m}`);
  return `${Number(d)} ${monthLabel(`${y}-${m}`)}`;
}
