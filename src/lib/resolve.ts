import type { Cubes, CubeColumns, Deal, Dim } from "./types";
import type { Dataset } from "./dataset";
import { compareSizeDesc } from "./dataset";
import { pickCube, periods, type Agg, type Period } from "./query";
import { companyFacts, dealName, rowsLabel, scopeExists, scopeName, segmentInfo, type Scope, type SegmentId, type SegmentPart } from "./scope";
import { capText, dealsText, listText, pctText, rangeLabel } from "./text";
import { toFilters, type GlobalState } from "./urlState";

/** Where an answer comes from: exact pivot cubes, or $100M+ deal rows. */
export type Source = "pivot" | "rows";
/** Cube key. */
export type CubeKey = keyof Cubes;

/**
 * What to break the answer down by. "children" follows the drill tree (All VC -> branches,
 * branch -> leaves, leaf -> segments, segment and theme -> companies, company -> deals).
 * "segments" is the AI split (ai / other / under-floor) for All VC, a branch or a leaf.
 */
export type By = "children" | "segments" | "stage" | "geo" | "band" | "branch" | "leaf";

/** A question for resolve(). */
export interface ResolveRequest {
  scope: Scope;
  /** Period, granularity, ranking measure, filters and the exclude lens. `split` is ignored; pass `by`. */
  state: GlobalState;
  by?: By | null;
  /** Force a path (tests and comparisons). "pivot" returns unavailable when no cube can answer. */
  force?: Source;
  /** How many of the largest remaining deals to return as trend annotations (default 3, rows permitting). */
  annotate?: number;
}

/** Coverage descriptor, rendered by every panel as a coverage tag. */
export interface Coverage {
  source: Source;
  /** "All deals" or "$100M+ deals". */
  label: string;
  /** Ready-to-render tag text, e.g. "$100M+ deals, 62% of capital in Software, Early stage". */
  text: string;
  /** Rows path only: capital and deals of the matching rows over the period, before any lens. */
  rows?: Agg;
  /** Rows path only: the nearest pivot-answerable superset the coverage share is measured against. */
  superset?: { description: string; cube: CubeKey; total: Agg };
  /** Rows path only: rows capital / superset capital; null when the superset has no capital. */
  share?: number | null;
}

/** One period of a series, with v1's preliminary and partial flags. */
export interface SeriesPoint extends Agg {
  key: string;
  label: string;
  months: number[];
  preliminary: boolean;
  partial: boolean;
}

/** Where clicking a group leads. */
export interface Drill {
  scope?: Scope;
  /** Set a global filter instead of changing scope (stage, geo and band groups). */
  filter?: Partial<Pick<GlobalState, "stage" | "geo" | "band">>;
  /** Fragment on the scope's page, e.g. "deal-<id>". */
  hash?: string;
}

/** One bar of a breakdown. */
export interface Group {
  /** Stable id: branch id, leaf id, stage/geo/band id, segment part, company id or deal id. */
  key: string;
  name: string;
  total: Agg;
  /** Share of the result total, null when the total is zero. */
  share: { cap: number | null; n: number | null };
  /** Aligned with Resolved.series. */
  series: Agg[];
  /** "residual" marks the under-floor segment: pivot total minus rows. */
  source: Source | "residual";
  drill: Drill | null;
}

/** State of the "excluding the N largest deals" lens. */
export interface LensInfo {
  requested: number;
  excluded: number;
  deals: Deal[];
  total: Agg;
  /** Plain sentence for the UI, e.g. "Excluding the 10 largest deals, $312.4B in total." */
  text: string;
}

/** Largest-deal annotation for a trend chart. */
export interface Annotation {
  deal: Deal;
  periodIndex: number;
  periodKey: string;
}

/** A visible data warning. Never silently corrected. */
export interface DataWarning {
  kind: "negative-residual" | "unplaced-rows";
  text: string;
  months?: { month: string; label: string; cap: number; n: number }[];
}

