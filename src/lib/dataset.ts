import type { Cubes, Deal, Meta } from "./types";
import { buildSlugMaps, uniqueSlugs, type SlugMaps } from "./slug";

/** PitchBook's vertical tag that defines the `ai` segment. */
export const AI_VERTICAL = "Artificial Intelligence & Machine Learning";

/** Deal size range in $M for each production band id: [low inclusive, high exclusive). */
export const BAND_RANGES: Record<string, [number, number]> = {
  u1: [0, 1],
  s1_5: [1, 5],
  s5_25: [5, 25],
  b25_50: [25, 50],
  b50_100: [50, 100],
  ge100: [100, Infinity],
};

/** Split a deal's `verticals` string (joined with ", ") into a list. */
export function parseVerticals(v: string | null | undefined): string[] {
  if (!v) return [];
  return v
    .split(", ")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Index over deal rows, built once per dataset. All lists hold indexes into `rows`. */
export interface DealIndex {
  rows: Deal[];
  /** Row indexes per leaf index. */
  byLeaf: number[][];
  /** Row indexes per company id, oldest round first. */
  byCompany: Map<string, number[]>;
  /** Row indexes per month index. */
  byMonth: number[][];
  /** 1 when the row carries the AI vertical. */
  ai: Uint8Array;
  /** Parsed verticals per row. */
  verticals: string[][];
  /** Band index per row from its size, or -1 when no band matches. */
  band: Int16Array;
  /** All row indexes, largest deal first (ties by deal id). */
  bySizeDesc: number[];
}

/** One PitchBook vertical seen in the deal rows. */
export interface ThemeDef {
  name: string;
  slug: string;
}

/** Everything a page needs to query: the three files, slugs, lookups and the row index. */
export interface Dataset {
  meta: Meta;
  cubes: Cubes;
  /** Deal rows, or null while deals.json is still loading. */
  deals: Deal[] | null;
  slugs: SlugMaps;
  /** Null while deal rows are not loaded. */
  index: DealIndex | null;
  /** Leaf index -> branch index. */
  branchOfLeaf: number[];
  /** Branch index -> leaf indexes. */
  leavesOfBranch: number[][];
  /** Band index -> true when deal rows are complete for that band (band starts at or above meta.dealFloor). */
  bandInRows: boolean[];
  /** Band index for a deal size, or -1. */
  bandOfSize: (size: number) => number;
  /** Verticals seen in the rows, sorted by name, with unique slugs. Empty while rows load. */
  themes: ThemeDef[];
  themeBySlug: Map<string, ThemeDef>;
}

/** Build the row index. Pure; about 10 ms for 7,000 rows. */
export function buildIndex(meta: Meta, deals: Deal[], bandOfSize: (s: number) => number): DealIndex {
  const byLeaf: number[][] = meta.leaves.map(() => []);
  const byMonth: number[][] = meta.months.map(() => []);
  const byCompany = new Map<string, number[]>();
  const ai = new Uint8Array(deals.length);
  const band = new Int16Array(deals.length);
  const verticals: string[][] = [];
  deals.forEach((d, i) => {
    if (byLeaf[d.leaf]) byLeaf[d.leaf].push(i);
    if (byMonth[d.m]) byMonth[d.m].push(i);
    const c = byCompany.get(d.companyId);
    if (c) c.push(i);
    else byCompany.set(d.companyId, [i]);
    const v = parseVerticals(d.verticals);
    verticals.push(v);
    ai[i] = v.includes(AI_VERTICAL) ? 1 : 0;
    band[i] = bandOfSize(d.size);
  });
  for (const list of byCompany.values()) list.sort((a, b) => deals[a].date.localeCompare(deals[b].date) || deals[a].id.localeCompare(deals[b].id));
  const bySizeDesc = deals.map((_, i) => i).sort((a, b) => compareSizeDesc(deals[a], deals[b]));
  return { rows: deals, byLeaf, byCompany, byMonth, ai, verticals, band, bySizeDesc };
}

/** Order for "largest deals": size descending, then deal id ascending (deterministic). */
export function compareSizeDesc(a: Deal, b: Deal): number {
  return b.size - a.size || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * Create the dataset once per load. Pass `deals: null` while deals.json is loading and
 * call again when it arrives; row-sourced answers report "unavailable" until then.
 */
export function createDataset(meta: Meta, cubes: Cubes, deals: Deal[] | null): Dataset {
  const slugs = buildSlugMaps(meta);
  const branchOfLeaf = meta.leaves.map((l) => slugs.branchById.get(l.branch) ?? -1);
  const leavesOfBranch: number[][] = meta.branches.map(() => []);
  branchOfLeaf.forEach((b, l) => b >= 0 && leavesOfBranch[b].push(l));
  const ranges = meta.bands.map((b) => BAND_RANGES[b.id] ?? null);
  const bandInRows = ranges.map((r) => r !== null && r[0] >= meta.dealFloor);
  const bandOfSize = (size: number) => ranges.findIndex((r) => r !== null && size >= r[0] && size < r[1]);
  const index = deals ? buildIndex(meta, deals, bandOfSize) : null;
  const names = new Set<string>();
  if (index) for (const v of index.verticals) for (const x of v) names.add(x);
  const sorted = [...names].sort((a, b) => a.localeCompare(b));
  const tslugs = uniqueSlugs(sorted.map((name) => ({ id: name, name })));
  const themes = sorted.map((name, i) => ({ name, slug: tslugs[i] }));
  return {
    meta,
    cubes,
    deals,
    slugs,
    index,
    branchOfLeaf,
    leavesOfBranch,
    bandInRows,
    bandOfSize,
    themes,
    themeBySlug: new Map(themes.map((t) => [t.slug, t])),
  };
}
