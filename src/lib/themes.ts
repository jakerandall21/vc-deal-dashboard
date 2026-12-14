import type { Agg, Period } from "./query";
import { periods } from "./query";
import type { Dataset } from "./dataset";
import { ALL, type Scope } from "./scope";
import { matchingRows, overlapNote, resolve, rowsCoverage, scopeConstraint, type By, type Coverage, type OverlapCaveat, type Resolution, type SeriesPoint, type Unavailable } from "./resolve";
import { capText } from "./text";
import { toFilters, type GlobalState } from "./urlState";

/** One PitchBook vertical over the matching $100M+ rows. */
export interface ThemeSummary {
  name: string;
  slug: string;
  scope: Scope;
  total: Agg;
  /** Share of all matching rows (capital and count). Shares overlap and do not add to 100%. */
  share: { cap: number | null; n: number | null };
  companies: number;
  /** Aligned with ThemesResult.series. */
  series: Agg[];
}

/** All themes for a period and filters. Row-sourced; the overlap caveat is mandatory. */
export interface ThemesResult {
  status: "ok";
  source: "rows";
  coverage: Coverage;
  overlap: OverlapCaveat;
  /** All matching rows (each deal counted once). */
  rowsTotal: Agg;
  /** Sum over themes; larger than rowsTotal whenever deals carry several verticals. */
  sumOfThemes: Agg;
  /** Rows with no vertical at all. */
  untagged: Agg;
  /** Periods of the state's granularity, with v1's preliminary and partial flags; values are all matching rows. */
  series: SeriesPoint[];
  /** Ranked by the state's measure, largest first. */
  themes: ThemeSummary[];
}

/**
 * Per-vertical totals and series over $100M+ rows for the period and filters. The exclude
 * lens is not applied here (it is applied by resolve() on a theme scope).
 */
export function themesOverview(ds: Dataset, state: GlobalState): ThemesResult | Unavailable {
  const { meta } = ds;
  const idx = ds.index;
  if (!idx) return { status: "unavailable", reason: "Deal rows are still loading.", source: "rows" };
  if (state.band !== null && !ds.bandInRows[state.band])
    return { status: "unavailable", reason: `Themes use deal rows of ${capText(meta.dealFloor)} and above, so the ${meta.bands[state.band].name} band has no theme data.`, source: "rows" };
  const sc = scopeConstraint(ds, ALL)!;
  const rows = matchingRows(ds, sc, state, state.from, state.to);
  const ps: Period[] = periods(meta, toFilters(state));
  const pOf = new Map<number, number>();
  ps.forEach((p, i) => p.months.forEach((m) => pOf.set(m, i)));
  const P = ps.length;
  const acc = new Map<string, { total: Agg; series: Agg[]; companies: Set<string> }>();
  const rowsTotal: Agg = { cap: 0, n: 0 };
  const untagged: Agg = { cap: 0, n: 0 };
  const all: Agg[] = ps.map(() => ({ cap: 0, n: 0 }));
  for (const i of rows) {
    const d = idx.rows[i];
    const pi = pOf.get(d.m)!;
    rowsTotal.cap += d.size;
    rowsTotal.n += 1;
    all[pi].cap += d.size;
    all[pi].n += 1;
    const vs = idx.verticals[i];
    if (!vs.length) {
      untagged.cap += d.size;
      untagged.n += 1;
    }
    for (const v of new Set(vs)) {
      let a = acc.get(v);
      if (!a) acc.set(v, (a = { total: { cap: 0, n: 0 }, series: Array.from({ length: P }, () => ({ cap: 0, n: 0 })), companies: new Set() }));
      a.total.cap += d.size;
      a.total.n += 1;
      a.series[pi].cap += d.size;
      a.series[pi].n += 1;
      a.companies.add(d.companyId);
    }
  }
  const sumOfThemes: Agg = { cap: 0, n: 0 };
  const themes: ThemeSummary[] = ds.themes
    .filter((t) => acc.has(t.name))
    .map((t) => {
      const a = acc.get(t.name)!;
      sumOfThemes.cap += a.total.cap;
      sumOfThemes.n += a.total.n;
      return {
        name: t.name,
        slug: t.slug,
        scope: { kind: "theme", vertical: t.name } as Scope,
        total: a.total,
        share: { cap: rowsTotal.cap ? a.total.cap / rowsTotal.cap : null, n: rowsTotal.n ? a.total.n / rowsTotal.n : null },
        companies: a.companies.size,
        series: a.series,
      };
    })
    .sort((a, b) => b.total[state.measure] - a.total[state.measure] || a.name.localeCompare(b.name));
  return {
    status: "ok",
    source: "rows",
    coverage: rowsCoverage(ds, sc, state, rowsTotal),
    overlap: { overlapping: true, text: overlapNote(meta.dealFloor) },
    rowsTotal,
    sumOfThemes,
    untagged,
    series: ps.map((p, i) => ({ key: p.key, label: p.label, months: p.months, preliminary: p.preliminary, partial: p.partial, cap: all[i].cap, n: all[i].n })),
    themes,
  };
}

/**
 * Explore-style answer for one theme (by slug): totals, series and an optional breakdown,
 * always from rows, with `overlap` set. Unknown slug returns unavailable.
 */
export function themeResolve(ds: Dataset, slug: string, state: GlobalState, by: By | null = null): Resolution {
  const t = ds.themeBySlug.get(slug);
  if (!t) return { status: "unavailable", reason: ds.index ? "This theme is not in the data." : "Deal rows are still loading.", source: "rows" };
  return resolve(ds, { scope: { kind: "theme", vertical: t.name }, state, by });
}