/** A successful answer. Every number a panel shows is in here. */
export interface Resolved {
  status: "ok";
  source: Source;
  /** Cube used for the total (pivot path), else null. */
  cube: CubeKey | null;
  coverage: Coverage;
  /** True when groups come from different sources (the AI split). `notes` says how. */
  mixedSources: boolean;
  scopeName: string;
  from: number;
  to: number;
  range: string;
  total: Agg;
  series: SeriesPoint[];
  by: By | null;
  groups: Group[] | null;
  /** True when groups are ranked by the state's measure; false for ordered dimensions. */
  ranked: boolean;
  lens: LensInfo | null;
  annotations: Annotation[];
  warnings: DataWarning[];
  notes: string[];
  /** Set for theme scopes: the UI must render `overlap.text` wherever theme numbers appear. */
  overlap: OverlapCaveat | null;
}

/** Caveat for PitchBook verticals (themes). `overlapping` is always true; the type forces the UI to handle it. */
export interface OverlapCaveat {
  overlapping: true;
  text: string;
}

/** The data cannot answer; `reason` is a plain sentence for the UI. */
export interface Unavailable {
  status: "unavailable";
  reason: string;
  source: Source | null;
}

/** Result of resolve(). */
export type Resolution = Resolved | Unavailable;

// ---------------------------------------------------------------------------------------

type GroupDim = "branch" | "leaf" | "stage" | "geo" | "band" | "company" | "deal";

interface Monthly {
  cap: Float64Array;
  n: Float64Array;
}
const monthly = (len: number): Monthly => ({ cap: new Float64Array(len), n: new Float64Array(len) });

/** Industry and row constraints implied by a scope. */
export interface ScopeConstraint {
  /** Leaf indexes the scope is limited to, or null for all leaves. */
  leaves: number[] | null;
  companyId: string | null;
  segment: SegmentId | null;
  vertical: string | null;
  /** True for all, branch and leaf: scopes a pivot can answer. */
  pivotable: boolean;
  /** Name used for the coverage superset ("All VC", a branch or a leaf name). */
  coverName: string;
}

/** Constraints for a scope, or null when the scope is not in the data. */
export function scopeConstraint(ds: Dataset, s: Scope): ScopeConstraint | null {
  if (!scopeExists(ds, s)) return null;
  const base = { companyId: null, segment: null, vertical: null };
  switch (s.kind) {
    case "all":
      return { ...base, leaves: null, pivotable: true, coverName: "All VC" };
    case "branch": {
      const bi = ds.slugs.branchById.get(s.branch)!;
      return { ...base, leaves: ds.leavesOfBranch[bi], pivotable: true, coverName: ds.meta.branches[bi].name };
    }
    case "leaf": {
      const li = ds.slugs.leafById.get(s.leaf)!;
      return { ...base, leaves: [li], pivotable: true, coverName: ds.meta.leaves[li].name };
    }
    case "segment": {
      const li = ds.slugs.leafById.get(s.leaf)!;
      return { ...base, segment: s.segment, leaves: [li], pivotable: false, coverName: ds.meta.leaves[li].name };
    }
    case "company": {
      const f = companyFacts(ds, s.companyId)!;
      return { ...base, companyId: s.companyId, leaves: [f.leaf], pivotable: false, coverName: ds.meta.leaves[f.leaf].name };
    }
    case "theme":
      return { ...base, vertical: s.vertical, leaves: null, pivotable: false, coverName: "All VC" };
  }
}

function childDim(s: Scope): GroupDim | "segments" {
  switch (s.kind) {
    case "all":
      return "branch";
    case "branch":
      return "leaf";
    case "leaf":
      return "segments";
    case "segment":
    case "theme":
      return "company";
    case "company":
      return "deal";
  }
}

/** Pivot dims needed for a constraint set plus an optional group dim. */
function dimsFor(leafConstrained: boolean, f: Pick<GlobalState, "stage" | "geo" | "band">, g: GroupDim | null): Dim[] {
  const d: Dim[] = [];
  if (leafConstrained || g === "branch" || g === "leaf") d.push("leaf");
  if (f.stage !== null || g === "stage") d.push("stage");
  if (f.geo !== null || g === "geo") d.push("geo");
  if (f.band !== null || g === "band") d.push("band");
  return d;
}

interface PivotWhere {
  leaves: Set<number> | null;
  stage: number | null;
  geo: number | null;
  band: number | null;
}

