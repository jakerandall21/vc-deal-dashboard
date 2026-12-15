import type { Deal, Meta, Filters } from "./types";
import { terms, tags, themes, segmentEvidence } from "./classification";
import {
  type Ledger,
  type Data,
  totalRows,
  minus,
  equal,
  sum,
  filterRows,
  rowScope,
  unknownStage,
} from "./ledger";
import { investorIndex, companies, parties, participants } from "./research";
import { source } from "./intelligence";
import { project, type Lens } from "./surface";

export const strengths = ["Strong", "Inferred", "Mixed", "Limited", "Reviewed"] as const;
export function softwareEvidence(rows: Deal[]) {
  const grouped = rows.map((d) => ({ d, signal: segmentEvidence(d) }));
  return strengths.map((name) => {
    const records = grouped.filter((x) => x.signal.strength === name).map((x) => x.d);
    return { name, records, ...totalRows(records) };
  });
}

// A missing descriptor is unknown. It cannot substantiate a negative theme match.
export function themeBook(book: Ledger, id: string) {
  const known: Deal[] = [],
    other: Deal[] = [],
    missing: Deal[] = [];
  const groups = new Map(themes.map((t) => [t.id, [] as Deal[]]));
  for (const d of book.rows) {
    const matches = tags(d);
    for (const t of matches) groups.get(t.id)!.push(d);
    if (matches.some((t) => t.id === id)) known.push(d);
    else if (terms(d).length) other.push(d);
    else missing.push(d);
  }
  const matched = totalRows(known),
    untagged = totalRows(other),
    unknown = totalRows(missing);
  const stageGap = book.stageGap;
  const residual = book.low ?? minus(book.cur.total, book.recorded);
  const series = book.series.map(({ p, v }) => {
    const bucket = (ds: Deal[]) => totalRows(ds.filter((d) => p.months.includes(d.m)));
    const hit = bucket(known),
      rest = bucket(other),
      absent = bucket(missing);
    const offset = sum(p.months.flatMap((m) => book.stageOffsets.get(m) ?? []));
    return { p, hit, rest, absent, offset, gap: minus(v, sum([hit, rest, absent, offset])) };
  });
  const valid =
    !!groups.has(id) &&
    !book.issues.length &&
    equal(sum([matched, untagged, unknown]), book.recorded) &&
    equal(sum(series.map((x) => x.hit)), matched) &&
    equal(sum(series.map((x) => x.rest)), untagged) &&
    equal(sum(series.map((x) => x.absent)), unknown) &&
    equal(sum(series.map((x) => x.offset)), stageGap) &&
    equal(sum([matched, untagged, unknown, stageGap, residual]), book.cur.total) &&
    equal(sum(series.map((x) => x.gap)), residual) &&
    series.every((x) => x.gap.cap >= 0 && x.gap.n >= 0 && (!x.gap.cap || x.gap.n > 0));
  const overlap = themes.map((t) => {
    const ds = groups.get(t.id)!;
    const selected = new Set(ds.map((d) => d.id));
    return {
      id: t.id,
      name: t.name,
      all: totalRows(ds),
      shared: totalRows(known.filter((d) => selected.has(d.id))),
    };
  });
  return { matched, untagged, unknown, stageGap, residual, known, other, missing, series, overlap, valid };
}

