import type { Deal } from "./types";
import type { Agg } from "./query";
import type { Dataset } from "./dataset";
import { companyFacts, rowsLabel, type Scope, type SegmentId } from "./scope";
import { matchingRows, rowsCoverage, scopeConstraint, type Coverage, type Unavailable } from "./resolve";
import { capText } from "./text";
import type { GlobalState } from "./urlState";

/** A deal row with the lookups a table or company page shows. No arithmetic left for the UI. */
export interface DealView {
  deal: Deal;
  /** Element id for the deal's row on the company page: "deal-<id>". */
  anchor: string;
  companyScope: Scope;
  branchId: string;
  branchName: string;
  leafId: string;
  leafName: string;
  /** Stage name, or "No VC stage" when PitchBook's type is outside the VC stages. */
  stageName: string;
  geoName: string;
  /** "City, Country" or what is known of it; null when neither is known. */
  hq: string | null;
  verticals: string[];
  ai: boolean;
  segment: SegmentId;
  /** True when the "excluding the N largest deals" lens removes this deal from totals. */
  excludedByLens: boolean;
}

/** A company in a scope, from its $100M+ rounds that match the period and filters. */
export interface CompanySummary {
  companyId: string;
  name: string;
  scope: Scope;
  /** Total raised in matching $100M+ rounds. */
  cap: number;
  /** Number of matching $100M+ rounds. */
  rounds: number;
  /** Latest matching round. */
  latest: DealView;
  firstDate: string;
  lastDate: string;
  leafId: string;
  leafName: string;
  branchName: string;
  hq: string | null;
  country: string | null;
  ai: boolean;
}

/** A row-sourced list (companies or deals) with its coverage. */
export interface ListResult<T> {
  status: "ok";
  source: "rows";
  coverage: Coverage;
  /** Capital and deal count of all matching rows (before search and limit). */
  total: Agg;
  /** Number of items before `limit` was applied (after search). */
  count: number;
  items: T[];
}

/** Sort keys for company lists. */
export type CompanySort = "cap" | "rounds" | "latest" | "name";
/** Sort keys for deal lists. */
export type DealSort = "size" | "date" | "company";

/** Options for list functions. `query` matches company name, lead and other investors (case-insensitive). */
export interface ListOptions<S> {
  query?: string;
  sort?: S;
  /** Ascending when true; default is descending for numbers and dates, ascending for names. */
  ascending?: boolean;
  limit?: number;
}

function hqOf(d: Deal): string | null {
  const parts = [d.city, d.country].filter((x): x is string => !!x);
  return parts.length ? parts.join(", ") : null;
}

/** Build the view of one row. */
export function dealView(ds: Dataset, i: number, excluded?: Set<number>): DealView {
  const idx = ds.index!;
  const d = idx.rows[i];
  const { meta } = ds;
  const leaf = meta.leaves[d.leaf];
  const branch = meta.branches[ds.branchOfLeaf[d.leaf]];
  const ai = idx.ai[i] === 1;
  return {
    deal: d,
    anchor: `deal-${d.id}`,
    companyScope: { kind: "company", companyId: d.companyId },
    branchId: branch?.id ?? "",
    branchName: branch?.name ?? "",
    leafId: leaf?.id ?? "",
    leafName: leaf?.name ?? "",
    stageName: d.stage === null || d.stage === undefined ? "No VC stage" : meta.stages[d.stage].name,
    geoName: meta.geos[d.geo]?.name ?? "",
    hq: hqOf(d),
    verticals: idx.verticals[i],
    ai,
    segment: ai ? "ai" : "other",
    excludedByLens: excluded?.has(i) ?? false,
  };
}

/** True when a deal matches a free-text query on company, lead investors or investors. */
export function matchesQuery(d: Deal, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return d.company.toLowerCase().includes(q) || (d.leads ?? "").toLowerCase().includes(q) || (d.investors ?? "").toLowerCase().includes(q);
}

function prepare(ds: Dataset, scope: Scope, state: GlobalState): { rows: number[]; excluded: Set<number>; coverage: Coverage; total: Agg } | Unavailable {
  const { meta } = ds;
  if (!ds.index) return { status: "unavailable", reason: "Deal rows are still loading.", source: "rows" };
  const sc = scopeConstraint(ds, scope);
  if (!sc) return { status: "unavailable", reason: "This scope is not in the data.", source: "rows" };
  if (state.band !== null && !ds.bandInRows[state.band])
    return { status: "unavailable", reason: `Deal rows cover deals of ${capText(meta.dealFloor)} and above, so there is no deal list for the ${meta.bands[state.band].name} band.`, source: "rows" };
  const rows = matchingRows(ds, sc, state, state.from, state.to);
  const total = { cap: 0, n: rows.length };
  for (const i of rows) total.cap += ds.index.rows[i].size;
  const excluded = new Set(state.exclude !== null ? rows.slice(0, state.exclude) : []);
  return { rows, excluded, coverage: rowsCoverage(ds, sc, state, total), total };
}