/** Aggregate one cube by month (and optionally a group dim) under constraints. */
function pivotMonthly(ds: Dataset, key: CubeKey, w: PivotWhere, from: number, to: number, g: GroupDim | null) {
  const c: CubeColumns = ds.cubes[key];
  const M = ds.meta.months.length;
  const total = monthly(M);
  const groups = new Map<string, Monthly>();
  const { meta } = ds;
  for (let i = 0; i < c.m.length; i++) {
    const m = c.m[i];
    if (m < from || m > to) continue;
    if (w.leaves && !w.leaves.has(c.leaf![i])) continue;
    if (w.stage !== null && c.stage![i] !== w.stage) continue;
    if (w.geo !== null && c.geo![i] !== w.geo) continue;
    if (w.band !== null && c.band![i] !== w.band) continue;
    const cap = c.cap[i];
    const n = c.n[i];
    total.cap[m] += cap;
    total.n[m] += n;
    if (g) {
      let k: string;
      if (g === "branch") k = meta.branches[ds.branchOfLeaf[c.leaf![i]]].id;
      else if (g === "leaf") k = meta.leaves[c.leaf![i]].id;
      else if (g === "stage") k = meta.stages[c.stage![i]].id;
      else if (g === "geo") k = meta.geos[c.geo![i]].id;
      else k = meta.bands[c.band![i]].id;
      let a = groups.get(k);
      if (!a) groups.set(k, (a = monthly(M)));
      a.cap[m] += cap;
      a.n[m] += n;
    }
  }
  return { total, groups };
}

/** Sum of a pivot over a month range (used for coverage supersets). */
function pivotTotal(ds: Dataset, key: CubeKey, w: PivotWhere, from: number, to: number): Agg {
  const { total } = pivotMonthly(ds, key, w, from, to, null);
  return sumMonths(total, from, to);
}

function sumMonths(x: Monthly, from: number, to: number): Agg {
  let cap = 0;
  let n = 0;
  for (let m = from; m <= to; m++) {
    cap += x.cap[m];
    n += x.n[m];
  }
  return { cap, n };
}

/**
 * Indexes of deal rows matching a scope, filters and month range, largest first.
 * Returns [] while rows load.
 */
export function matchingRows(ds: Dataset, sc: ScopeConstraint, f: Pick<GlobalState, "stage" | "geo" | "band">, from: number, to: number): number[] {
  const idx = ds.index;
  if (!idx) return [];
  let cand: Iterable<number>;
  if (sc.companyId) cand = idx.byCompany.get(sc.companyId) ?? [];
  else if (sc.leaves) cand = sc.leaves.flatMap((l) => idx.byLeaf[l] ?? []);
  else cand = idx.bySizeDesc;
  const out: number[] = [];
  for (const i of cand) {
    const d = idx.rows[i];
    if (d.m < from || d.m > to) continue;
    if (f.stage !== null && d.stage !== f.stage) continue;
    if (f.geo !== null && d.geo !== f.geo) continue;
    if (f.band !== null && idx.band[i] !== f.band) continue;
    if (sc.segment && idx.ai[i] !== (sc.segment === "ai" ? 1 : 0)) continue;
    if (sc.vertical && !idx.verticals[i].includes(sc.vertical)) continue;
    out.push(i);
  }
  return out.sort((a, b) => compareSizeDesc(idx.rows[a], idx.rows[b]));
}

function rowKey(ds: Dataset, i: number, g: GroupDim): string {
  const idx = ds.index!;
  const d = idx.rows[i];
  const { meta } = ds;
  switch (g) {
    case "branch":
      return meta.branches[ds.branchOfLeaf[d.leaf]]?.id ?? "none";
    case "leaf":
      return meta.leaves[d.leaf]?.id ?? "none";
    case "stage":
      return d.stage === null || d.stage === undefined ? "none" : meta.stages[d.stage].id;
    case "geo":
      return meta.geos[d.geo]?.id ?? "none";
    case "band":
      return meta.bands[idx.band[i]]?.id ?? "none";
    case "company":
      return d.companyId;
    case "deal":
      return d.id;
  }
}

/** Keys a breakdown always shows (zeros included), in natural order. Company and deal: none. */
function universe(ds: Dataset, sc: ScopeConstraint, f: GlobalState, g: GroupDim): string[] {
  const { meta } = ds;
  const fixed = (list: { id: string }[], v: number | null) => (v !== null ? [list[v].id] : list.map((x) => x.id));
  switch (g) {
    case "branch": {
      if (!sc.leaves) return meta.branches.map((b) => b.id);
      const set = new Set(sc.leaves.map((l) => ds.branchOfLeaf[l]));
      return meta.branches.filter((_, i) => set.has(i)).map((b) => b.id);
    }
    case "leaf":
      return (sc.leaves ?? meta.leaves.map((_, i) => i)).map((l) => meta.leaves[l].id);
    case "stage":
      return fixed(meta.stages, f.stage);
    case "geo":
      return fixed(meta.geos, f.geo);
    case "band":
      return fixed(meta.bands, f.band);
    default:
      return [];
  }
}

