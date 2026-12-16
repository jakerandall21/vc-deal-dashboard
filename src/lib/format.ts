// Number formats per the plan: $B with two decimals at $1B and above, $M below;
// counts with thousands separators.

const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

// Round at the display precision in decimal. Binary toFixed can round exact
// half steps such as $1,575M down to $1.57B. Source cents stay unchanged.
const twoDecimals = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: false,
});
const oneDecimal = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  useGrouping: false,
});
const upToTwo = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2, useGrouping: false });

const millions = new Intl.NumberFormat("en-US", { maximumFractionDigits: 9 });
export function fmtMillions(m: number) {
  return millions.format(m);
}

// Only apply to category labels. Preserve spelling inside acronyms and brands.
export function categoryTitle(name: string) {
  return name.replace(/\b[a-zA-Z][a-zA-Z0-9]*\b/g, (word, at) =>
    at && /^(a|an|and|as|at|by|for|in|of|on|or|the|to|under|with)$/.test(word)
      ? word
      : word[0].toUpperCase() + word.slice(1),
  );
}

export function fmtCap(m: number): string {
  if (!isFinite(m)) return "n/a";
  const a = Math.abs(m);
  const sign = m < 0 && a >= 0.005 ? "−" : "";
  if (a > 0 && a < 0.005) return "<$0.01M";
  if (a >= 1000) return `${sign}$${twoDecimals.format(a / 1000)}B`;
  if (a >= 100) return `${sign}$${upToTwo.format(a)}M`;
  if (a >= 10) return `${sign}$${oneDecimal.format(a)}M`;
  return `${sign}$${twoDecimals.format(a)}M`;
}
export function fmtCapAxis(m: number): string {
  if (m === 0) return "0";
  if (Math.abs(m) >= 1000) return `${int.format(m / 1000)}`;
  return `${(m / 1000).toFixed(1)}`;
}
export function fmtN(n: number): string {
  return int.format(n);
}
export function fmtPct(x: number, digits = 0): string {
  if (!isFinite(x)) return "n/a";
  return `${(x * 100).toFixed(digits)}%`;
}
export function fmtDelta(x: number): string {
  if (!isFinite(x)) return "n/a";
  const s = (x * 100).toFixed(0);
  return `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(Number(s))}%`;
}
export function fmtMeasure(v: number, measure: "cap" | "n"): string {
  return measure === "cap" ? fmtCap(v) : fmtN(v);
}

const date = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
export function fmtDate(iso: string) {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? date.format(parsed) : iso;
}
