import { CUBE_DIMS as dimensions, addCap, query, supported, seriesByPeriod, type Agg } from "./query";
import type { Cubes, Deal, Dim, Filters, Meta } from "./types";
import { fmtMillions } from "./format";
import { classify, segments, software, tags } from "./classification";

export interface Data {
  leadership?: import("./leadership").LeadershipBook;
  meta: Meta;
  cubes: Cubes;
  deals: Deal[] | null;
  rowError?: string;
  removed?: Deal[];
  history?: Deal[];
}
export const zero = { cap: 0, n: 0 };
export function sum(xs: Iterable<Agg>): Agg {
  const out = { ...zero };
  for (const x of xs) {
    out.n += x.n;
    out.cap = addCap(out.cap, x.cap);
  }
  return out;
}
export function totalRows(ds: Deal[]): Agg {
  return { n: ds.length, cap: ds.reduce((t, d) => addCap(t, d.size), 0) };
}
export function minus(x: Agg, y: Agg) {
  return { n: x.n - y.n, cap: addCap(x.cap, -y.cap) };
}
// Ignore only floating-point accumulation noise (one billionth of a million USD).
export function equal(a: Agg, b: Agg) {
  return a.n === b.n && Math.abs(a.cap - b.cap) < 1e-9;
}
export function exact(x: Agg) {
  return `${x.cap < 0 ? "−" : ""}$${fmtMillions(Math.abs(x.cap))}M · ${x.n.toLocaleString("en-US")} ${Math.abs(x.n) === 1 ? "deal" : "deals"}`;
}
export function prior(f: Filters): Filters | null {
  const from = f.compareFrom ?? f.from - (f.to - f.from + 1);
  const to = from + f.to - f.from;
  return from < 0 || to < from || to >= f.from ? null : { ...f, from, to };
}
export function globalCut(f: Filters): Filters {
  return { ...f, leaf: null, branch: null, band: null, geo: null, stage: null };
}