function groupMeta(ds: Dataset, g: GroupDim, key: string): { name: string; drill: Drill | null } {
  const { meta } = ds;
  const at = (list: { id: string }[]) => list.findIndex((x) => x.id === key);
  switch (g) {
    case "branch":
      return { name: meta.branches[at(meta.branches)]?.name ?? key, drill: { scope: { kind: "branch", branch: key } } };
    case "leaf":
      return { name: meta.leaves[at(meta.leaves)]?.name ?? key, drill: { scope: { kind: "leaf", leaf: key } } };
    case "stage":
      if (key === "none") return { name: "No VC stage", drill: null };
      return { name: meta.stages[at(meta.stages)].name, drill: { filter: { stage: at(meta.stages) } } };
    case "geo":
      return { name: meta.geos[at(meta.geos)]?.name ?? key, drill: { filter: { geo: at(meta.geos) } } };
    case "band":
      return { name: meta.bands[at(meta.bands)]?.name ?? key, drill: { filter: { band: at(meta.bands) } } };
    case "company":
      return { name: companyFacts(ds, key)?.name ?? key, drill: { scope: { kind: "company", companyId: key } } };
    case "deal": {
      const d = ds.index!.rows.find((r) => r.id === key)!;
      return { name: dealName(d), drill: { scope: { kind: "company", companyId: d.companyId }, hash: `deal-${d.id}` } };
    }
  }
}

function seriesOf(ds: Dataset, state: GlobalState, x: Monthly, ps: Period[]): Agg[] {
  return ps.map((p) => {
    let cap = 0;
    let n = 0;
    for (const m of p.months) {
      cap += x.cap[m];
      n += x.n[m];
    }
    return { cap, n };
  });
}

const share = (a: Agg, t: Agg) => ({ cap: t.cap !== 0 ? a.cap / t.cap : null, n: t.n !== 0 ? a.n / t.n : null });

function rankGroups(gs: Group[], measure: GlobalState["measure"]): Group[] {
  return gs.sort((a, b) => b.total[measure] - a.total[measure] || a.name.localeCompare(b.name));
}

function lensInfo(ds: Dataset, requested: number, rows: number[]): LensInfo {
  const idx = ds.index!;
  const deals = rows.map((i) => idx.rows[i]);
  const total = { cap: deals.reduce((a, d) => a + d.size, 0), n: deals.length };
  const floor = capText(ds.meta.dealFloor);
  let text: string;
  if (deals.length === 0) text = `No deals of ${floor} or more in scope, so none are excluded.`;
  else if (deals.length < requested)
    text = `Excluding all ${deals.length} ${deals.length === 1 ? "deal" : "deals"} of ${floor} or more in scope, fewer than the ${requested} requested, ${capText(total.cap)} in total.`;
  else text = `Excluding the ${requested === 1 ? "largest deal" : `${requested} largest deals`}, ${capText(total.cap)} in total.`;
  return { requested, excluded: deals.length, deals, total, text };
}

function supersetDescription(ds: Dataset, coverName: string, keep: Dim[], f: GlobalState): string {
  const parts = [keep.includes("leaf") ? coverName : "All VC"];
  if (keep.includes("stage") && f.stage !== null) parts.push(ds.meta.stages[f.stage].name);
  if (keep.includes("geo") && f.geo !== null) parts.push(ds.meta.geos[f.geo].name);
  if (keep.includes("band") && f.band !== null) parts.push(`deals ${ds.meta.bands[f.band].name.toLowerCase()}`);
  return parts.join(", ");
}

/**
 * Coverage of a rows answer: matching rows' capital over the period divided by the pivot
 * capital of the nearest pivot-answerable superset (fewest constraints dropped; among
 * equals, the smallest total).
 */
