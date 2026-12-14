import type { Filters, Measure, Meta } from "./types";

/** Period granularity, as in v1 Filters. URL values m, q, y. */
export type Gran = Filters["gran"];
/** Dimensions a "split by" can use. */
export type SplitDim = "stage" | "geo" | "band";

/**
 * Global page state shared by every v2 page, parsed from the URL query. Month, stage, geo
 * and band values are indexes into the Meta lists, as in v1 Filters.
 */
export interface GlobalState {
  /** First month index, inclusive. */
  from: number;
  /** Last month index, inclusive. */
  to: number;
  gran: Gran;
  measure: Measure;
  split: SplitDim | null;
  stage: number | null;
  geo: number | null;
  band: number | null;
  /** Exclude the N largest deals; null when the lens is off. */
  exclude: number | null;
}

/** N used when the user turns the "excluding the largest deals" lens on. */
export const DEFAULT_EXCLUDE = 10;
/** Largest N accepted from the URL. */
export const MAX_EXCLUDE = 1000;

/** Query keys owned by the global state, in serialisation order (v1 names kept). */
export const GLOBAL_KEYS = ["from", "to", "g", "ms", "split", "st", "geo", "band", "x"] as const;

/** Inputs accepted by the parser: URLSearchParams, a query string, or Next's searchParams record. */
export type ParamsInput = URLSearchParams | string | Record<string, string | string[] | undefined>;

/** Normalise any ParamsInput to URLSearchParams (first value wins for repeated keys). */
export function toSearchParams(p: ParamsInput): URLSearchParams {
  if (p instanceof URLSearchParams) return new URLSearchParams(p.toString());
  if (typeof p === "string") return new URLSearchParams(p.startsWith("?") ? p.slice(1) : p);
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined) continue;
    const first = Array.isArray(v) ? v[0] : v;
    if (first !== undefined) out.set(k, first);
  }
  return out;
}

/** Default state: January 2019 (or the first month) to the data end, quarterly, capital, no filters, lens off. */
export function defaultGlobalState(meta: Meta): GlobalState {
  const i2019 = meta.months.indexOf("2019-01");
  return {
    from: i2019 >= 0 ? i2019 : 0,
    to: meta.months.length - 1,
    gran: "quarter",
    measure: "cap",
    split: null,
    stage: null,
    geo: null,
    band: null,
    exclude: null,
  };
}

const GRAN_IN: Record<string, Gran> = { m: "month", q: "quarter", y: "year" };
const GRAN_OUT: Record<Gran, string> = { month: "m", quarter: "q", year: "y" };

/**
 * Parse the global params, validating every value against Meta. Unknown or invalid values
 * fall back to the default for that key; a reversed range is swapped (v1 behaviour).
 */
export function parseGlobalState(meta: Meta, input: ParamsInput): GlobalState {
  const sp = toSearchParams(input);
  const d = defaultGlobalState(meta);
  const month = (k: string, def: number) => {
    const v = sp.get(k);
    const i = v ? meta.months.indexOf(v) : -1;
    return i >= 0 ? i : def;
  };
  const idx = (k: string, list: { id: string }[]) => {
    const v = sp.get(k);
    const i = v ? list.findIndex((x) => x.id === v) : -1;
    return i >= 0 ? i : null;
  };
  let from = month("from", d.from);
  let to = month("to", d.to);
  if (from > to) [from, to] = [to, from];
  const g = sp.get("g");
  const split = sp.get("split");
  const xRaw = sp.get("x");
  const x = xRaw !== null && /^\d+$/.test(xRaw) ? Number(xRaw) : NaN;
  return {
    from,
    to,
    gran: g && GRAN_IN[g] ? GRAN_IN[g] : d.gran,
    measure: sp.get("ms") === "n" ? "n" : "cap",
    split: split === "stage" || split === "geo" || split === "band" ? split : null,
    stage: idx("st", meta.stages),
    geo: idx("geo", meta.geos),
    band: idx("band", meta.bands),
    exclude: Number.isInteger(x) && x >= 1 && x <= MAX_EXCLUDE ? x : null,
  };
}