// Compare all common monthly margins. Comparing only the grand totals would
// miss equal and opposite changes in two leaves, months, stages or bands.
export function auditCubes({ meta, cubes }: Pick<Data, "meta" | "cubes">) {
  // Period math is positional. Missing, duplicate or reordered months would
  // silently change the length and seasonality of every comparison.
  const calendar = meta.months;
  if (
    !calendar.length ||
    calendar.at(-1) !== meta.dataEnd ||
    calendar.some((m, i) => {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return true;
      if (i === 0) return false;
      const [y, n] = calendar[i - 1].split("-").map(Number);
      return new Date(Date.UTC(y, n, 1)).toISOString().slice(0, 7) !== m;
    })
  )
    throw Error("Invalid release calendar");
  for (const labels of [meta.stages, meta.geos, meta.bands]) {
    if (
      !labels.length ||
      labels.some((x) => !x.id) ||
      new Set(labels.map((x) => x.id)).size !== labels.length
    )
      throw Error("Invalid dimension labels");
  }
  if (meta.dealFloor !== 100 || !meta.bands.some((b) => b.id === "ge100"))
    throw Error("Invalid coverage floor");
  const sizes = {
    leaf: meta.leaves.length,
    stage: meta.stages.length,
    band: meta.bands.length,
    geo: meta.geos.length,
  };
  const branches = new Set(meta.branches.map((x) => x.id));
  if (
    branches.size !== meta.branches.length ||
    new Set(meta.leaves.map((x) => x.id)).size !== sizes.leaf ||
    meta.leaves.some((l) => !branches.has(l.branch))
  )
    throw Error("Invalid industry tree");
  const baseline = new Map<string, { cube: string; values: Map<string, Agg> }>();
  const issues: string[] = [];
  for (const name of Object.keys(dimensions) as (keyof Cubes)[]) {
    const c = cubes[name],
      dims = dimensions[name];
    const cols = [c.m, c.n, c.cap, ...dims.map((d) => c[d])];
    if (cols.some((xs) => !xs || xs.length !== c.m.length)) throw Error("Incomplete cube " + name);
    const groups = ["month" as const, ...dims];
    const margins = groups.map(() => new Map<string, Agg>());
    for (let j = 0; j < c.m.length; j++) {
      if (
        !Number.isInteger(c.m[j]) ||
        !meta.months[c.m[j]] ||
        !Number.isSafeInteger(c.n[j]) ||
        c.n[j] < 0 ||
        !Number.isFinite(c.cap[j]) ||
        c.cap[j] < 0 ||
        dims.some((d) => {
          const i = c[d]![j];
          return !Number.isInteger(i) || i < 0 || i >= sizes[d];
        })
      )
        throw Error("Invalid cube cell in " + name);
      groups.forEach((d, k) => {
        const id = meta.months[c.m[j]] + (d === "month" ? "" : " / " + c[d]![j]);
        const z = margins[k].get(id) ?? { ...zero };
        z.cap = addCap(z.cap, c.cap[j]);
        z.n += c.n[j];
        margins[k].set(id, z);
      });
    }
    const reported = meta.cubeTotals[name],
      actual = sum(margins[0].values());
    if (reported && !equal(actual, reported))
      issues.push(`${name} differs from run total by ${exact(minus(actual, reported))}`);
    groups.forEach((d, k) => {
      const first = baseline.get(d),
        values = margins[k];
      if (!first) {
        baseline.set(d, { cube: name, values });
        return;
      }
      for (const id of new Set([...values.keys(), ...first.values.keys()])) {
        const diff = minus(values.get(id) ?? zero, first.values.get(id) ?? zero);
        if (!equal(diff, zero)) issues.push(`${name} minus ${first.cube}, ${d} ${id}: ${exact(diff)}`);
      }
    });
  }
  return issues;
}
export function validateRows(meta: Meta, rows: Deal[]) {
  const ids = new Set<string>();
  for (const d of rows) {
    if (
      !d.id ||
      ids.has(d.id) ||
      !Number.isFinite(d.size) ||
      d.size < meta.dealFloor ||
      !meta.leaves[d.leaf] ||
      !meta.geos[d.geo] ||
      !meta.months[d.m] ||
      !/^\d{4}-\d{2}-\d{2}$/.test(d.date) ||
      !Number.isFinite(Date.parse(d.date)) ||
      new Date(d.date).toISOString().slice(0, 10) !== d.date ||
      d.date.slice(0, 7) !== meta.months[d.m] ||
      (d.stage !== null && !meta.stages[d.stage])
    )
      throw Error("Invalid or duplicate deal row");
    ids.add(d.id);
  }
  return rows;
}
export function filterRows({ meta, deals }: Data, f: Filters) {
  if (f.band !== null && meta.bands[f.band].id !== "ge100") return [];
  return (deals ?? []).filter(
    (d) =>
      d.m >= f.from &&
      d.m <= f.to &&
      (!f.branch || meta.leaves[d.leaf].branch === f.branch) &&
      (!f.leaf || meta.leaves[d.leaf].id === f.leaf) &&
      (f.stage === null || d.stage === f.stage) &&
      (f.geo === null || d.geo === f.geo),
  );
}
// A drill can ask for each segment and overlapping theme on the same rows.
// Cache only IDs, never aggregates or selected rows. Deal object identity keeps
// releases separate, and a local review/edit must invalidate its assignment.
type Assignment = Pick<Deal, "verticals" | "spaces" | "keywords" | "desc" | "reviewedSegment"> & {
  segment?: string;
  themes?: string[];
};
const assignments = new WeakMap<Deal, Assignment>();
function assignment(d: Deal): Assignment {
  const found = assignments.get(d);
  const { verticals, spaces, keywords, desc, reviewedSegment } = d;
  if (
    found &&
    found.verticals === verticals &&
    found.spaces === spaces &&
    found.keywords === keywords &&
    found.desc === desc &&
    found.reviewedSegment === reviewedSegment
  )
    return found;
  const next = { verticals, spaces, keywords, desc, reviewedSegment };
  assignments.set(d, next);
  return next;
}
function segmentId(d: Deal) {
  return (assignment(d).segment ??= classify(d).id);
}
export function rowScope(rows: Deal[], theme: string | null, segment: string | null) {
  if (!theme && !segment) return rows.slice();
  return rows.filter((d) => {
    if (segment && segmentId(d) !== segment) return false;
    if (!theme) return true;
    const ids = (assignment(d).themes ??= tags(d).map((t) => t.id));
    return ids.includes(theme);
  });
}