export function rowsCoverage(ds: Dataset, sc: ScopeConstraint, f: GlobalState, rows: Agg): Coverage {
  const cons: Dim[] = [];
  if (sc.leaves) cons.push("leaf");
  if (f.stage !== null) cons.push("stage");
  if (f.geo !== null) cons.push("geo");
  if (f.band !== null) cons.push("band");
  let best: { keep: Dim[]; cube: CubeKey; total: Agg } | null = null;
  for (let size = cons.length; size >= 0 && !best; size--) {
    for (const keep of subsets(cons, size)) {
      const cube = pickCube(keep);
      if (!cube) continue;
      const w: PivotWhere = {
        leaves: keep.includes("leaf") && sc.leaves ? new Set(sc.leaves) : null,
        stage: keep.includes("stage") ? f.stage : null,
        geo: keep.includes("geo") ? f.geo : null,
        band: keep.includes("band") ? f.band : null,
      };
      const total = pivotTotal(ds, cube, w, f.from, f.to);
      if (!best || total.cap < best.total.cap) best = { keep, cube, total };
    }
  }
  const b = best!;
  const description = supersetDescription(ds, sc.coverName, b.keep, f);
  const sh = b.total.cap > 0 ? rows.cap / b.total.cap : null;
  const label = rowsLabel(ds.meta.dealFloor);
  return {
    source: "rows",
    label,
    text: sh === null ? label : `${label}, ${pctText(sh)} of capital in ${description}`,
    rows,
    superset: { description, cube: b.cube, total: b.total },
    share: sh,
  };
}

function subsets<T>(xs: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (xs.length < k) return [];
  const [h, ...t] = xs;
  return [...subsets(t, k - 1).map((s) => [h, ...s]), ...subsets(t, k)];
}

const PIVOT_COVERAGE: Coverage = { source: "pivot", label: "All deals", text: "All deals" };

function unavailable(reason: string, source: Source | null): Unavailable {
  return { status: "unavailable", reason, source };
}

function annotationsFor(ds: Dataset, rows: number[], excluded: Set<number>, ps: Period[], k: number): Annotation[] {
  if (!ds.index || k <= 0) return [];
  const pOf = new Map<number, number>();
  ps.forEach((p, pi) => p.months.forEach((m) => pOf.set(m, pi)));
  const out: Annotation[] = [];
  for (const i of rows) {
    if (out.length >= k) break;
    if (excluded.has(i)) continue;
    const d = ds.index.rows[i];
    const pi = pOf.get(d.m);
    if (pi === undefined) continue;
    out.push({ deal: d, periodIndex: pi, periodKey: ps[pi].key });
  }
  return out;
}

/**
 * The single entry point for numbers. Answers totals, a series by period and an optional
 * breakdown for a scope + filters + lens, choosing the pivot path when a cube carries
 * every dimension used (industry, filters, split) and the scope is All VC, a branch or a
 * leaf; otherwise the rows path. Every result carries `source` and `coverage`.
 * When the data cannot answer, returns { status: "unavailable", reason }.
 */
export function resolve(ds: Dataset, req: ResolveRequest): Resolution {
  const { scope, state } = req;
  const by = req.by ?? null;
  const sc = scopeConstraint(ds, scope);
  if (!sc) return unavailable(ds.index || scope.kind === "all" || scope.kind === "branch" || scope.kind === "leaf" ? "This scope is not in the data." : "Deal rows are still loading.", null);
  if (state.exclude !== null && !ds.index) return unavailable("Deal rows are still loading, so the largest deals cannot be excluded yet.", null);

  let g: GroupDim | "segments" | null = null;
  if (by === "children") g = childDim(scope);
  else if (by === "segments") {
    if (scope.kind !== "all" && scope.kind !== "branch" && scope.kind !== "leaf") return unavailable("The AI split applies to All VC, branches and leaves.", null);
    g = "segments";
  } else g = by;

  if (g === "segments") return resolveSegments(ds, req, sc);

  const dims = dimsFor(!!sc.leaves, state, g);
  const cube = sc.pivotable && g !== "company" && g !== "deal" ? pickCube(dims) : null;
  if (req.force === "pivot" && !cube) return unavailable("The pivot tables cannot answer this combination of industry, filters and split.", "pivot");
  if (cube && req.force !== "rows") return pivotPath(ds, req, sc, cube, g as Exclude<GroupDim, "company" | "deal"> | null);
  return rowsPath(ds, req, sc, g);
}

