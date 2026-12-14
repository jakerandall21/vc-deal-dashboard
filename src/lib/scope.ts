import type { Deal } from "./types";
import type { Dataset } from "./dataset";
import { fmtCap } from "./format";
import { monthLabel } from "./query";
import { parseGlobalState, queryString, toSearchParams, type GlobalState, type ParamsInput } from "./urlState";

/** Drillable segment ids under a leaf. */
export type SegmentId = "ai" | "other";
/** All three parts of a leaf split, including the non-drillable residual. */
export type SegmentPart = SegmentId | "under-floor";

/**
 * A place in the drill tree (or a theme). Ids, not indexes, so a scope is stable and
 * serialisable. Company and theme scopes are answered from deal rows only.
 */
export type Scope =
  | { kind: "all" }
  | { kind: "branch"; branch: string }
  | { kind: "leaf"; leaf: string }
  | { kind: "segment"; leaf: string; segment: SegmentId }
  | { kind: "company"; companyId: string }
  | { kind: "theme"; vertical: string };

/** The All VC scope. */
export const ALL: Scope = { kind: "all" };

/** Display name and URL slug of each segment part. Names follow the spec. */
export function segmentInfo(floor: number): Record<SegmentPart, { slug: string; name: string; drillable: boolean }> {
  return {
    ai: { slug: "ai", name: "AI and machine learning (PitchBook vertical)", drillable: true },
    other: { slug: "other", name: `Other ${fmtCap(floor)}+ deals`, drillable: true },
    "under-floor": { slug: "under-floor", name: `Deals under ${fmtCap(floor)}`, drillable: false },
  };
}

/** Coverage label for row-sourced answers, e.g. "$100M+ deals". */
export function rowsLabel(floor: number): string {
  return `${fmtCap(floor)}+ deals`;
}

/** Equality on scopes. */
export function sameScope(a: Scope, b: Scope): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Parse the path segments after /explore (e.g. ["software", "business-productivity-software", "ai"])
 * into a scope. Returns null for unknown slugs, a leaf under the wrong branch, a non-drillable
 * segment ("under-floor") or extra segments.
 */
export function parseScopePath(ds: Dataset, path: readonly string[]): Scope | null {
  const [b, l, s, ...rest] = path;
  if (rest.length) return null;
  if (b === undefined) return ALL;
  const bi = ds.slugs.branchBySlug.get(b);
  if (bi === undefined) return null;
  const branch = ds.meta.branches[bi];
  if (l === undefined) return { kind: "branch", branch: branch.id };
  const li = ds.slugs.leafBySlug.get(l);
  if (li === undefined || ds.branchOfLeaf[li] !== bi) return null;
  const leaf = ds.meta.leaves[li];
  if (s === undefined) return { kind: "leaf", leaf: leaf.id };
  if (s === "ai" || s === "other") return { kind: "segment", leaf: leaf.id, segment: s };
  return null;
}

/** Company scope for a /company/[companyId] route param, or null when no row has that id (or rows are loading). */
export function parseCompanyId(ds: Dataset, companyId: string): Scope | null {
  const id = safeDecode(companyId);
  return ds.index?.byCompany.has(id) ? { kind: "company", companyId: id } : null;
}