// Project only after the cube planner confirms this intersection is legal.
// Every removed row belongs to the upper band. Never touch smaller bands.
export function unknownStage(data: Data, f: Filters) {
  return data.removed?.some((d) => d.stage === null && d.m >= f.from && d.m <= f.to) ?? false;
}
function selected(data: Data, f: Filters, by: "m" | "band" | null) {
  const { meta, cubes, removed } = data;
  const res = query(cubes, meta, f, by);
  if (!res) throw Error("Unsupported scope");
  if (!removed?.length) return res;
  if (f.stage !== null && unknownStage(data, f))
    throw Error("Cannot allocate an unmapped exclusion to a stage");
  const floor = meta.bands.findIndex((b) => b.id === "ge100");
  for (const d of filterRows({ ...data, deals: removed }, f)) {
    const v = { cap: d.size, n: 1 };
    res.total = minus(res.total, v);
    if (by) {
      const i = by === "m" ? d.m : floor;
      res.byKey.set(i, minus(res.byKey.get(i) ?? zero, v));
    }
  }
  return res;
}
interface StageGap {
  m: number;
  geo: number;
  stage: number;
  difference: Agg;
}
export function ledger(data: Data, f: Filters, gaps: StageGap[] = []) {
  const { cubes, meta } = data;
  const cur = selected(data, f, "m");
  const rawGlobal = query(cubes, meta, globalCut(f), null)!.total;
  const rawSelected = query(cubes, meta, f, null)!.total;
  const excluded = { ...data, deals: data.removed ?? [] };
  const removedRows = filterRows(excluded, globalCut(f));
  const removed = totalRows(removedRows);
  const removedHere = totalRows(filterRows(excluded, f));
  const global = selected(data, globalCut(f), null).total;
  const rows = filterRows(data, f),
    recorded = totalRows(rows);
  const floor = meta.bands.findIndex((b) => b.id === "ge100");
  const bandOk = supported(f, "band") && floor >= 0 && meta.dealFloor === 100;
  const below = f.band !== null && f.band !== floor;
  const high = bandOk ? selected(data, { ...f, band: floor }, "m") : null;
  const eligible = high ? (below ? zero : high.total) : null;
  const low = bandOk
    ? sum([...selected(data, f, "band").byKey].filter(([i]) => i !== floor).map(([, v]) => v))
    : null;
  const issues: string[] = [];
  const byMonth = new Map<number, Agg>();
  for (const d of rows) {
    const z = byMonth.get(d.m) ?? { ...zero };
    z.n++;
    z.cap = addCap(z.cap, d.size);
    byMonth.set(d.m, z);
  }
  const offsets = new Map<number, Agg>();
  if (!below && data.deals) {
    for (let m = f.from; m <= f.to; m++) {
      const actual = byMonth.get(m) ?? zero,
        expected = (high ?? cur).byKey.get(m) ?? zero;
      const diff = minus(actual, expected);
      if (high && f.stage !== null && diff.n < 0) {
        const gap = sum(
          gaps
            .filter((g) => g.m === m && g.stage === f.stage && (f.geo === null || g.geo === f.geo))
            .map((g) => g.difference),
        );
        if (equal(sum([actual, gap]), expected)) {
          offsets.set(m, gap);
          continue;
        }
      }
      if (high ? !equal(diff, zero) : diff.n > 0 || diff.cap > 1e-9 || (!diff.n && !equal(diff, zero)))
        issues.push(
          `${meta.months[m]} · rows minus ${high ? "floor cube" : "selected total"}: ${exact(diff)}`,
        );
    }
  }
  if (eligible && low && !equal(sum([eligible, low]), cur.total))
    issues.push("Size bands differ from the selected total.");
  return {
    global,
    rawGlobal,
    rawSelected,
    removed,
    removedHere,
    removedRows,
    cur,
    rows,
    recorded,
    stageGap: sum(offsets.values()),
    stageOffsets: offsets,
    eligible,
    low,
    below,
    issues,
    series: seriesByPeriod(meta, f, cur.byKey),
  };
}
export type Ledger = ReturnType<typeof ledger>;
// Re-bucket the comparison by position in the selected window. Calendar
// quarters (especially partial ones) need not line up in the two windows.
export function comparisonSeries(f: Filters, series: Ledger["series"], previous: Ledger | null) {
  const before = prior(f);
  if (!before || !previous) return [];
  return series.map(({ p }) => {
    const indices = p.months.map((i) => before.from + i - f.from);
    return {
      from: indices[0],
      to: indices[indices.length - 1],
      v: sum(indices.map((i) => previous.cur.byKey.get(i) ?? zero)),
    };
  });
}