function base(ds: Dataset, req: ResolveRequest) {
  return {
    status: "ok" as const,
    scopeName: scopeName(ds, req.scope),
    from: req.state.from,
    to: req.state.to,
    range: rangeLabel(ds.meta, req.state.from, req.state.to),
    by: req.by ?? null,
  };
}

function toSeriesPoints(ds: Dataset, ps: Period[], x: Monthly, state: GlobalState): SeriesPoint[] {
  const vals = seriesOf(ds, state, x, ps);
  return ps.map((p, i) => ({ key: p.key, label: p.label, months: p.months, preliminary: p.preliminary, partial: p.partial, cap: vals[i].cap, n: vals[i].n }));
}

function finishGroups(ds: Dataset, state: GlobalState, ps: Period[], g: GroupDim, keys: string[], gm: Map<string, Monthly>, total: Agg, source: Source): Group[] {
  return keys.map((k) => {
    const x = gm.get(k) ?? monthly(ds.meta.months.length);
    const t = sumMonths(x, state.from, state.to);
    const { name, drill } = groupMeta(ds, g, k);
    return { key: k, name, total: t, share: share(t, total), series: seriesOf(ds, state, x, ps), source, drill };
  });
}

function pivotPath(ds: Dataset, req: ResolveRequest, sc: ScopeConstraint, cube: CubeKey, g: Exclude<GroupDim, "company" | "deal"> | null): Resolved {
  const { state } = req;
  const ps = periods(ds.meta, toFilters(state));
  const w: PivotWhere = { leaves: sc.leaves ? new Set(sc.leaves) : null, stage: state.stage, geo: state.geo, band: state.band };
  const { total, groups } = pivotMonthly(ds, cube, w, state.from, state.to, g);
  const warnings: DataWarning[] = [];
  const rows = matchingRows(ds, sc, state, state.from, state.to);
  let lens: LensInfo | null = null;
  const excluded = new Set<number>();
  if (state.exclude !== null) {
    const ex = rows.slice(0, state.exclude);
    ex.forEach((i) => excluded.add(i));
    lens = lensInfo(ds, state.exclude, ex);
    let unplaced = 0;
    for (const i of ex) {
      const d = ds.index!.rows[i];
      total.cap[d.m] -= d.size;
      total.n[d.m] -= 1;
      if (g) {
        const a = groups.get(rowKey(ds, i, g));
        if (a) {
          a.cap[d.m] -= d.size;
          a.n[d.m] -= 1;
        } else unplaced += 1;
      }
    }
    if (unplaced)
      warnings.push({
        kind: "unplaced-rows",
        text: `${unplaced} excluded ${unplaced === 1 ? "deal has" : "deals have"} no matching ${g} value, so ${unplaced === 1 ? "it was" : "they were"} removed from the total but not from any bar.`,
      });
  }
  const t = sumMonths(total, state.from, state.to);
  let groupsOut: Group[] | null = null;
  if (g) {
    const keys = universe(ds, sc, state, g);
    for (const k of groups.keys()) if (!keys.includes(k)) keys.push(k);
    groupsOut = finishGroups(ds, state, ps, g, keys, groups, t, "pivot");
    if (g === "branch" || g === "leaf") rankGroups(groupsOut, state.measure);
  }
  const b = base(ds, req);
  return {
    ...b,
    source: "pivot",
    cube,
    coverage: PIVOT_COVERAGE,
    mixedSources: false,
    total: t,
    series: toSeriesPoints(ds, ps, total, state),
    groups: groupsOut,
    ranked: g === "branch" || g === "leaf",
    lens,
    annotations: annotationsFor(ds, rows, excluded, ps, req.annotate ?? 3),
    warnings,
    notes: [],
    overlap: null,
  };
}

