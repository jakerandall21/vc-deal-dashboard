import type { Deal, Filters } from "./types";
import type { Ledger, Data } from "./ledger";
import { prior, ledger, partition, balanced, unknownStage } from "./ledger";
import { growth, project, type Lens } from "./surface";
import { source, type Gaps } from "./intelligence";
import { supported } from "./query";
import { equal, minus, sum, totalRows } from "./ledger";
import { companies, investorIndex } from "./research";
import type { indexHistory } from "./evidence";

type History = ReturnType<typeof indexHistory>;
export function quartiles(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  function q(frac: number) {
    const k = frac * (sorted.length - 1),
      i = Math.floor(k);
    return sorted[i] + (k - i) * (sorted[Math.ceil(k)] - sorted[i]);
  }
  return { lower: q(0.25), median: q(0.5), upper: q(0.75), n: values.length };
}

// A selected round keeps its place in actual company history even when an
// earlier observation is outside the market, date range, or chosen scenario.
export function structure(l: Ledger, h: History) {
  const identified = l.rows.filter((d) => !!d.companyId);
  const known = totalRows(identified);
  const leaders = companies(identified).sort((a, b) => b.total.cap - a.total.cap || a.id.localeCompare(b.id));
  const hhi = known.cap ? 10000 * leaders.reduce((v, x) => v + (x.total.cap / known.cap) ** 2, 0) : null;
  const active = investorIndex(l.rows);
  const investors = [...active.values()]
    .map((x) => ({ ...x, breadth: new Set(x.rounds.map((r) => r.companyId).filter(Boolean)).size }))
    .sort(
      (a, b) => b.breadth - a.breadth || b.rounds.length - a.rounds.length || a.name.localeCompare(b.name),
    );
  const gaps: { days: number; d: Deal; date: string }[] = [],
    pricing: { multiple: number; d: Deal; date: string }[] = [];
  const groups: { first: Deal[]; repeat: Deal[]; other: Deal[] } = { first: [], repeat: [], other: [] };
  const issuers = new Map<string, Deal[]>();
  for (const d of l.rows) {
    const prior = h.prior.get(d.id);
    const comp = h.comparisons.get(d.id);
    if (comp) pricing.push({ d, multiple: comp.multiple, date: comp.date });
    if (prior?.date && !prior.sameDay) {
      const days = (Date.parse(d.date) - Date.parse(prior.date)) / 86400000;
      if (Number.isFinite(days) && days > 0) gaps.push({ days, d, date: prior.date });
    }
    if (!d.companyId || !prior) groups.other.push(d);
    else {
      const rows = issuers.get(d.companyId) ?? [];
      rows.push(d);
      issuers.set(d.companyId, rows);
    }
  }
  let first = 0,
    repeat = 0;
  for (const rows of issuers.values()) {
    const earliest = rows.reduce((a, b) => (a.date < b.date ? a : b));
    if (h.prior.get(earliest.id)?.date) {
      groups.repeat.push(...rows);
      repeat++;
    } else {
      groups.first.push(...rows);
      first++;
    }
  }
  const totals = {
    first: totalRows(groups.first),
    repeat: totalRows(groups.repeat),
    other: totalRows(groups.other),
  };
  const residual = minus(l.cur.total, l.recorded);
  const mega = totalRows(l.rows.filter((d) => d.size >= 1000));
  const mid = totalRows(l.rows.filter((d) => d.size < 1000));
  const top = sum(leaders.slice(0, 3).map((x) => x.total));
  if (
    !equal(sum(Object.values(totals)), l.recorded) ||
    !equal(sum([mid, mega, residual]), l.cur.total) ||
    !equal(sum(leaders.map((x) => x.total)), known) ||
    first + repeat !== leaders.length ||
    !equal(sum([totals.first, totals.repeat]), known) ||
    top.cap > known.cap ||
    residual.n < 0 ||
    residual.cap < 0
  )
    throw Error("Market structure does not reconcile");
  return {
    leaders,
    known,
    hhi,
    first,
    repeat,
    groups,
    totals,
    residual,
    mega,
    mid,
    investors,
    gaps,
    pricing,
    top,
    size: quartiles(l.rows.map((d) => d.size)),
    pace: quartiles(gaps.map((x) => x.days)),
    multiple: quartiles(pricing.map((x) => x.multiple)),
  };
}

// Use the user's comparison lag twice. Each period starts from the source
// snapshot and uses its own worldwide exclusions.
export function acceleration(input: Data, f: Filters, lens: Lens, gaps: Gaps) {
  const middle = prior(f);
  if (!middle || f.leaf || !supported(f, "leaf")) return null;
  const step = f.from - middle.from;
  if (middle.from < step) return null;
  const first = { ...middle, from: middle.from - step, to: middle.to - step };
  const cuts = [first, middle, f];
  const periods = cuts.map((cut) => {
    const one = { ...cut, compareFrom: undefined };
    const data = project(source(input), one, lens);
    if (one.stage !== null && unknownStage(data, one)) return null;
    const book = ledger(data, one, gaps);
    const groups = partition(data, one, "leaf");
    if (!groups || book.issues.length || !balanced(groups, book)) return null;
    return groups;
  });
  if (periods.some((g) => !g)) return null;
  const rows = periods[2]!
    .map((x) => {
      const a = periods[0]!.find((t) => t.id === x.id)!.total;
      const b = periods[1]!.find((t) => t.id === x.id)!.total;
      const now = x.total;
      const earlier = growth(b.cap, a.cap),
        latest = growth(now.cap, b.cap);
      return {
        id: x.id,
        name: x.name,
        a,
        b,
        now,
        earlier,
        latest,
        change: latest == null || earlier == null ? null : latest - earlier,
      };
    })
    .filter((x) => x.a.n || x.b.n || x.now.n)
    .sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity) || b.now.cap - a.now.cap);
  return { cuts, rows };
}