export interface Slice {
  id: string;
  name: string;
  total: Agg;
  trend: Agg[];
  residual?: boolean;
}
export function partition(data: Data, f: Filters, dim: Dim): Slice[] | null {
  const { meta } = data;
  if ((dim === "stage" && unknownStage(data, f)) || !supported(f, dim)) return null;
  const labels =
    dim === "leaf"
      ? f.leaf
        ? meta.leaves.filter((l) => l.id === f.leaf)
        : f.branch
          ? meta.leaves.filter((l) => l.branch === f.branch)
          : meta.branches
      : { stage: meta.stages, geo: meta.geos, band: meta.bands }[dim].filter(
          (_, i) => f[dim] === null || i === f[dim],
        );
  return labels.map(({ id, name }) => {
    const next =
      dim === "leaf"
        ? f.branch || f.leaf
          ? { ...f, leaf: id }
          : { ...f, branch: id }
        : {
            ...f,
            [dim]: { stage: meta.stages, geo: meta.geos, band: meta.bands }[dim].findIndex(
              (d) => d.id === id,
            ),
          };
    const res = selected(data, next, "m");
    return { id, name, total: res.total, trend: seriesByPeriod(meta, f, res.byKey).map((d) => d.v) };
  });
}
export function splitLeaf(data: Data, f: Filters, l: Ledger): Slice[] | null {
  if (!f.leaf || l.issues.length || (!l.below && !data.deals)) return null;
  const soft = software(data.meta, f.leaf);
  const domain = soft ? segments : [{ id: "all", name: "Qualifying Rounds" }];
  const byId = new Map(domain.map(({ id }) => [id, l.series.map(() => ({ ...zero }))]));
  const period = new Map<number, number>();
  l.series.forEach(({ p }, i) => p.months.forEach((m) => period.set(m, i)));
  for (const d of l.rows) {
    const entry = byId.get(soft ? segmentId(d) : "all")?.[period.get(d.m)!];
    if (!entry) throw Error("Deal outside industry split");
    entry.n++;
    entry.cap = addCap(entry.cap, d.size);
  }
  const parts = domain.map(({ id, name }) => {
    const trend = byId.get(id)!;
    return { id, name, total: sum(trend), trend };
  });
  const residual = l.low ?? minus(l.cur.total, l.recorded);
  const trend = l.series.map(({ v }, j) => minus(v, sum(parts.map((p) => p.trend[j]))));
  return [
    ...parts,
    {
      id: "residual",
      name: l.low ? "Deals under $100M" : "Unverified Remainder",
      total: residual,
      trend,
      residual: true,
    },
  ];
}
export function balanced(parts: Slice[], l: Ledger) {
  return (
    parts.every(
      (p) =>
        [p.total, ...p.trend].every((x) => x.n >= 0 && x.cap >= 0 && (x.n > 0 || !x.cap)) &&
        equal(sum(p.trend), p.total),
    ) &&
    equal(sum(parts.map((p) => p.total)), l.cur.total) &&
    l.series.every(({ v }, j) => equal(sum(parts.map((p) => p.trend[j])), v))
  );
}

