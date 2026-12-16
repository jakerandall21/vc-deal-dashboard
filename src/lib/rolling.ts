import type { Filters, Deal, Measure } from "./types";
import type { Gaps } from "./intelligence";
import { query, supported, type Agg } from "./query";
import { zero, sum, minus, equal, totalRows, filterRows, type Data } from "./ledger";
import { bySize, exclusions, type Lens } from "./surface";
import { benchmark, companyKey } from "./research";

export type Slice = { total: Agg; rows: Deal[] };
export type WindowPoint = Slice & {
  from: number;
  to: number;
  preliminary: boolean;
  gross: Agg;
  lower: Agg;
  middle: Agg;
  mega: Agg;
  gap: Agg;
  first: Slice;
  last: Slice;
};

const valid = (v: Agg) => v.cap >= 0 && v.n >= 0 && (v.n > 0 || !v.cap);
function verify(ok: boolean) {
  if (!ok) throw Error("Rolling totals do not reconcile.");
}

// Compare adjacent endpoints, not the two (usually non-overlapping) comparison periods.
// A top-N exclusion can replace a deal in the shared months. The change in that
// intersection must be established from IDs, never plugged from the difference.
export function rollForward(before: WindowPoint, now: WindowPoint) {
  verify(now.to === before.to + 1 && now.from === before.from + 1);
  const was = new Set(before.rows.map((d) => d.id)),
    is = new Set(now.rows.map((d) => d.id));
  const restored = now.rows.filter((d) => d.m !== now.to && !was.has(d.id));
  const removed = before.rows.filter((d) => d.m !== before.from && !is.has(d.id));
  const reranked = minus(totalRows(restored), totalRows(removed));
  const incoming = now.last,
    outgoing = before.first;
  const delta = sum([minus(incoming.total, outgoing.total), reranked]);
  verify(equal(sum([before.total, delta]), now.total));
  verify(
    equal(
      minus(totalRows(now.rows), totalRows(before.rows)),
      sum([minus(totalRows(incoming.rows), totalRows(outgoing.rows)), reranked]),
    ),
  );
  return { before, incoming, outgoing, restored, removed, reranked, delta };
}

// Monthly controls are read once from one legal cube per query. Rebuild each
// endpoint from the unprojected snapshot, including the months shared with today.
export function rollingSeries(input: Data, f: Filters, lens: Lens, gaps: Gaps) {
  const { meta, cubes } = input,
    deals = input.history ?? input.deals;
  if (!deals) throw Error("Records unavailable.");
  const length = f.to - f.from + 1;
  const floor = meta.bands.findIndex((b) => b.id === "ge100");
  verify(length > 0 && floor >= 0 && meta.dealFloor === 100 && f.to < meta.months.length);
  const raw = query(cubes, meta, f, "m", [0, f.to]);
  if (!raw) throw Error("Unsupported market.");
  const below = f.band !== null && f.band !== floor;
  const verified = supported(f, "band");
  const high = verified && !below ? query(cubes, meta, { ...f, band: floor }, "m", [0, f.to])!.byKey : null;
  const selected = filterRows({ meta, cubes, deals }, { ...f, from: 0 }).sort(bySize);
  const ids = new Set(selected.map((d) => d.id));
  verify(ids.size === selected.length);
  const monthly = Array.from({ length: f.to + 1 }, (_, m) => {
    const gross = raw.byKey.get(m) ?? zero;
    const recorded = totalRows(selected.filter((d) => d.m === m));
    const gap = high
      ? sum(
          gaps
            .filter((g) => g.stage === f.stage && g.m === m && (f.geo === null || g.geo === f.geo))
            .map((g) => g.difference),
        )
      : zero;
    if (high) verify(equal(high.get(m) ?? zero, sum([recorded, gap])));
    const lower = minus(gross, sum([recorded, gap]));
    verify(valid(lower) && (f.band !== floor || equal(lower, zero)));
    return { gross, lower, gap };
  });
  const points = Array.from({ length: f.from + 1 }, (_, from): WindowPoint | null => {
    const to = from + length - 1;
    const excluded = exclusions(deals, { ...f, from, to }, lens);
    // Preserve the calendar slot even if an exclusion has no mapped stage.
    if (f.stage !== null && excluded.some((d) => d.stage === null)) return null;
    const removed = excluded.filter((d) => ids.has(d.id));
    const skip = new Set(removed.map((d) => d.id));
    const rows = selected.filter((d) => d.m >= from && d.m <= to && !skip.has(d.id));
    const months = monthly.slice(from, to + 1);
    const gross = sum(months.map((m) => m.gross));
    const total = minus(gross, totalRows(removed));
    const lower = sum(months.map((m) => m.lower)),
      gap = sum(months.map((m) => m.gap));
    const middle = totalRows(rows.filter((d) => d.size < 1000)),
      mega = totalRows(rows.filter((d) => d.size >= 1000));
    const edge = (m: number): Slice => ({
      total: minus(monthly[m].gross, totalRows(removed.filter((d) => d.m === m))),
      rows: rows.filter((d) => d.m === m),
    });
    verify(valid(total) && equal(sum([lower, gap, middle, mega]), total));
    return {
      from,
      to,
      gross,
      preliminary: meta.months[to] >= meta.preliminaryFrom,
      total,
      rows,
      lower,
      gap,
      middle,
      mega,
      first: edge(from),
      last: edge(to),
    };
  });
  const moves = points.map((p, i) => (p && points[i - 1] ? rollForward(points[i - 1]!, p) : null));
  return { points, moves, verified, length, below, hasGap: points.some((p) => p && p.gap.n > 0) };
}
export type Series = ReturnType<typeof rollingSeries>;