/**
 * Deals of $100M+ in a scope, period and filters, largest first by default. Every scope
 * kind works (a company scope lists its rounds).
 */
export function dealsIn(ds: Dataset, scope: Scope, state: GlobalState, opts: ListOptions<DealSort> = {}): ListResult<DealView> | Unavailable {
  const p = prepare(ds, scope, state);
  if ("status" in p) return p;
  const idx = ds.index!;
  let rows = p.rows;
  if (opts.query) rows = rows.filter((i) => matchesQuery(idx.rows[i], opts.query!));
  const sort = opts.sort ?? "size";
  const asc = opts.ascending ?? sort === "company";
  const cmp = (a: number, b: number) => {
    const x = idx.rows[a];
    const y = idx.rows[b];
    let c = 0;
    if (sort === "size") c = x.size - y.size;
    else if (sort === "date") c = x.date.localeCompare(y.date);
    else c = x.company.localeCompare(y.company);
    if (c === 0) c = y.size - x.size || x.id.localeCompare(y.id);
    else if (!asc) c = -c;
    return c;
  };
  rows = [...rows].sort(cmp);
  const count = rows.length;
  if (opts.limit !== undefined) rows = rows.slice(0, opts.limit);
  return { status: "ok", source: "rows", coverage: p.coverage, total: p.total, count, items: rows.map((i) => dealView(ds, i, p.excluded)) };
}

/**
 * Companies in a scope: matching $100M+ rows grouped by companyId, with total raised,
 * round count, latest round, leaf and HQ. Largest total first by default.
 */
export function companiesIn(ds: Dataset, scope: Scope, state: GlobalState, opts: ListOptions<CompanySort> = {}): ListResult<CompanySummary> | Unavailable {
  const p = prepare(ds, scope, state);
  if ("status" in p) return p;
  const idx = ds.index!;
  const by = new Map<string, number[]>();
  for (const i of p.rows) {
    const d = idx.rows[i];
    const a = by.get(d.companyId);
    if (a) a.push(i);
    else by.set(d.companyId, [i]);
  }
  let items: CompanySummary[] = [];
  for (const [id, list] of by) {
    const sorted = [...list].sort((a, b) => idx.rows[a].date.localeCompare(idx.rows[b].date) || idx.rows[a].id.localeCompare(idx.rows[b].id));
    const last = sorted[sorted.length - 1];
    const latest = dealView(ds, last, p.excluded);
    const facts = companyFacts(ds, id);
    const name = facts?.name ?? latest.deal.company;
    if (opts.query && !sorted.some((i) => matchesQuery(idx.rows[i], opts.query!))) continue;
    items.push({
      companyId: id,
      name,
      scope: { kind: "company", companyId: id },
      cap: sorted.reduce((a, i) => a + idx.rows[i].size, 0),
      rounds: sorted.length,
      latest,
      firstDate: idx.rows[sorted[0]].date,
      lastDate: latest.deal.date,
      leafId: latest.leafId,
      leafName: latest.leafName,
      branchName: latest.branchName,
      hq: latest.hq,
      country: latest.deal.country,
      ai: latest.ai,
    });
  }
  const sort = opts.sort ?? "cap";
  const asc = opts.ascending ?? sort === "name";
  items.sort((a, b) => {
    let c = 0;
    if (sort === "cap") c = a.cap - b.cap;
    else if (sort === "rounds") c = a.rounds - b.rounds;
    else if (sort === "latest") c = a.lastDate.localeCompare(b.lastDate);
    else c = a.name.localeCompare(b.name);
    if (c === 0) return b.cap - a.cap || a.companyId.localeCompare(b.companyId);
    return asc ? c : -c;
  });
  const count = items.length;
  if (opts.limit !== undefined) items = items.slice(0, opts.limit);
  return { status: "ok", source: "rows", coverage: p.coverage, total: p.total, count, items };
}

/** The k companies with the most $100M+ capital in scope and period. */
export function topCompanies(ds: Dataset, scope: Scope, state: GlobalState, k = 10): ListResult<CompanySummary> | Unavailable {
  return companiesIn(ds, scope, state, { limit: k });
}

/** The k largest $100M+ deals in scope and period. */
export function topDeals(ds: Dataset, scope: Scope, state: GlobalState, k = 10): ListResult<DealView> | Unavailable {
  return dealsIn(ds, scope, state, { limit: k });
}

/** All $100M+ rounds of a company, oldest first (ignores period and filters). Empty when unknown. */
export function companyDeals(ds: Dataset, companyId: string): DealView[] {
  const f = companyFacts(ds, companyId);
  return f ? f.rows.map((i) => dealView(ds, i)) : [];
}

