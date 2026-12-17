import type { Deal, Filters } from "./types";
import { addCap, query, supported, type Agg } from "./query";
import {
  type Data,
  type Ledger,
  balanced,
  equal,
  filterRows,
  minus,
  prior,
  rowScope,
  splitLeaf,
  sum,
  totalRows,
  zero,
} from "./ledger";
import { bySize } from "./surface";

function verify(condition: unknown): asserts condition {
  if (!condition) throw Error("Market map does not reconcile");
}

export type EntryStatus = "first" | "repeat" | "tied" | "unknown";

// Compute first observations before *any* selection, including exclusions.
// Two deal IDs on the first date cannot be put in chronological order.
export function firstRecorded(history: Deal[]) {
  const earliest = new Map<string, { date: string; tied: boolean }>();
  for (const d of history) {
    if (!d.companyId) continue;
    const first = earliest.get(d.companyId);
    if (!first || d.date < first.date) earliest.set(d.companyId, { date: d.date, tied: false });
    else if (d.date === first.date) first.tied = true;
  }
  return (rows: Deal[]) => {
    const groups: Record<EntryStatus, Deal[]> = { first: [], repeat: [], tied: [], unknown: [] };
    for (const d of rows) {
      const first = earliest.get(d.companyId);
      if (d.companyId) verify(first && first.date <= d.date);
      const status = !first ? "unknown" : first.date < d.date ? "repeat" : first.tied ? "tied" : "first";
      groups[status].push(d);
    }
    verify(equal(sum(Object.values(groups).map(totalRows)), totalRows(rows)));
    verify(new Set(groups.first.map((d) => d.companyId)).size === groups.first.length);
    return groups;
  };
}

export type MapValue = {
  total: Agg;
  below: Agg | null;
  largest: Deal | null;
};
export type MapCell = {
  id: string;
  name: string;
  industry: string;
  branch: string;
  now: MapValue;
  old: MapValue | null;
  shift: number | null;
};
export type MapColumn = { id: string; name: string; total: Agg; cells: MapCell[] };
export type LeafCell = MapCell & { residual?: boolean };

function shift(f: Filters, book: Ledger, previous: Ledger | null, now: MapValue, old: MapValue | null) {
  const m = f.measure;
  return previous && old && book.cur.total[m] && previous.cur.total[m]
    ? 100 * (now.total[m] / book.cur.total[m] - old.total[m] / previous.cur.total[m])
    : null;
}

function leafValues(data: Data, f: Filters, book: Ledger) {
  const parts = splitLeaf(data, f, book);
  if (!parts) return null;
  verify(balanced(parts, book));
  verify(filterRows({ ...data, deals: book.rows }, f).length === book.rows.length);
  return parts.map(({ id, name, total, residual }) => {
    let largest: Deal | null = null;
    if (!residual && total.n) {
      const rows = rowScope(book.rows, null, id === "all" ? null : id);
      verify(equal(totalRows(rows), total));
      for (const d of rows) if (!largest || bySize(d, largest) < 0) largest = d;
    }
    const value: MapValue = { total, largest, below: residual ? book.low : null };
    return { id, name, residual, value };
  });
}

// A leaf changes the denominator to the selected sub-industry. Only the
// software taxonomy is a partition. Overlapping themes never get tile area.
export function leafMap(data: Data, f: Filters, book: Ledger, previous: Ledger | null): LeafCell[] | null {
  if (!f.leaf || !supported(f)) return null;
  const parent = data.meta.leaves.find((x) => x.id === f.leaf);
  verify(parent && (!f.branch || parent.branch === f.branch));
  const before = prior(f);
  verify(!!previous === !!before);
  const now = leafValues(data, f, book);
  const past = before && previous && leafValues(data, before, previous);
  if (!now || (before && !past)) return null;
  return now
    .map(({ id, name, residual, value }) => {
      const old = past?.find((x) => x.id === id)?.value ?? null;
      verify(!!old === !!before);
      return {
        id,
        name,
        residual,
        branch: parent.branch,
        industry: parent.name,
        now: value,
        old,
        shift: shift(f, book, previous, value, old),
      };
    })
    .sort((a, b) => b.now.total[f.measure] - a.now.total[f.measure] || a.name.localeCompare(b.name));
}

