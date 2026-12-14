import type { Cubes, CubeColumns, Dim, Filters, Meta } from "./types";

// Each cube is an exact PitchBook pivot at month grain. A query can use a cube only
// when the cube carries every dimension the query filters on or breaks down by.
export const CUBE_DIMS: Record<keyof Cubes, Dim[]> = {
  it: ["leaf", "stage"],
  ig: ["leaf", "geo"],
  is: ["leaf", "band"],
  tgs: ["stage", "geo", "band"],
};
// Preference order when several cubes qualify (smallest first for speed).
const ORDER: (keyof Cubes)[] = ["tgs", "it", "ig", "is"];

export function activeDims(f: Filters): Dim[] {
  const d: Dim[] = [];
  if (f.branch || f.leaf) d.push("leaf");
  if (f.stage !== null) d.push("stage");
  if (f.geo !== null) d.push("geo");
  if (f.band !== null) d.push("band");
  return d;
}

export function pickCube(dims: Dim[]): keyof Cubes | null {
  for (const k of ORDER) if (dims.every((d) => CUBE_DIMS[k].includes(d))) return k;
  return null;
}

export function supported(f: Filters, by?: Dim): boolean {
  const dims = activeDims(f);
  if (by && !dims.includes(by)) dims.push(by);
  return pickCube(dims) !== null;
}

/** Which filter dimensions can still be combined with the current ones. */
export function combinable(f: Filters, dim: Dim): boolean {
  const dims = activeDims(f).filter((d) => d !== dim);
  dims.push(dim);
  return pickCube(dims) !== null;
}

// Cube units are USD millions. Sum in integer cents to keep long windows
// independent of row order. Refuse to silently round a sub-cent source value.
function cents(millions: number) {
  const value = Math.round(millions * 1e8);
  if (!Number.isSafeInteger(value) || Math.abs(value / 1e8 - millions) >= 1e-9)
    throw Error("Capital cannot be represented in cents");
  return value;
}
export function addCap(a: number, b: number) {
  const total = cents(a) + cents(b);
  const millions = total / 1e8;
  if (cents(millions) !== total) throw Error("Capital exceeds safe precision");
  return millions;
}

export interface Agg {
  n: number;
  cap: number;
}

export interface QueryResult {
  cube: keyof Cubes;
  byKey: Map<number, Agg>; // key = group index (or month index when by is undefined and byMonth)
  total: Agg;
}

function leafSet(meta: Meta, f: Filters): Set<number> | null {
  if (f.leaf) return new Set([meta.leaves.findIndex((l) => l.id === f.leaf)]);
  if (f.branch) {
    const s = new Set<number>();
    meta.leaves.forEach((l, i) => l.branch === f.branch && s.add(i));
    return s;
  }
  return null;
}

/**
 * Aggregate a cube under the filters. `by` groups by a dimension; "m" groups by month index.
 * `range` overrides the filter's month range (used for prior-period comparisons).
 */
export function query(
  cubes: Cubes,
  meta: Meta,
  f: Filters,
  by: Dim | "m" | null,
  range?: [number, number],
): QueryResult | null {
  const dims = activeDims(f);
  if (by && by !== "m" && !dims.includes(by)) dims.push(by);
  const key = pickCube(dims);
  if (!key) return null;
  const c: CubeColumns = cubes[key];
  const [lo, hi] = range ?? [f.from, f.to];
  const ls = leafSet(meta, f);
  const out = new Map<number, Agg>();
  const total: Agg = { n: 0, cap: 0 };
  const len = c.m.length;
  for (let i = 0; i < len; i++) {
    const m = c.m[i];
    if (m < lo || m > hi) continue;
    if (ls && !ls.has(c.leaf![i])) continue;
    if (f.stage !== null && c.stage![i] !== f.stage) continue;
    if (f.geo !== null && c.geo![i] !== f.geo) continue;
    if (f.band !== null && c.band![i] !== f.band) continue;
    const n = c.n[i];
    const cap = c.cap[i];
    total.n += n;
    total.cap = addCap(total.cap, cap);
    if (by) {
      const g = by === "m" ? m : (c[by] as number[])[i];
      const a = out.get(g);
      if (a) {
        a.n += n;
        a.cap = addCap(a.cap, cap);
      } else out.set(g, { n, cap });
    }
  }
  return { cube: key, byKey: out, total };
}

/** Month index -> period label index for the chosen granularity. */
export function periodOf(meta: Meta, m: number, gran: Filters["gran"]): string {
  const ym = meta.months[m];
  const y = ym.slice(0, 4);
  const mo = Number(ym.slice(5, 7));
  if (gran === "year") return y;
  if (gran === "quarter") return `${y}-Q${Math.ceil(mo / 3)}`;
  return ym;
}

export interface Period {
  key: string;
  label: string;
  months: number[];
  preliminary: boolean;
  partial: boolean; // period not fully inside the range or data
}

export function periods(meta: Meta, f: Filters): Period[] {
  const out: Period[] = [];
  const prelim = meta.months.indexOf(meta.preliminaryFrom);
  for (let m = f.from; m <= f.to; m++) {
    const k = periodOf(meta, m, f.gran);
    let p = out[out.length - 1];
    if (!p || p.key !== k) {
      p = { key: k, label: periodLabel(k, f.gran), months: [], preliminary: false, partial: false };
      out.push(p);
    }
    p.months.push(m);
    if (prelim >= 0 && m >= prelim) p.preliminary = true;
  }
  const full = f.gran === "year" ? 12 : f.gran === "quarter" ? 3 : 1;
  for (const p of out) p.partial = p.months.length < full;
  return out;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function periodLabel(k: string, gran: Filters["gran"]): string {
  if (gran === "year") return k;
  if (gran === "quarter") return `${k.slice(5)} ${k.slice(0, 4)}`;
  return `${MON[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`;
}
export function monthLabel(ym: string): string {
  return `${MON[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
}

export function seriesByPeriod(meta: Meta, f: Filters, byMonth: Map<number, Agg>): { p: Period; v: Agg }[] {
  return periods(meta, f).map((p) => {
    const v = { n: 0, cap: 0 };
    for (const m of p.months) {
      const a = byMonth.get(m);
      if (a) {
        v.n += a.n;
        v.cap = addCap(v.cap, a.cap);
      }
    }
    return { p, v };
  });
}