function rowsPath(ds: Dataset, req: ResolveRequest, sc: ScopeConstraint, g: GroupDim | null): Resolution {
  const { state } = req;
  const { meta } = ds;
  if (!ds.index) return unavailable("Deal rows are still loading.", "rows");
  const floor = capText(meta.dealFloor);
  if (state.band !== null && !ds.bandInRows[state.band])
    return unavailable(`Deal rows cover deals of ${floor} and above, so the ${meta.bands[state.band].name} band cannot be shown for this combination.`, "rows");
  if (g === "band") return unavailable(`Deal rows only hold deals of ${floor} and above, so a split by deal size needs the pivot tables, which cannot answer this combination.`, "rows");
  const ps = periods(meta, toFilters(state));
  const M = meta.months.length;
  const rows = matchingRows(ds, sc, state, state.from, state.to);
  const pre: Agg = { cap: 0, n: 0 };
  for (const i of rows) {
    pre.cap += ds.index.rows[i].size;
    pre.n += 1;
  }
  const excluded = new Set<number>();
  let lens: LensInfo | null = null;
  if (state.exclude !== null) {
    const ex = rows.slice(0, state.exclude);
    ex.forEach((i) => excluded.add(i));
    lens = lensInfo(ds, state.exclude, ex);
  }
  const total = monthly(M);
  const gm = new Map<string, Monthly>();
  for (const i of rows) {
    if (excluded.has(i)) continue;
    const d = ds.index.rows[i];
    total.cap[d.m] += d.size;
    total.n[d.m] += 1;
    if (g) {
      const k = rowKey(ds, i, g);
      let a = gm.get(k);
      if (!a) gm.set(k, (a = monthly(M)));
      a.cap[d.m] += d.size;
      a.n[d.m] += 1;
    }
  }
  const t = sumMonths(total, state.from, state.to);
  let groupsOut: Group[] | null = null;
  const ranked = g === "branch" || g === "leaf" || g === "company" || g === "deal";
  if (g) {
    const keys = universe(ds, sc, state, g);
    for (const k of gm.keys()) if (!keys.includes(k)) keys.push(k);
    groupsOut = finishGroups(ds, state, ps, g, keys, gm, t, "rows");
    if (ranked) rankGroups(groupsOut, state.measure);
  }
  const b = base(ds, req);
  return {
    ...b,
    source: "rows",
    cube: null,
    coverage: rowsCoverage(ds, sc, state, pre),
    mixedSources: false,
    total: t,
    series: toSeriesPoints(ds, ps, total, state),
    groups: groupsOut,
    ranked,
    lens,
    annotations: annotationsFor(ds, rows, excluded, ps, req.annotate ?? 3),
    warnings: [],
    notes: [],
    overlap: sc.vertical ? { overlapping: true, text: overlapNote(meta.dealFloor) } : null,
  };
}

/** The caveat every theme view must render: verticals overlap and cover $100M+ deals only. */
export function overlapNote(floor: number): string {
  return `PitchBook verticals overlap: a deal can carry several, so theme totals do not add up. Coverage is deals of ${capText(floor)} or more only.`;
}

/** Tolerances under which a negative residual counts as rounding. */
export const RESIDUAL_TOLERANCE = { cap: 0.05, n: 0.5 };

