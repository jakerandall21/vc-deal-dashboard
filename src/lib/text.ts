import type { Meta } from "./types";
import { fmtCap, fmtN } from "./format";
import { monthLabel } from "./query";
import type { GlobalState } from "./urlState";

// Sentence helpers that follow the house rules: sentence case, no em or en dashes, no
// exclamation marks, plain words, numbers with units, money as "$1.2B" / "$340M".

/** "Jan 2019 to Nov 2026", or one month label when from === to. */
export function rangeLabel(meta: Meta, from: number, to: number): string {
  return from === to ? monthLabel(meta.months[from]) : `${monthLabel(meta.months[from])} to ${monthLabel(meta.months[to])}`;
}

/** "from Jan 2019 to Nov 2026" or "in Mar 2025". */
export function rangePhrase(meta: Meta, from: number, to: number): string {
  return from === to ? `in ${monthLabel(meta.months[from])}` : `from ${rangeLabel(meta, from, to)}`;
}

/** Money with unit: "$1.2B", "$340M". */
export function capText(cap: number): string {
  return fmtCap(cap);
}

/** Count with unit: "1 deal", "4,210 deals". */
export function dealsText(n: number): string {
  return `${fmtN(n)} ${Math.round(n) === 1 ? "deal" : "deals"}`;
}

/** Share as a percentage: one decimal under 10%, whole percent otherwise. "4.2%", "41%". */
export function pctText(x: number): string {
  const p = x * 100;
  return Math.abs(p) < 10 ? `${p.toFixed(1)}%` : `${p.toFixed(0)}%`;
}

/** Relative change in words: "up 18%", "down 4%", "level" (rounds to 0%). */
export function changeText(ratio: number): string {
  const p = Math.round(ratio * 100);
  if (p === 0) return "level";
  return p > 0 ? `up ${p}%` : `down ${Math.abs(p)}%`;
}

/** Share change in percentage points: "up 3.1 points", "down 0.4 points", "unchanged". */
export function pointsText(delta: number): string {
  const p = Math.round(delta * 1000) / 10;
  if (p === 0) return "unchanged";
  const v = Math.abs(p).toFixed(1);
  return p > 0 ? `up ${v} points` : `down ${v} points`;
}

/** Join a list in prose: "a", "a and b", "a, b and c". */
export function listText(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Names of the active stage, geography and band filters, in that order. */
export function filterNames(meta: Meta, s: Pick<GlobalState, "stage" | "geo" | "band">): string[] {
  const out: string[] = [];
  if (s.stage !== null) out.push(meta.stages[s.stage].name);
  if (s.geo !== null) out.push(meta.geos[s.geo].name);
  if (s.band !== null) out.push(`deals ${lowerFirst(meta.bands[s.band].name)}`);
  return out;
}

/** Lowercase the first character unless the word looks like an acronym or a money figure. */
export function lowerFirst(s: string): string {
  if (!s) return s;
  if (/^[A-Z]{2}/.test(s) || s.startsWith("$")) return s;
  return s[0].toLowerCase() + s.slice(1);
}

/** Uppercase the first character (sentence case for generated sentences). */
export function upperFirst(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/**
 * House-rule violations in a user-visible string: em or en dash, exclamation mark, or a
 * first letter in lower case. Empty when the text passes. Used by tests.
 */
export function houseRuleViolations(text: string): string[] {
  const out: string[] = [];
  if (/[–—]/.test(text)) out.push("em or en dash");
  if (text.includes("!")) out.push("exclamation mark");
  const first = text.trim()[0];
  if (first && /[a-z]/.test(first)) out.push("not sentence case");
  return out;
}
