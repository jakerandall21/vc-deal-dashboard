// Number formats per the plan: $B with one decimal at $1B and above, $M below;
// counts with thousands separators; no em or en dashes anywhere in UI copy.
const one = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export function fmtCap(m: number): string {
  if (!isFinite(m)) return "n/a";
  const a = Math.abs(m);
  const sign = m < 0 && a >= 0.005 ? "−" : "";
  if (a >= 1000) return `${sign}$${one.format(a / 1000)}B`;
  if (a >= 100) return `${sign}$${a.toFixed(0)}M`;
  if (a >= 10) return `${sign}$${a.toFixed(1)}M`;
  return `${sign}$${a.toFixed(2)}M`;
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