/** Theme scope for a /themes/[verticalSlug] route param, or null. */
export function parseThemeSlug(ds: Dataset, slug: string): Scope | null {
  const t = ds.themeBySlug.get(slug);
  return t ? { kind: "theme", vertical: t.name } : null;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** True when the scope's ids exist in the data (company and theme need loaded rows). */
export function scopeExists(ds: Dataset, s: Scope): boolean {
  switch (s.kind) {
    case "all":
      return true;
    case "branch":
      return ds.slugs.branchById.has(s.branch);
    case "leaf":
    case "segment":
      return ds.slugs.leafById.has(s.leaf);
    case "company":
      return !!ds.index?.byCompany.has(s.companyId);
    case "theme":
      return ds.themes.some((t) => t.name === s.vertical);
  }
}

/** Explore path segments for an explore-tree scope (all, branch, leaf, segment); null for company and theme. */
export function scopePath(ds: Dataset, s: Scope): string[] | null {
  switch (s.kind) {
    case "all":
      return [];
    case "branch": {
      const bi = ds.slugs.branchById.get(s.branch);
      return bi === undefined ? null : [ds.slugs.branchSlug[bi]];
    }
    case "leaf":
    case "segment": {
      const li = ds.slugs.leafById.get(s.leaf);
      if (li === undefined) return null;
      const bi = ds.branchOfLeaf[li];
      const p = [ds.slugs.branchSlug[bi], ds.slugs.leafSlug[li]];
      if (s.kind === "segment") p.push(s.segment);
      return p;
    }
    default:
      return null;
  }
}

/**
 * Page URL of a scope: /explore/..., /company/<id> or /themes/<slug>. With a state, the
 * global query string is appended. `hash` adds a fragment (e.g. "deal-<id>").
 */
export function scopeHref(ds: Dataset, s: Scope, state?: GlobalState, hash?: string): string {
  let base: string;
  if (s.kind === "company") base = `/company/${encodeURIComponent(s.companyId)}`;
  else if (s.kind === "theme") {
    const t = ds.themes.find((x) => x.name === s.vertical);
    base = t ? `/themes/${t.slug}` : "/themes";
  } else {
    const p = scopePath(ds, s);
    base = p && p.length ? `/explore/${p.join("/")}` : "/explore";
  }
  return `${base}${state ? queryString(ds.meta, state) : ""}${hash ? `#${hash}` : ""}`;
}

/** Facts about a company derived from its rows (latest round wins for attributes). */
export interface CompanyFacts {
  companyId: string;
  name: string;
  leaf: number;
  rows: number[];
  latest: Deal;
  /** "ai" or "other" when every row agrees, else null. */
  segment: SegmentId | null;
}

/** Company facts, or null when the company has no rows (or rows are loading). */
export function companyFacts(ds: Dataset, companyId: string): CompanyFacts | null {
  const idx = ds.index;
  const rows = idx?.byCompany.get(companyId);
  if (!idx || !rows || !rows.length) return null;
  const latest = idx.rows[rows[rows.length - 1]];
  const ai = rows.map((i) => idx.ai[i]);
  const segment = ai.every((x) => x === 1) ? "ai" : ai.every((x) => x === 0) ? "other" : null;
  return { companyId, name: latest.company, leaf: latest.leaf, rows, latest, segment };
}

/** Display name of a scope ("All VC", branch, leaf, segment, company or vertical name). */
export function scopeName(ds: Dataset, s: Scope): string {
  const { meta } = ds;
  switch (s.kind) {
    case "all":
      return "All VC";
    case "branch":
      return meta.branches[ds.slugs.branchById.get(s.branch) ?? -1]?.name ?? s.branch;
    case "leaf":
      return meta.leaves[ds.slugs.leafById.get(s.leaf) ?? -1]?.name ?? s.leaf;
    case "segment":
      return segmentInfo(meta.dealFloor)[s.segment].name;
    case "company":
      return companyFacts(ds, s.companyId)?.name ?? s.companyId;
    case "theme":
      return s.vertical;
  }
}

/** Level of a scope in the drill tree, for headings and layout decisions. */
export function scopeLevel(s: Scope): Scope["kind"] {
  return s.kind;
}

/**
 * Parent scope: branch -> All VC, leaf -> branch, segment -> leaf, company -> its segment
 * (when all its rows agree) or its leaf. All VC and themes have no parent scope.
 */
export function parentScope(ds: Dataset, s: Scope): Scope | null {
  switch (s.kind) {
    case "all":
    case "theme":
      return null;
    case "branch":
      return ALL;
    case "leaf": {
      const li = ds.slugs.leafById.get(s.leaf);
      return li === undefined ? null : { kind: "branch", branch: ds.meta.branches[ds.branchOfLeaf[li]].id };
    }
    case "segment":
      return { kind: "leaf", leaf: s.leaf };
    case "company": {
      const f = companyFacts(ds, s.companyId);
      if (!f) return null;
      const leaf = ds.meta.leaves[f.leaf].id;
      return f.segment ? { kind: "segment", leaf, segment: f.segment } : { kind: "leaf", leaf };
    }
  }
}

/** One breadcrumb entry. The last entry is the current page. */
export interface Crumb {
  label: string;
  href: string;
  scope: Scope | null;
  current: boolean;
}

/**
 * Breadcrumb from the root to the scope. Explore scopes start at "All VC"; companies run
 * through their leaf (and segment); themes start at "Themes". Hrefs carry the state's query.
 */
export function breadcrumb(ds: Dataset, s: Scope, state?: GlobalState): Crumb[] {
  const chain: Scope[] = [];
  let cur: Scope | null = s;
  while (cur) {
    chain.unshift(cur);
    cur = parentScope(ds, cur);
  }
  const out: Crumb[] = [];
  if (s.kind === "theme") out.push({ label: "Themes", href: `/themes${state ? queryString(ds.meta, state) : ""}`, scope: null, current: false });
  for (const c of chain) out.push({ label: scopeName(ds, c), href: scopeHref(ds, c, state), scope: c, current: false });
  out[out.length - 1].current = true;
  return out;
}

/** A child of a scope in the drill tree. */
export interface ChildRef {
  /** Stable key: branch id, leaf id, segment id, company id or deal id. */
  key: string;
  name: string;
  /** Drill target, or null for a non-drillable child (the under-floor residual). */
  scope: Scope | null;
  /** Fragment for deal children ("deal-<id>"). */
  hash: string | null;
  drillable: boolean;
}

/**
 * Structural children: All VC -> branches; branch -> leaves; leaf -> segments (ai, other,
 * under-floor); segment and theme -> companies (largest all-time $100M+ total first);
 * company -> its deals (oldest first). Row-based children are empty while rows load.
 * For values and ranking in a period use resolve(..., by: "children").
 */
export function children(ds: Dataset, s: Scope): ChildRef[] {
  const { meta } = ds;
  const idx = ds.index;
  switch (s.kind) {
    case "all":
      return meta.branches.map((b) => ({ key: b.id, name: b.name, scope: { kind: "branch", branch: b.id }, hash: null, drillable: true }));
    case "branch": {
      const bi = ds.slugs.branchById.get(s.branch);
      if (bi === undefined) return [];
      return ds.leavesOfBranch[bi].map((li) => {
        const l = meta.leaves[li];
        return { key: l.id, name: l.name, scope: { kind: "leaf", leaf: l.id }, hash: null, drillable: true };
      });
    }
    case "leaf": {
      const info = segmentInfo(meta.dealFloor);
      return (["ai", "other", "under-floor"] as SegmentPart[]).map((p) => ({
        key: p,
        name: info[p].name,
        scope: p === "under-floor" ? null : { kind: "segment", leaf: s.leaf, segment: p },
        hash: null,
        drillable: info[p].drillable,
      }));
    }
    case "segment":
    case "theme": {
      if (!idx) return [];
      const totals = new Map<string, { name: string; cap: number }>();
      const li = s.kind === "segment" ? ds.slugs.leafById.get(s.leaf) : undefined;
      const list = s.kind === "segment" ? (li === undefined ? [] : idx.byLeaf[li]) : idx.rows.map((_, i) => i);
      for (const i of list) {
        if (s.kind === "segment" && idx.ai[i] !== (s.segment === "ai" ? 1 : 0)) continue;
        if (s.kind === "theme" && !idx.verticals[i].includes(s.vertical)) continue;
        const d = idx.rows[i];
        const t = totals.get(d.companyId);
        if (t) t.cap += d.size;
        else totals.set(d.companyId, { name: d.company, cap: d.size });
      }
      return [...totals.entries()]
        .sort((a, b) => b[1].cap - a[1].cap || a[1].name.localeCompare(b[1].name))
        .map(([id, t]) => ({ key: id, name: companyFacts(ds, id)?.name ?? t.name, scope: { kind: "company", companyId: id }, hash: null, drillable: true }));
    }
    case "company": {
      const f = companyFacts(ds, s.companyId);
      if (!f || !idx) return [];
      return f.rows.map((i) => {
        const d = idx.rows[i];
        return { key: d.id, name: dealName(d), scope: s, hash: `deal-${d.id}`, drillable: true };
      });
    }
  }
}

/** Short display name of a deal: "Series C, Mar 2025" (or the deal type when no series). */
export function dealName(d: Deal): string {
  return `${d.series ?? d.type}, ${monthLabel(d.date.slice(0, 7))}`;
}

/**
 * Map a v1 link (/?v=industries&b=1&l=1.2&...) to its v2 URL, keeping the global params.
 * Returns null when the params carry no v1-only keys (v, b, l, pct, heat, n).
 */
export function legacyRedirect(ds: Dataset, input: ParamsInput): string | null {
  const sp = toSearchParams(input);
  const v1 = ["v", "b", "l", "pct", "heat", "n"];
  if (!v1.some((k) => sp.has(k))) return null;
  const state = parseGlobalState(ds.meta, sp);
  const view = sp.get("v");
  const leaf = sp.get("l");
  const branch = sp.get("b");
  let scope: Scope = ALL;
  if (leaf && ds.slugs.leafById.has(leaf)) scope = { kind: "leaf", leaf };
  else if (branch && ds.slugs.branchById.has(branch)) scope = { kind: "branch", branch };
  const q = queryString(ds.meta, state);
  if (view === "deals") return `/companies${q}`;
  if (view === "methods") return `/methods${q}`;
  if (view === "industries" || scope.kind !== "all") return scopeHref(ds, scope, state);
  return `/${q}`;
}