/** Everything the company page shows. Attributes come from the latest round. */
export interface CompanyProfile {
  companyId: string;
  name: string;
  scope: Scope;
  desc: string | null;
  hq: string | null;
  city: string | null;
  country: string | null;
  founded: number | null;
  website: string | null;
  /** Website as an absolute https URL, or null. */
  websiteHref: string | null;
  branch: { id: string; name: string };
  leaf: { id: string; name: string };
  code: string;
  /** Classification rule from meta.codeMap, or null when the code is not listed. */
  codeRule: string | null;
  verticals: string[];
  keywords: string[];
  /** "ai" or "other" when every round agrees, else null. */
  segment: SegmentId | null;
  /** $100M+ rounds, oldest first. */
  rounds: DealView[];
  /** Capital and count of the $100M+ rounds. */
  total: Agg;
  /** PitchBook raised-to-date on the latest round, all round sizes; null when missing. */
  raisedToDate: number | null;
  /** Investors across rounds, most rounds first, then by name. */
  investors: { name: string; rounds: number; led: number }[];
  /** Row-sourced: every round shown is a deal row of the floor or more, whatever the period. */
  coverage: Coverage;
}

function splitList(s: string | null | undefined): string[] {
  return s ? s.split(",").map((x) => x.trim()).filter(Boolean) : [];
}

/** Company page data, or null when the company has no rows (or rows are loading). */
export function companyProfile(ds: Dataset, companyId: string): CompanyProfile | null {
  const f = companyFacts(ds, companyId);
  if (!f) return null;
  const { meta } = ds;
  const d = f.latest;
  const rounds = f.rows.map((i) => dealView(ds, i));
  const inv = new Map<string, { name: string; rounds: number; led: number }>();
  for (const r of rounds) {
    const leads = new Set(splitList(r.deal.leads));
    const all = new Set([...splitList(r.deal.investors), ...leads]);
    for (const name of all) {
      const a = inv.get(name) ?? { name, rounds: 0, led: 0 };
      a.rounds += 1;
      if (leads.has(name)) a.led += 1;
      inv.set(name, a);
    }
  }
  const leaf = meta.leaves[d.leaf];
  const branch = meta.branches[ds.branchOfLeaf[d.leaf]];
  const total: Agg = { cap: rounds.reduce((a, r) => a + r.deal.size, 0), n: rounds.length };
  const label = rowsLabel(meta.dealFloor);
  const site = d.website ? (/^https?:\/\//.test(d.website) ? d.website : `https://${d.website}`) : null;
  return {
    companyId,
    name: f.name,
    scope: { kind: "company", companyId },
    desc: d.desc,
    hq: hqOf(d),
    city: d.city,
    country: d.country,
    founded: d.founded,
    website: d.website,
    websiteHref: site,
    branch: { id: branch.id, name: branch.name },
    leaf: { id: leaf.id, name: leaf.name },
    code: d.code,
    codeRule: meta.codeMap.find((c) => c.code === d.code)?.rule ?? null,
    verticals: ds.index!.verticals[f.rows[f.rows.length - 1]],
    keywords: splitList(d.keywords),
    segment: f.segment,
    rounds,
    total,
    raisedToDate: d.raisedToDate,
    investors: [...inv.values()].sort((a, b) => b.rounds - a.rounds || b.led - a.led || a.name.localeCompare(b.name)),
    coverage: { source: "rows", label, text: `${label}, every round of ${capText(meta.dealFloor)} or more`, rows: total },
  };
}

// ---- CSV ------------------------------------------------------------------------------

/** Escape one CSV cell (RFC 4180). Text starting with =, +, - or @ gets a leading apostrophe so spreadsheets do not run it. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let t = String(v);
  if (typeof v === "string" && /^[=+\-@]/.test(t)) t = `'${t}`;
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** CSV text from a header row and data rows. */
export function toCsv(head: string[], rows: unknown[][]): string {
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
}

/** CSV of deal rows as shown in the deals table. */
export function dealsCsv(items: DealView[]): string {
  return toCsv(
    ["Company", "Deal date", "Deal size ($M)", "Size estimated", "Deal type", "Series", "Stage", "Post-money ($M)", "Lead investors", "Branch", "Leaf", "HQ", "Verticals", "PitchBook deal ID", "PitchBook company ID"],
    items.map((v) => [v.deal.company, v.deal.date, v.deal.size, v.deal.est ? "yes" : "", v.deal.type, v.deal.series, v.stageName, v.deal.post, v.deal.leads, v.branchName, v.leafName, v.hq, v.deal.verticals, v.deal.id, v.deal.companyId]),
  );
}

/** CSV of company rows as shown in the companies table. `floor` is meta.dealFloor ($M). */
export function companiesCsv(items: CompanySummary[], floor = 100): string {
  return toCsv(
    ["Company", `Raised in ${capText(floor)}+ rounds ($M)`, "Rounds", "Latest round date", "Latest round size ($M)", "Branch", "Leaf", "HQ", "PitchBook company ID"],
    items.map((c) => [c.name, Math.round(c.cap * 100) / 100, c.rounds, c.lastDate, c.latest.deal.size, c.branchName, c.leafName, c.hq, c.companyId]),
  );
}