/**
 * Serialise the global state to URLSearchParams in a fixed key order, omitting every value
 * that equals the default. parseGlobalState(meta, serializeGlobalState(meta, s)) equals s
 * for any valid s.
 */
export function serializeGlobalState(meta: Meta, s: GlobalState): URLSearchParams {
  const d = defaultGlobalState(meta);
  const out = new URLSearchParams();
  if (s.from !== d.from) out.set("from", meta.months[s.from]);
  if (s.to !== d.to) out.set("to", meta.months[s.to]);
  if (s.gran !== d.gran) out.set("g", GRAN_OUT[s.gran]);
  if (s.measure !== d.measure) out.set("ms", s.measure);
  if (s.split) out.set("split", s.split);
  if (s.stage !== null) out.set("st", meta.stages[s.stage].id);
  if (s.geo !== null) out.set("geo", meta.geos[s.geo].id);
  if (s.band !== null) out.set("band", meta.bands[s.band].id);
  if (s.exclude !== null) out.set("x", String(s.exclude));
  return out;
}

/**
 * Query string for a link: the global state plus page-local params (null or "" removes a
 * key). Returns "" or a string starting with "?".
 */
export function queryString(meta: Meta, s: GlobalState, local?: Record<string, string | number | null | undefined>): string {
  const p = serializeGlobalState(meta, s);
  if (local)
    for (const [k, v] of Object.entries(local)) {
      if (v === null || v === undefined || v === "") p.delete(k);
      else p.set(k, String(v));
    }
  const q = p.toString();
  return q ? `?${q}` : "";
}

/**
 * Apply a patch to the current params: global keys are re-validated and re-serialised,
 * other (page-local) keys are kept. Returns the new query string ("" or "?...").
 */
export function patchQuery(meta: Meta, current: ParamsInput, patch: Partial<GlobalState>, local?: Record<string, string | number | null | undefined>): string {
  const sp = toSearchParams(current);
  const next = { ...parseGlobalState(meta, sp), ...patch };
  if (next.from > next.to) [next.from, next.to] = [next.to, next.from];
  const out = serializeGlobalState(meta, next);
  sp.forEach((v, k) => {
    if (!(GLOBAL_KEYS as readonly string[]).includes(k)) out.set(k, v);
  });
  if (local)
    for (const [k, v] of Object.entries(local)) {
      if (v === null || v === undefined || v === "") out.delete(k);
      else out.set(k, String(v));
    }
  const q = out.toString();
  return q ? `?${q}` : "";
}

/** Period presets offered by the controls. */
export type PresetId = "ytd" | "t12m" | "l3y" | "since2019";

/** Presets in display order with sentence-case labels. */
export const PRESETS: { id: PresetId; label: string }[] = [
  { id: "ytd", label: "Year to date" },
  { id: "t12m", label: "Trailing 12 months" },
  { id: "l3y", label: "Last 3 years and year to date" },
  { id: "since2019", label: "Since 2019" },
];

/** Month range [from, to] for a preset, ending at the data end. Clamped to the first month. */
export function presetRange(meta: Meta, id: PresetId): [number, number] {
  const last = meta.months.length - 1;
  const endYear = Number(meta.dataEnd.slice(0, 4));
  const at = (ym: string) => {
    const i = meta.months.indexOf(ym);
    return i >= 0 ? i : 0;
  };
  switch (id) {
    case "ytd":
      return [at(`${endYear}-01`), last];
    case "t12m":
      return [Math.max(0, last - 11), last];
    case "l3y":
      return [at(`${endYear - 3}-01`), last];
    case "since2019":
      return [at("2019-01"), last];
  }
}

/** The preset whose range equals the state's range, or null. */
export function activePreset(meta: Meta, s: GlobalState): PresetId | null {
  for (const p of PRESETS) {
    const [a, b] = presetRange(meta, p.id);
    if (a === s.from && b === s.to) return p.id;
  }
  return null;
}

/** v1 Filters equivalent of a global state (industry left empty; v2 carries it in the scope). */
export function toFilters(s: GlobalState): Filters {
  return { from: s.from, to: s.to, gran: s.gran, measure: s.measure, branch: null, leaf: null, stage: s.stage, geo: s.geo, band: s.band };
}