// Check every month, including periods outside the active window. A transfer
// between leaves (or stage/geography cells) can leave global coverage unchanged.
export function auditCoverage({ meta, cubes, deals }: Data) {
  const issues: string[] = [];
  const gaps: StageGap[] = [];
  if (!deals) return { issues, gaps };
  const floor = meta.bands.findIndex((b) => b.id === "ge100");
  if (floor < 0 || meta.dealFloor !== 100)
    return { issues: ["The deal floor does not match the $100M+ size band."], gaps };

  const leaves = new Map<string, { m: number; balance: Agg }>();
  const regions = new Map<string, { m: number; geo: number; stages: Map<number | null, Agg> }>();
  function leaf(m: number, index: number, change: Agg) {
    const key = meta.months[m] + " · " + meta.leaves[index].id;
    leaves.set(key, { m, balance: sum([leaves.get(key)?.balance ?? zero, change]) });
  }
  function region(m: number, geo: number, stage: number | null, change: Agg) {
    const key = meta.months[m] + " · " + meta.geos[geo].id;
    const group = regions.get(key) ?? { m, geo, stages: new Map<number | null, Agg>() };
    group.stages.set(stage, sum([group.stages.get(stage) ?? zero, change]));
    regions.set(key, group);
  }
  for (const name of ["is", "tgs"] as const) {
    const c = cubes[name];
    for (let i = 0; i < c.m.length; i++) {
      if (c.band![i] !== floor) continue;
      const change = { n: -c.n[i], cap: -c.cap[i] };
      if (name === "is") leaf(c.m[i], c.leaf![i], change);
      else region(c.m[i], c.geo![i], c.stage![i], change);
    }
  }
  for (const d of deals) {
    const change = { n: 1, cap: d.size };
    leaf(d.m, d.leaf, change);
    region(d.m, d.geo, d.stage, change);
  }
  const unmatched = new Set<number>();
  for (const [key, { m, balance }] of leaves) {
    if (equal(balance, zero)) continue;
    unmatched.add(m);
    issues.push(key + " · records minus is $100M+ band · " + exact(balance));
  }
  for (const [key, { m, geo, stages }] of regions) {
    const deltas = [...stages].filter(([, v]) => !equal(v, zero));
    // An aggregate offset is explainable only with a single missing stage,
    // one exact opposite cell in this region and no leaf imbalance this month.
    // No stage is imputed to the underlying record.
    const missing = stages.get(null);
    const short = deltas.find(([stage]) => stage !== null);
    if (
      !unmatched.has(m) &&
      deltas.length === 2 &&
      missing?.n === 1 &&
      missing.cap >= meta.dealFloor &&
      short &&
      short[0] !== null &&
      equal(sum([missing, short[1]]), zero)
    ) {
      gaps.push({ m, geo, stage: short[0], difference: missing });
      continue;
    }
    for (const [stage, diff] of deltas) {
      const label = stage === null ? "No mapped stage" : meta.stages[stage].id;
      issues.push(key + " · " + label + " · records minus tgs $100M+ band · " + exact(diff));
    }
  }
  if (!issues.length) issues.push(...auditBounds({ meta, cubes, deals }).issues);
  return { issues, gaps };
}

// Industry × stage and industry × geography are all-size cubes. The recorded
// population is a lower bound. Never join those two cubes or infer a stage.
export function auditBounds({ meta, cubes, deals }: Data) {
  const issues: string[] = [];
  let checked = 0;
  for (const [cube, axis] of [
    ["it", "stage"],
    ["ig", "geo"],
  ] as const) {
    const c = cubes[cube],
      cells = new Map<string, Agg>();
    function add(m: number, leaf: number, index: number, delta: Agg) {
      const key = [m, leaf, index].join("/");
      cells.set(key, sum([cells.get(key) ?? zero, delta]));
    }
    for (let i = 0; i < c.m.length; i++) add(c.m[i], c.leaf![i], c[axis]![i], { n: c.n[i], cap: c.cap[i] });
    for (const d of deals ?? []) {
      const index = d[axis];
      if (index !== null) add(d.m, d.leaf, index, { n: -1, cap: -d.size });
    }
    checked += cells.size;
    for (const [key, residual] of cells) {
      if (residual.n < 0 || residual.cap < 0 || (!residual.n && residual.cap !== 0)) {
        const [m, leaf, index] = key.split("/").map(Number);
        issues.push(
          [
            meta.months[m],
            meta.leaves[leaf].name,
            (axis === "stage" ? meta.stages : meta.geos)[index].name,
            "Impossible remainder " + exact(residual),
          ].join(" · "),
        );
      }
    }
  }
  return { checked, issues };
}
