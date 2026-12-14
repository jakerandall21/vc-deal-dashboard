import type { Filters, Measure, Meta, Cubes } from "@/lib/types";
import { query, seriesByPeriod, monthLabel, type Agg } from "@/lib/query";
import { fmtCap, fmtN, fmtCapAxis } from "@/lib/format";
import type { TimePoint } from "../charts/TimeColumns";

export type Setter = (p: Record<string, string | number | null | undefined>) => void;

export function val(a: Agg, m: Measure) {
  return m === "cap" ? a.cap : a.n;
}

export function timeSeries(meta: Meta, cubes: Cubes, f: Filters, m: Measure): TimePoint[] | null {
  const r = query(cubes, meta, f, "m");
  if (!r) return null;
  return seriesByPeriod(meta, f, r.byKey).map(({ p, v }) => ({
    key: p.key,
    label: p.label,
    value: val(v, m),
    prelim: p.preliminary,
    partial: p.partial,
  }));
}

export function fmtFor(m: Measure) {
  return m === "cap" ? fmtCap : fmtN;
}
export function axisFor(m: Measure) {
  return m === "cap" ? fmtCapAxis : (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}K` : fmtN(v));
}
export function unitFor(m: Measure) {
  return m === "cap" ? "Capital invested, $B" : "Deals";
}

export function rangeText(meta: Meta, f: Filters) {
  return f.from === f.to ? monthLabel(meta.months[f.from]) : `${monthLabel(meta.months[f.from])} to ${monthLabel(meta.months[f.to])}`;
}

export function filterText(meta: Meta, f: Filters) {
  const parts: string[] = [];
  if (f.leaf) parts.push(meta.leaves.find((l) => l.id === f.leaf)!.name);
  else if (f.branch) parts.push(meta.branches.find((b) => b.id === f.branch)!.name);
  if (f.stage !== null) parts.push(meta.stages[f.stage].name);
  if (f.geo !== null) parts.push(meta.geos[f.geo].name);
  if (f.band !== null) parts.push(`deals ${meta.bands[f.band].name}`);
  return parts.length ? parts.join(", ") : "All VC deals, global";
}

/** Select a period from a chart click: focus the range on that period. */
export function periodToRange(meta: Meta, key: string, gran: Filters["gran"]): [string, string] {
  if (gran === "year") return [`${key}-01`, minEnd(meta, `${key}-12`)];
  if (gran === "quarter") {
    const y = key.slice(0, 4);
    const q = Number(key.slice(6));
    const a = String(q * 3 - 2).padStart(2, "0");
    const b = String(q * 3).padStart(2, "0");
    return [`${y}-${a}`, minEnd(meta, `${y}-${b}`)];
  }
  return [key, key];
}
function minEnd(meta: Meta, ym: string) {
  return ym > meta.dataEnd ? meta.dataEnd : ym;
}

export function priorRange(f: Filters): [number, number] | null {
  const L = f.to - f.from + 1;
  return f.from - L >= 0 ? [f.from - L, f.from - 1] : null;
}