export function position(series: Series, index: number, m: Measure) {
  const point = series.points[index];
  if (!point) return null;
  const earlier = series.points.slice(0, index).filter((p): p is WindowPoint => p !== null);
  const values = earlier.map((p) => p.total[m]);
  const value = point.total[m],
    stats = benchmark(value, values);
  return {
    reportedRank: 1 + earlier.filter((x) => x.gross[m] > point.gross[m]).length,
    rank: 1 + values.filter((x) => x > value).length,
    count: earlier.length + 1,
    stats,
    peak: earlier.find((p) => p.total[m] === stats?.high),
  };
}

// Gross round amounts, never checks attributed to participating investors.
// The three disjoint groups telescope to each month’s / window’s exact total.
export function attribution(scope: Slice, limit = 5) {
  const leaders = scope.rows.slice(0, limit);
  const top = totalRows(leaders);
  const others = totalRows(scope.rows.slice(limit));
  const remainder = minus(scope.total, totalRows(scope.rows));
  verify(valid(remainder) && equal(sum([top, others, remainder]), scope.total));
  return { leaders, top, others, remainder };
}

// A company may have several closes in either window. Keep every Deal ID once
// per side. Missing company IDs remain distinct; never group on display name.
export function companyChanges(now: Slice, prior: Slice) {
  const groups = new Map<string, { name: string; current: Deal[]; previous: Deal[] }>();
  for (const [period, scope] of [
    ["current", now],
    ["previous", prior],
  ] as const)
    for (const d of scope.rows) {
      const id = companyKey(d);
      const group = groups.get(id) ?? { name: d.company, current: [] as Deal[], previous: [] as Deal[] };
      group[period].push(d);
      groups.set(id, group);
    }
  const rows = Array.from(groups, ([id, g]) => {
    const value = totalRows(g.current),
      was = totalRows(g.previous);
    return { ...g, id, value, was, delta: minus(value, was) };
  }).sort((a, b) => Math.abs(b.delta.cap) - Math.abs(a.delta.cap) || a.id.localeCompare(b.id));
  const outside = minus(minus(now.total, totalRows(now.rows)), minus(prior.total, totalRows(prior.rows)));
  const change = minus(now.total, prior.total);
  verify(equal(sum([...rows.map((x) => x.delta), outside]), change));
  return { rows, outside, change };
}