function values(data: Data, f: Filters, book: Ledger) {
  const { meta, cubes } = data;
  const result = query(cubes, meta, f, "leaf");
  if (!result) return null;
  verify(!book.issues.length);
  const scoped = filterRows({ ...data, deals: data.removed ?? [] }, f);
  const totals = result.byKey;
  for (const d of scoped) {
    totals.set(d.leaf, minus(totals.get(d.leaf) ?? zero, { cap: d.size, n: 1 }));
  }
  verify(equal(sum(totals.values()), book.cur.total));
  // Industry × stage or geography has no independently verifiable size split.
  // Sum the actual lower-band cells. Never treat unmatched records as small deals.
  const low = new Map<number, Agg>();
  const floor = meta.bands.findIndex((b) => b.id === "ge100");
  const hasSize = f.stage === null && f.geo === null && floor >= 0 && meta.dealFloor === 100;
  if (hasSize) {
    const c = cubes.is;
    for (let i = 0; i < c.m.length; i++) {
      const j = c.leaf![i],
        band = c.band![i];
      if (c.m[i] < f.from || c.m[i] > f.to || band === floor || (f.band !== null && band !== f.band))
        continue;
      if ((f.branch && meta.leaves[j].branch !== f.branch) || (f.leaf && meta.leaves[j].id !== f.leaf))
        continue;
      const v = low.get(j) ?? { ...zero };
      v.n += c.n[i];
      v.cap = addCap(v.cap, c.cap[i]);
      low.set(j, v);
    }
    verify(book.low && equal(sum(low.values()), book.low));
  }
  // Each cell needs one winner and a control total, not a sorted copy of its records.
  const rows = meta.leaves.map(() => ({ recorded: { ...zero }, largest: null as Deal | null }));
  for (const d of book.rows) {
    const cell = rows[d.leaf];
    cell.recorded.n++;
    cell.recorded.cap = addCap(cell.recorded.cap, d.size);
    if (!cell.largest || bySize(d, cell.largest) < 0) cell.largest = d;
  }
  return meta.leaves.map((_, i): MapValue => {
    const total = totals.get(i) ?? zero;
    const below = hasSize ? (low.get(i) ?? zero) : null;
    const { recorded, largest } = rows[i];
    verify(
      total.n >= recorded.n && total.cap >= recorded.cap && (total.n > recorded.n || equal(total, recorded)),
    );
    if (below && data.deals) verify(equal(sum([below, recorded]), total));
    return { total, below, largest };
  });
}

// Each column's fraction of the market × a cell's fraction of the column
// equals that cell's share of the selected market. Keep zeros for the table.
export function marketMap(data: Data, f: Filters, book: Ledger, previous: Ledger | null): MapColumn[] | null {
  const before = prior(f);
  const now = values(data, f, book);
  if (!now) return null;
  verify(!!previous === !!before);
  const old = before && previous ? values(data, before, previous) : null;
  const { meta } = data,
    m = f.measure;
  const columns = meta.branches
    .filter((b) => !f.branch || f.branch === b.id)
    .map((b) => {
      const cells: MapCell[] = [];
      meta.leaves.forEach((leaf, i) => {
        if (leaf.branch !== b.id || (f.leaf && f.leaf !== leaf.id)) return;
        cells.push({
          id: leaf.id,
          name: leaf.name,
          branch: b.id,
          industry: b.name,
          now: now[i],
          old: old?.[i] ?? null,
          shift: shift(f, book, previous, now[i], old?.[i] ?? null),
        });
      });
      cells.sort((a, b) => b.now.total[m] - a.now.total[m] || a.name.localeCompare(b.name));
      return { id: b.id, name: b.name, cells, total: sum(cells.map((c) => c.now.total)) };
    })
    .sort((a, b) => b.total[m] - a.total[m] || a.name.localeCompare(b.name));
  verify(equal(sum(columns.map((c) => c.total)), book.cur.total));
  if (previous)
    verify(equal(sum(columns.flatMap((b) => b.cells.map((c) => c.old!.total))), previous.cur.total));
  return columns;
}