function resolveSegments(ds: Dataset, req: ResolveRequest, sc: ScopeConstraint): Resolution {
  const { state, scope } = req;
  const { meta } = ds;
  if (!ds.index) return unavailable("Deal rows are still loading, so the AI split cannot be shown yet.", "rows");
  const M = meta.months.length;
  const ps = periods(meta, toFilters(state));
  const info = segmentInfo(meta.dealFloor);
  const cube = req.force === "rows" ? null : pickCube(dimsFor(!!sc.leaves, state, null));
  const rows = matchingRows(ds, sc, state, state.from, state.to);
  const excluded = new Set<number>();
  let lens: LensInfo | null = null;
  if (state.exclude !== null) {
    const ex = rows.slice(0, state.exclude);
    ex.forEach((i) => excluded.add(i));
    lens = lensInfo(ds, state.exclude, ex);
  }
  const allRows = monthly(M);
  const seg: Record<SegmentId, Monthly> = { ai: monthly(M), other: monthly(M) };
  const pre: Agg = { cap: 0, n: 0 };
  for (const i of rows) {
    const d = ds.index.rows[i];
    allRows.cap[d.m] += d.size;
    allRows.n[d.m] += 1;
    pre.cap += d.size;
    pre.n += 1;
    if (excluded.has(i)) continue;
    const s = ds.index.ai[i] ? seg.ai : seg.other;
    s.cap[d.m] += d.size;
    s.n[d.m] += 1;
  }
  const drillable = scope.kind === "leaf";
  const mkGroup = (part: SegmentPart, x: Monthly, source: Group["source"], total: Agg): Group => {
    const t = sumMonths(x, state.from, state.to);
    return {
      key: part,
      name: info[part].name,
      total: t,
      share: share(t, total),
      series: seriesOf(ds, state, x, ps),
      source,
      drill: drillable && part !== "under-floor" ? { scope: { kind: "segment", leaf: (scope as { leaf: string }).leaf, segment: part } } : null,
    };
  };
  const b = base(ds, req);
  const floor = capText(meta.dealFloor);

  if (!cube) {
    // Rows only: the residual needs the scope's pivot total, which these filters rule out.
    const total = monthly(M);
    for (let m = 0; m < M; m++) {
      total.cap[m] = seg.ai.cap[m] + seg.other.cap[m];
      total.n[m] = seg.ai.n[m] + seg.other.n[m];
    }
    const t = sumMonths(total, state.from, state.to);
    return {
      ...b,
      source: "rows",
      cube: null,
      coverage: rowsCoverage(ds, sc, state, pre),
      mixedSources: false,
      total: t,
      series: toSeriesPoints(ds, ps, total, state),
      groups: [mkGroup("ai", seg.ai, "rows", t), mkGroup("other", seg.other, "rows", t)],
      ranked: false,
      lens,
      annotations: annotationsFor(ds, rows, excluded, ps, req.annotate ?? 3),
      warnings: [],
      overlap: null,
      notes: [`${info["under-floor"].name} cannot be shown here: the pivot tables cannot answer this scope with these filters, so only deals of ${floor} or more are split.`],
    };
  }

  const w: PivotWhere = { leaves: sc.leaves ? new Set(sc.leaves) : null, stage: state.stage, geo: state.geo, band: state.band };
  const { total: pivot } = pivotMonthly(ds, cube, w, state.from, state.to, null);
  const resid = monthly(M);
  const total = monthly(M);
  const negative: NonNullable<DataWarning["months"]> = [];
  for (let m = state.from; m <= state.to; m++) {
    resid.cap[m] = pivot.cap[m] - allRows.cap[m];
    resid.n[m] = pivot.n[m] - allRows.n[m];
    total.cap[m] = seg.ai.cap[m] + seg.other.cap[m] + resid.cap[m];
    total.n[m] = seg.ai.n[m] + seg.other.n[m] + resid.n[m];
    if (resid.cap[m] < -RESIDUAL_TOLERANCE.cap || resid.n[m] < -RESIDUAL_TOLERANCE.n)
      negative.push({ month: meta.months[m], label: rangeLabel(meta, m, m), cap: resid.cap[m], n: resid.n[m] });
  }
  const warnings: DataWarning[] = [];
  if (negative.length)
    warnings.push({
      kind: "negative-residual",
      text: `Deal rows exceed the pivot total in ${negative.length} ${negative.length === 1 ? "month" : "months"} (${listText(negative.slice(0, 3).map((x) => x.label))}${negative.length > 3 ? " and others" : ""}), so the figure for ${lowerName(info["under-floor"].name)} is negative there. Values are shown as computed, not corrected.`,
      months: negative,
    });
  const t = sumMonths(total, state.from, state.to);
  return {
    ...b,
    source: "pivot",
    cube,
    coverage: { source: "pivot", label: "All deals", text: `All deals, split using ${rowsLabel(meta.dealFloor)}` },
    mixedSources: true,
    total: t,
    series: toSeriesPoints(ds, ps, total, state),
    groups: [mkGroup("ai", seg.ai, "rows", t), mkGroup("other", seg.other, "rows", t), mkGroup("under-floor", resid, "residual", t)],
    ranked: false,
    lens,
    annotations: annotationsFor(ds, rows, excluded, ps, req.annotate ?? 3),
    warnings,
    overlap: null,
    notes: [
      `The total is the pivot total for all deals. The AI and other segments are deal rows of ${floor} or more, split by PitchBook's "Artificial Intelligence & Machine Learning" vertical. ${info["under-floor"].name} is the pivot total minus those rows, month by month.`,
    ],
  };
}

function lowerName(s: string): string {
  return s[0].toLowerCase() + s.slice(1);
}

/** Convenience: format an Agg in words, e.g. "$1.2B across 340 deals". */
export function aggText(a: Agg): string {
  return `${capText(a.cap)} across ${dealsText(a.n)}`;
}
