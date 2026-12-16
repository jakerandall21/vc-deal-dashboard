import type { Filters } from "./types";
import { query, type Agg } from "./query";
import { equal, filterRows, minus, prior, sum, zero, type Data, type Ledger } from "./ledger";
import { companyKey } from "./research";
import { exclusions, type Lens } from "./surface";
import { source } from "./intelligence";

export type HistoryPoint = {
  month: string;
  total: Agg | null;
  company: Agg | null;
  preliminary: boolean;
};

// Keep a custom offset only while its entire comparison is available and disjoint.
export function selectPeriod(f: Filters, from: number, to: number): Filters {
  const lag = f.compareFrom == null ? 0 : f.from - f.compareFrom;
  const compareFrom = lag > to - from + 1 && lag <= from ? from - lag : undefined;
  return { ...f, from, to, compareFrom };
}

export function marketHistory(
  input: Data,
  f: Filters,
  lens: Lens,
  key: string | null = null,
): HistoryPoint[] {
  const raw = source(input);
  const { meta, cubes, deals } = raw;
  const full = { ...f, from: 0, to: meta.months.length - 1, compareFrom: undefined };
  const reported = query(cubes, meta, full, "m");
  if (!reported || (lens !== "all" && !deals)) throw Error("Monthly values unavailable");
  const before = prior(f);
  // Ranked exclusions belong to whole windows, never to individual months.
  // Fixed thresholds and stable IDs apply to the entire history.
  const removed =
    lens === "top10" || lens === "top50"
      ? [...exclusions(deals!, f, lens), ...(before ? exclusions(deals!, before, lens) : [])]
      : exclusions(deals ?? [], full, lens);
  const unknown = new Set(removed.filter((d) => d.stage === null).map((d) => d.m));
  const removedIds = new Set(removed.map((d) => d.id));
  const balances = reported.byKey;
  for (const d of filterRows({ ...raw, deals: removed }, full))
    balances.set(d.m, minus(balances.get(d.m) ?? zero, { n: 1, cap: d.size }));
  const trace =
    key && deals && meta.dealFloor === 100 && (f.band === null || meta.bands[f.band].id === "ge100")
      ? new Map<number, Agg>()
      : null;
  if (trace) {
    for (const d of filterRows(raw, full)) {
      if (!removedIds.has(d.id) && companyKey(d) === key)
        trace.set(d.m, sum([trace.get(d.m) ?? zero, { n: 1, cap: d.size }]));
    }
  }
  return meta.months.map((month, i) => {
    const preliminary = month >= meta.preliminaryFrom;
    if (f.stage !== null && unknown.has(i)) return { month, preliminary, total: null, company: null };
    const total = balances.get(i) ?? zero;
    const company = trace ? (trace.get(i) ?? zero) : null;
    const rest = minus(total, company ?? zero);
    if (rest.n < 0 || rest.cap < 0 || (!rest.n && rest.cap))
      throw Error("Monthly values differ from the market");
    return { month, preliminary, total, company };
  });
}

// Check the chart against the dashboard's independent ledger, including each
// individual month. Opposing errors would cancel out in a period sum.
export function matchesWindow(points: HistoryPoint[], f: Filters, book: Ledger, key: string | null) {
  const window = points.slice(f.from, f.to + 1);
  const companyMonths = new Map<number, Agg>();
  if (key)
    for (const d of book.rows) {
      if (companyKey(d) === key)
        companyMonths.set(d.m, sum([companyMonths.get(d.m) ?? zero, { cap: d.size, n: 1 }]));
    }
  return (
    window.length === f.to - f.from + 1 &&
    window.every((p, i) => p.total && equal(p.total, book.cur.byKey.get(f.from + i) ?? zero)) &&
    equal(sum(window.map((p) => p.total!)), book.cur.total) &&
    (!key || window.every((p, i) => p.company && equal(p.company, companyMonths.get(f.from + i) ?? zero)))
  );
}