// Each descriptor counts a deal once. Descriptors need not be mutually exclusive.
export function signals(rows: Deal[], prior: Deal[] | null, topic: string) {
  const pattern = themes.find((t) => t.id === topic)!.test;
  const count = (ds: Deal[]) => {
    const out = new Map<string, Deal[]>();
    for (const d of ds) {
      const words = new Set(terms(d).map((t) => t.text));
      for (const word of words) {
        if (
          word.length < 2 ||
          word.length > 54 ||
          pattern.test(word) ||
          /^(saas|b2b|b2c|software|technology|cloud|tmt|mobile|internet)$/.test(word)
        )
          continue;
        if (!out.has(word)) out.set(word, []);
        out.get(word)!.push(d);
      }
    }
    return out;
  };
  const former = count(prior ?? []);
  const current = count(rows);
  for (const word of former.keys()) if (!current.has(word)) current.set(word, []);
  return [...current]
    .map(([name, records]) => {
      const old = prior ? (former.get(name)?.length ?? 0) : null;
      return {
        name,
        records,
        priorRecords: former.get(name) ?? [],
        n: records.length,
        old,
        delta: old === null ? 0 : records.length - old,
      };
    })
    .filter((x) => Math.max(x.n, x.old ?? 0) >= 2)
    .sort((a, b) => b.delta - a.delta || b.n - a.n || a.name.localeCompare(b.name));
}
export function mix(meta: Meta, rows: Deal[], axis: "industry" | "geo" | "stage" = "industry") {
  const parts = new Map<string, Deal[]>();
  for (const d of rows) {
    const name =
      axis === "geo"
        ? meta.geos[d.geo].name
        : axis === "stage"
          ? d.stage === null
            ? "Unmapped"
            : meta.stages[d.stage].name
          : (meta.branches.find((b) => b.id === meta.leaves[d.leaf].branch)?.name ?? "Unclassified");
    if (!parts.has(name)) parts.set(name, []);
    parts.get(name)!.push(d);
  }
  return [...parts].map(([name, records]) => ({ name, records, ...totalRows(records) }));
}
export function shared(a: Deal[], b: Deal[]) {
  const ids = new Set(b.map((d) => d.id));
  return a.filter((x) => ids.has(x.id));
}
export function roleRows(ds: Deal[], name: string, lead = false) {
  return ds.filter((d) => (lead ? parties(d.leads) : participants(d)).includes(name));
}
export function investorHistory(ds: Deal[], name: string, lead: boolean) {
  return roleRows(ds, name, lead).sort(
    (a, b) => b.date.localeCompare(a.date) || b.size - a.size || a.id.localeCompare(b.id),
  );
}
export function activity(
  input: Data,
  cut: Filters,
  lens: Lens,
  theme: string | null,
  segment: string | null,
  name: string,
  lead: boolean,
) {
  const raw = source(input);
  const windows = [];
  for (let to = cut.to; to >= 0 && windows.length < 3; to -= 12) {
    const f = { ...cut, from: Math.max(to - 11, 0), to, compareFrom: undefined };
    const data = project(raw, f, lens);
    const rows =
      f.stage !== null && unknownStage(data, f)
        ? null
        : roleRows(rowScope(filterRows(data, f), theme, segment), name, lead);
    windows.push({
      f,
      totals: rows ? totalRows(rows) : null,
      leads: rows ? roleRows(rows, name, true).length : null,
    });
  }
  return windows.reverse();
}

type Index = ReturnType<typeof investorIndex>;
export function network(index: Index, focus: string, lead: boolean) {
  const ds = (x: Index extends Map<string, infer T> ? T : never) => (lead ? x.leads : x.rounds);
  const base = index.get(focus);
  if (!base) return [];
  const rows = ds(base);
  const partners = investorIndex(rows);
  return [
    { name: focus, rows },
    ...[...partners.values()]
      .filter((x) => x.name !== focus)
      .map((x) => ({
        name: x.name,
        rows: ds(index.get(x.name)!),
        count: ds(x).length,
      }))
      .filter((x) => x.count)
      .sort((a, b) => b.count - a.count || b.rows.length - a.rows.length || a.name.localeCompare(b.name))
      .slice(0, 4),
  ];
}

export function mixDimensions(meta: Meta, rows: Deal[]) {
  const dimensions = [
    { name: "Industry", key: (d: Deal) => "b:" + meta.leaves[d.leaf].branch },
    { name: "Geography", key: (d: Deal) => "g:" + d.geo },
    { name: "Stage", key: (d: Deal) => "s:" + d.stage },
  ];
  return dimensions.map((x) => ({ ...x, variable: new Set(rows.map(x.key)).size > 1 }));
}

// Equal weight per variable marginal distribution. The score is their mean histogram intersection.
export function peers(meta: Meta, index: Index, focus: string, lead: boolean) {
  const records = (name: string) => (lead ? index.get(name)!.leads : index.get(name)!.rounds);
  const axes = mixDimensions(meta, [...index.keys()].flatMap(records)).filter((x) => x.variable);
  if (!axes.length) return [];
  const vector = (ds: Deal[]) => {
    const bins = new Map<string, number>();
    for (const d of ds) for (const key of axes.map((x) => x.key(d))) bins.set(key, (bins.get(key) ?? 0) + 1);
    return bins;
  };
  const rows = records(focus);
  if (rows.length < 3) return [];
  const base = vector(rows);
  return [...index.keys()]
    .flatMap((name) => {
      const ds = records(name);
      if (name === focus || ds.length < 3) return [];
      const weights = vector(ds);
      let score = 0;
      for (const [key, n] of weights)
        score += Math.min(n / ds.length, (base.get(key) ?? 0) / rows.length) / axes.length;
      return [{ name, score: Math.min(1, score), n: ds.length, common: shared(rows, ds).length }];
    })
    .sort((a, b) => b.score - a.score || b.n - a.n || a.name.localeCompare(b.name))
    .slice(0, 6);
}
export function repeated(rows: Deal[]) {
  return companies(rows)
    .filter((x) => x.rounds.length > 1)
    .sort((a, b) => b.total.n - a.total.n || b.total.cap - a.total.cap);
}
