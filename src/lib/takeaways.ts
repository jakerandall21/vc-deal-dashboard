import type { Agg } from "./query";
import { monthLabel } from "./query";
import type { Dataset } from "./dataset";
import { ALL, parentScope, scopeHref, scopeName, type Scope } from "./scope";
import { matchingRows, resolve, scopeConstraint, type Coverage, type LensInfo, type Resolved, type Source, type Unavailable } from "./resolve";
import { capText, changeText, dealsText, filterNames, listText, pctText, pointsText, rangeLabel, rangePhrase, upperFirst } from "./text";
import { queryString, type GlobalState } from "./urlState";

/** Ids of the Brief takeaway candidates. */
export type TakeawayId = "t12m" | "large-deal-share" | "largest-branch" | "largest-leaf" | "ai-share" | "top-deals-share" | "geo-mix";

/** Small chart data for a takeaway. Values are $M for "cap", fractions (0..1) for "share". */
export type TakeawayChart =
  | { kind: "pair"; unit: "cap"; items: { label: string; value: number; highlight: boolean; preliminary: boolean }[] }
  | { kind: "bars"; unit: "cap" | "share"; items: { key: string; label: string; value: number; highlight: boolean }[] }
  | { kind: "slope"; unit: "share"; fromLabel: string; toLabel: string; items: { key: string; label: string; from: number; to: number; highlight: boolean }[] }
  | { kind: "columns"; unit: "share"; points: { key: string; label: string; value: number | null; preliminary: boolean; partial: boolean }[] };

/** One generated takeaway. Every number in `sentence` and `detail` is in `values`. */
export interface Takeaway {
  id: TakeawayId;
  /** One sentence following the house rules. */
  sentence: string;
  /** The headline number. */
  value: { v: number; unit: "cap" | "n" | "share" | "points" | "ratio"; text: string };
  /** Every number used, unrounded, for tests and tooltips. */
  values: Record<string, number>;
  /** Supporting sentence(s): comparison windows, coverage, preliminary months. */
  detail: string;
  source: Source;
  /** True when the takeaway divides row figures by pivot totals; `detail` says so. */
  mixedSources: boolean;
  coverage: Coverage;
  chart: TakeawayChart;
  /** Where "explore this" goes. */
  link: { scope: Scope; state: GlobalState; href: string };
}

// ---- helpers ---------------------------------------------------------------------------

function ok(r: ReturnType<typeof resolve>): Resolved | null {
  return r.status === "ok" ? r : null;
}

function plain(state: GlobalState): GlobalState {
  return { ...state, exclude: null };
}

/** The two 12-month windows ending at state.to: current and prior. Null without 24 months of data. */
export function trailingWindows(state: GlobalState): { cur: [number, number]; prior: [number, number] } | null {
  const to = state.to;
  if (to - 23 < 0) return null;
  return { cur: [to - 11, to], prior: [to - 23, to - 12] };
}

function windowState(state: GlobalState, w: [number, number]): GlobalState {
  return { ...plain(state), from: w[0], to: w[1] };
}

function prelimText(ds: Dataset, from: number, to: number): string {
  const p = ds.meta.months.indexOf(ds.meta.preliminaryFrom);
  if (p < 0 || to < p) return "";
  return ` Months from ${monthLabel(ds.meta.preliminaryFrom)} are preliminary; PitchBook keeps adding deals to recent months.`;
}

function filterSuffix(ds: Dataset, state: GlobalState): string {
  const f = filterNames(ds.meta, state);
  return f.length ? ` (${f.join(", ")})` : "";
}

function link(ds: Dataset, scope: Scope, state: GlobalState) {
  return { scope, state, href: scopeHref(ds, scope, state) };
}

const share = (a: number, b: number) => (b !== 0 ? a / b : null);

// ---- Brief candidates ------------------------------------------------------------------

/** Trailing-12-month capital and deal count against the prior 12 months (pivot). */
export function takeawayT12m(ds: Dataset, state: GlobalState): Takeaway | null {
  const w = trailingWindows(state);
  if (!w) return null;
  const cur = ok(resolve(ds, { scope: ALL, state: windowState(state, w.cur) }));
  const pri = ok(resolve(ds, { scope: ALL, state: windowState(state, w.prior) }));
  if (!cur || !pri || pri.total.cap === 0 || pri.total.n === 0) return null;
  const capChange = cur.total.cap / pri.total.cap - 1;
  const nChange = cur.total.n / pri.total.n - 1;
  const end = monthLabel(ds.meta.months[w.cur[1]]);
  const sentence = `Venture capital${filterSuffix(ds, state)} in the 12 months to ${end} was ${capText(cur.total.cap)} across ${dealsText(cur.total.n)}, with capital ${changeText(capChange)} and deal count ${changeText(nChange)} on the prior 12 months.`;
  const detail = `Prior 12 months, ${rangeLabel(ds.meta, w.prior[0], w.prior[1])}: ${capText(pri.total.cap)} across ${dealsText(pri.total.n)}. All deals, from the pivot tables.${prelimText(ds, w.cur[0], w.cur[1])}`;
  return {
    id: "t12m",
    sentence,
    value: { v: cur.total.cap, unit: "cap", text: capText(cur.total.cap) },
    values: { cap: cur.total.cap, n: cur.total.n, priorCap: pri.total.cap, priorN: pri.total.n, capChange, nChange },
    detail,
    source: "pivot",
    mixedSources: false,
    coverage: cur.coverage,
    chart: {
      kind: "pair",
      unit: "cap",
      items: [
        { label: rangeLabel(ds.meta, w.prior[0], w.prior[1]), value: pri.total.cap, highlight: false, preliminary: pri.series.some((p) => p.preliminary) },
        { label: rangeLabel(ds.meta, w.cur[0], w.cur[1]), value: cur.total.cap, highlight: true, preliminary: cur.series.some((p) => p.preliminary) },
      ],
    },
    link: link(ds, ALL, { ...plain(state), from: w.prior[0], to: w.cur[1] }),
  };
}

/** Share of capital (and of deals) in deals of $100M or more over the period (pivot). */
export function takeawayLargeDealShare(ds: Dataset, state: GlobalState): Takeaway | null {
  if (state.band !== null) return null;
  const fb = ds.bandInRows.findIndex((x) => x);
  if (fb < 0) return null;
  const r = ok(resolve(ds, { scope: ALL, state: plain(state), by: "band" }));
  if (!r || !r.groups || r.total.cap === 0 || r.total.n === 0) return null;
  const big = r.groups.filter((g) => ds.bandInRows[ds.meta.bands.findIndex((b) => b.id === g.key)]);
  const cap = big.reduce((a, g) => a + g.total.cap, 0);
  const n = big.reduce((a, g) => a + g.total.n, 0);
  const capShare = cap / r.total.cap;
  const nShare = n / r.total.n;
  const floor = capText(ds.meta.dealFloor);
  return {
    id: "large-deal-share",
    sentence: `Deals of ${floor} or more${filterSuffix(ds, state)} took ${pctText(capShare)} of capital ${rangePhrase(ds.meta, state.from, state.to)}, while making up ${pctText(nShare)} of deals.`,
    value: { v: capShare, unit: "share", text: pctText(capShare) },
    values: { cap, n, totalCap: r.total.cap, totalN: r.total.n, capShare, nShare },
    detail: `${capText(cap)} across ${dealsText(n)}, out of ${capText(r.total.cap)} across ${dealsText(r.total.n)}. All deals, from the pivot tables.${prelimText(ds, state.from, state.to)}`,
    source: "pivot",
    mixedSources: false,
    coverage: r.coverage,
    chart: { kind: "bars", unit: "share", items: r.groups.map((g) => ({ key: g.key, label: g.name, value: g.share.cap ?? 0, highlight: big.includes(g) })) },
    link: link(ds, ALL, { ...plain(state), split: "band" }),
  };
}

function largestIn(ds: Dataset, state: GlobalState, dim: "branch" | "leaf"): Takeaway | null {
  const w = trailingWindows(state);
  if (!w) return null;
  const cur = ok(resolve(ds, { scope: ALL, state: windowState(state, w.cur), by: dim }));
  const pri = ok(resolve(ds, { scope: ALL, state: windowState(state, w.prior), by: dim }));
  if (!cur?.groups || !pri?.groups || cur.total.cap === 0 || pri.total.cap === 0) return null;
  const ranked = [...cur.groups].sort((a, b) => b.total.cap - a.total.cap || a.name.localeCompare(b.name));
  const top = ranked[0];
  const priorTop = pri.groups.find((g) => g.key === top.key)!;
  const s1 = top.total.cap / cur.total.cap;
  const s0 = (priorTop?.total.cap ?? 0) / pri.total.cap;
  const delta = s1 - s0;
  const end = monthLabel(ds.meta.months[w.cur[1]]);
  const what = dim === "branch" ? "industry branch" : "industry leaf";
  const scope: Scope = dim === "branch" ? { kind: "branch", branch: top.key } : { kind: "leaf", leaf: top.key };
  const shown = ranked.slice(0, 5);
  return {
    id: dim === "branch" ? "largest-branch" : "largest-leaf",
    sentence: `${top.name} was the largest ${what}${filterSuffix(ds, state)} in the 12 months to ${end} with ${pctText(s1)} of capital, ${pointsText(delta)} on the prior 12 months.`,
    value: { v: s1, unit: "share", text: pctText(s1) },
    values: { cap: top.total.cap, totalCap: cur.total.cap, share: s1, priorCap: priorTop?.total.cap ?? 0, priorTotalCap: pri.total.cap, priorShare: s0, delta },
    detail: `${capText(top.total.cap)} of ${capText(cur.total.cap)}, against ${capText(priorTop?.total.cap ?? 0)} of ${capText(pri.total.cap)} in ${rangeLabel(ds.meta, w.prior[0], w.prior[1])}. All deals, from the pivot tables.${prelimText(ds, w.cur[0], w.cur[1])}`,
    source: "pivot",
    mixedSources: false,
    coverage: cur.coverage,
    chart: {
      kind: "slope",
      unit: "share",
      fromLabel: rangeLabel(ds.meta, w.prior[0], w.prior[1]),
      toLabel: rangeLabel(ds.meta, w.cur[0], w.cur[1]),
      items: shown.map((g) => ({
        key: g.key,
        label: g.name,
        from: (pri.groups!.find((p) => p.key === g.key)?.total.cap ?? 0) / pri.total.cap,
        to: g.total.cap / cur.total.cap,
        highlight: g.key === top.key,
      })),
    },
    link: link(ds, scope, { ...plain(state), from: w.prior[0], to: w.cur[1] }),
  };
}

/** Largest branch by share of capital in the last 12 months and its change in share (pivot). */
export function takeawayLargestBranch(ds: Dataset, state: GlobalState): Takeaway | null {
  return largestIn(ds, state, "branch");
}

/** Largest leaf by share of capital in the last 12 months and its change in share (pivot). */
export function takeawayLargestLeaf(ds: Dataset, state: GlobalState): Takeaway | null {
  return largestIn(ds, state, "leaf");
}

/** Share of $100M+ capital in deals PitchBook tags AI and machine learning, over the period (rows). */
export function takeawayAiShare(ds: Dataset, state: GlobalState): Takeaway | null {
  const st = plain(state);
  const rowsAll = resolve(ds, { scope: ALL, state: st, force: "rows" });
  if (rowsAll.status !== "ok") return null;
  const split = ok(resolve(ds, { scope: ALL, state: { ...st, gran: "year" }, by: "segments", force: "rows" }));
  if (!split?.groups) return null;
  const ai = split.groups.find((g) => g.key === "ai")!;
  const other = split.groups.find((g) => g.key === "other")!;
  const rowsCap = ai.total.cap + other.total.cap;
  if (rowsCap === 0) return null;
  const s = ai.total.cap / rowsCap;
  const floor = capText(ds.meta.dealFloor);
  return {
    id: "ai-share",
    sentence: `Among deals of ${floor} or more${filterSuffix(ds, state)}, those PitchBook tags as AI and machine learning took ${pctText(s)} of capital ${rangePhrase(ds.meta, state.from, state.to)}.`,
    value: { v: s, unit: "share", text: pctText(s) },
    values: { aiCap: ai.total.cap, aiN: ai.total.n, rowsCap, rowsN: ai.total.n + other.total.n, share: s },
    detail: `${capText(ai.total.cap)} across ${dealsText(ai.total.n)}, out of ${capText(rowsCap)} in deal rows. Coverage: ${rowsAll.coverage.text}.${prelimText(ds, state.from, state.to)}`,
    source: "rows",
    mixedSources: false,
    coverage: rowsAll.coverage,
    chart: {
      kind: "columns",
      unit: "share",
      points: split.series.map((p, i) => {
        const a = ai.series[i].cap;
        const t = a + other.series[i].cap;
        return { key: p.key, label: p.label, value: t > 0 ? a / t : null, preliminary: p.preliminary, partial: p.partial };
      }),
    },
    link: link(ds, ALL, st),
  };
}

/** Share of all capital in the ten largest deals of the period (rows over pivot). */
export function takeawayTopDealsShare(ds: Dataset, state: GlobalState, k = 10): Takeaway | null {
  if (!ds.index) return null;
  const st = plain(state);
  if (st.band !== null && !ds.bandInRows[st.band]) return null;
  const total = ok(resolve(ds, { scope: ALL, state: st }));
  const rowsAll = resolve(ds, { scope: ALL, state: st, force: "rows" });
  if (!total || rowsAll.status !== "ok" || total.total.cap === 0) return null;
  const rows = matchingRows(ds, scopeConstraint(ds, ALL)!, st, st.from, st.to).slice(0, k);
  if (!rows.length) return null;
  const deals = rows.map((i) => ds.index!.rows[i]);
  const cap = deals.reduce((a, d) => a + d.size, 0);
  const s = cap / total.total.cap;
  const count = deals.length;
  const smallest = deals[deals.length - 1].size;
  const lead = count === k ? `The ${k} largest deals` : `All ${count} deals of ${capText(ds.meta.dealFloor)} or more`;
  return {
    id: "top-deals-share",
    sentence: `${lead}${filterSuffix(ds, state)} took ${pctText(s)} of all venture capital ${rangePhrase(ds.meta, st.from, st.to)}.`,
    value: { v: s, unit: "share", text: pctText(s) },
    values: { cap, totalCap: total.total.cap, share: s, count, smallest, largest: deals[0].size },
    detail: `Together ${capText(cap)} out of ${capText(total.total.cap)}; each was ${capText(smallest)} or more, and the largest was ${capText(deals[0].size)} (${deals[0].company}, ${monthLabel(deals[0].date.slice(0, 7))}). Deal sizes come from deal rows of ${capText(ds.meta.dealFloor)} or more; the total is the pivot total for all deals.`,
    source: "rows",
    mixedSources: true,
    coverage: rowsAll.coverage,
    chart: { kind: "bars", unit: "cap", items: deals.map((d) => ({ key: d.id, label: d.company, value: d.size, highlight: false })) },
    link: { scope: ALL, state: st, href: `/companies${queryString(ds.meta, st)}` },
  };
}

/** The region whose share of capital moved most between the prior and last 12 months (pivot). */
export function takeawayGeoMix(ds: Dataset, state: GlobalState): Takeaway | null {
  if (state.geo !== null) return null;
  const w = trailingWindows(state);
  if (!w) return null;
  const cur = ok(resolve(ds, { scope: ALL, state: windowState(state, w.cur), by: "geo" }));
  const pri = ok(resolve(ds, { scope: ALL, state: windowState(state, w.prior), by: "geo" }));
  if (!cur?.groups || !pri?.groups || cur.total.cap === 0 || pri.total.cap === 0) return null;
  const rows = cur.groups.map((g) => {
    const p = pri.groups!.find((x) => x.key === g.key)!;
    const s1 = g.total.cap / cur.total.cap;
    const s0 = p.total.cap / pri.total.cap;
    return { g, s0, s1, delta: s1 - s0 };
  });
  const top = [...rows].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.g.name.localeCompare(b.g.name))[0];
  const end = monthLabel(ds.meta.months[w.cur[1]]);
  const moved = Math.round(top.delta * 1000) !== 0;
  const sentence = moved
    ? `${top.g.name} had the largest change in share of capital${filterSuffix(ds, state)} in the 12 months to ${end}, ${pointsText(top.delta)} to ${pctText(top.s1)} on the prior 12 months.`
    : `No region's share of capital${filterSuffix(ds, state)} moved by 0.1 points or more in the 12 months to ${end} against the prior 12 months.`;
  const values: Record<string, number> = { delta: top.delta, share: top.s1, priorShare: top.s0, totalCap: cur.total.cap, priorTotalCap: pri.total.cap };
  for (const r of rows) {
    values[`share_${r.g.key}`] = r.s1;
    values[`priorShare_${r.g.key}`] = r.s0;
  }
  return {
    id: "geo-mix",
    sentence,
    value: { v: top.delta, unit: "points", text: pointsText(top.delta) },
    values,
    detail: `Shares of capital, ${rangeLabel(ds.meta, w.prior[0], w.prior[1])} against ${rangeLabel(ds.meta, w.cur[0], w.cur[1])}: ${listText(rows.map((r) => `${r.g.name} ${pctText(r.s0)} to ${pctText(r.s1)}`))}. All deals, from the pivot tables.${prelimText(ds, w.cur[0], w.cur[1])}`,
    source: "pivot",
    mixedSources: false,
    coverage: cur.coverage,
    chart: {
      kind: "slope",
      unit: "share",
      fromLabel: rangeLabel(ds.meta, w.prior[0], w.prior[1]),
      toLabel: rangeLabel(ds.meta, w.cur[0], w.cur[1]),
      items: rows.map((r) => ({ key: r.g.key, label: r.g.name, from: r.s0, to: r.s1, highlight: r === top })),
    },
    link: link(ds, ALL, { ...plain(state), from: w.prior[0], to: w.cur[1], split: "geo" }),
  };
}

/** Brief order of candidates. */
export const BRIEF_ORDER: TakeawayId[] = ["t12m", "large-deal-share", "largest-leaf", "ai-share", "top-deals-share", "geo-mix", "largest-branch"];

/**
 * Takeaways for the Brief: each candidate that the data can answer, in BRIEF_ORDER, at most
 * `max` (default 6). Uses the state's period and stage/geo/band filters at All VC; the
 * exclude lens is not applied. Candidates with no prior window or a zero denominator are
 * omitted, never guessed.
 */
export function briefTakeaways(ds: Dataset, state: GlobalState, max = 6): Takeaway[] {
  const fns: Record<TakeawayId, (ds: Dataset, s: GlobalState) => Takeaway | null> = {
    t12m: takeawayT12m,
    "large-deal-share": takeawayLargeDealShare,
    "largest-leaf": takeawayLargestLeaf,
    "ai-share": takeawayAiShare,
    "top-deals-share": takeawayTopDealsShare,
    "geo-mix": takeawayGeoMix,
    "largest-branch": takeawayLargestBranch,
  };
  const out: Takeaway[] = [];
  for (const id of BRIEF_ORDER) {
    if (out.length >= max) break;
    const t = fns[id](ds, state);
    if (t) out.push(t);
  }
  return out;
}

/** "Data through Nov 2026" facts for the Brief header. */
export function dataThrough(ds: Dataset): { dataEnd: string; preliminaryFrom: string; text: string } {
  const end = monthLabel(ds.meta.dataEnd);
  const pre = monthLabel(ds.meta.preliminaryFrom);
  return { dataEnd: end, preliminaryFrom: pre, text: `Data through ${end}. Months from ${pre} are preliminary.` };
}

// ---- Explore headline ------------------------------------------------------------------

/** Headline for an Explore (or company or theme) scope: one sentence plus its stats. */
export interface Headline {
  status: "ok";
  sentence: string;
  source: Source;
  coverage: Coverage;
  lens: LensInfo | null;
  stats: {
    cap: number;
    n: number;
    /** Share of the parent scope with the same filters; null at All VC, for themes' missing parent or a zero parent. */
    shareOfParent: { cap: number | null; n: number | null; parentName: string; parentSource: Source } | null;
    /** Change on the prior period of the same length; null when that period is before the data starts. */
    change: { cap: number | null; n: number | null; prior: Agg; priorRange: string } | null;
  };
}

/**
 * Generated headline for a scope and state. Names the coverage when the source is rows,
 * states the lens when it is on, and leaves out any comparison the data cannot make.
 */
export function headline(ds: Dataset, scope: Scope, state: GlobalState): Headline | Unavailable {
  const r = resolve(ds, { scope, state, annotate: 0 });
  if (r.status !== "ok") return r;
  const { meta } = ds;
  const name = scopeName(ds, scope);
  const filt = filterSuffix(ds, state);
  const range = rangePhrase(meta, state.from, state.to);
  const floor = capText(meta.dealFloor);

  // Share of parent (same filters).
  let parent: Scope | null = parentScope(ds, scope);
  let parentName = parent ? scopeName(ds, parent) : "";
  if (scope.kind === "theme") {
    parent = ALL;
    parentName = "All VC";
  }
  let shareOfParent: Headline["stats"]["shareOfParent"] = null;
  if (parent) {
    const pr = resolve(ds, { scope: parent, state, annotate: 0, force: scope.kind === "theme" ? "rows" : undefined });
    if (pr.status === "ok")
      shareOfParent = { cap: share(r.total.cap, pr.total.cap), n: share(r.total.n, pr.total.n), parentName, parentSource: pr.source };
  }

  // Change on the prior period of equal length.
  const L = state.to - state.from + 1;
  let change: Headline["stats"]["change"] = null;
  if (state.from - L >= 0) {
    const pr = resolve(ds, { scope, state: { ...state, from: state.from - L, to: state.from - 1 }, annotate: 0 });
    if (pr.status === "ok")
      change = { cap: pr.total.cap !== 0 ? r.total.cap / pr.total.cap - 1 : null, n: pr.total.n !== 0 ? r.total.n / pr.total.n - 1 : null, prior: pr.total, priorRange: rangeLabel(meta, state.from - L, state.from - 1) };
  }

  // Subject and verb.
  let subject: string;
  let verb = "drew";
  if (scope.kind === "segment") {
    const leafName = scopeName(ds, { kind: "leaf", leaf: scope.leaf });
    subject = scope.segment === "ai" ? `Deals of ${floor} or more in ${leafName} tagged AI and machine learning by PitchBook` : `Deals of ${floor} or more in ${leafName} without the AI tag`;
  } else if (scope.kind === "company") {
    subject = name;
    verb = "raised";
  } else if (scope.kind === "theme") subject = `Deals of ${floor} or more tagged ${scope.vertical}`;
  else if (r.source === "rows") subject = `Deals of ${floor} or more in ${name === "All VC" ? "all venture capital" : name}`;
  else if (scope.kind === "all") {
    subject = "Venture investment";
    verb = "totaled";
  } else subject = name;
  subject += filt;
  const lensPrefix = r.lens && r.lens.excluded > 0 ? `Excluding the ${r.lens.excluded === 1 ? "largest deal" : `${r.lens.excluded} largest deals`}, ` : "";

  let sentence: string;
  if (r.total.n === 0 && r.total.cap === 0) {
    sentence = `${lensPrefix}${lensPrefix ? lowerSubject(subject) : subject} had no deals ${range}.`;
  } else {
    const what = scope.kind === "company" ? `${capText(r.total.cap)} in ${r.total.n === 1 ? "1 round" : `${r.total.n} rounds`} of ${floor} or more` : `${capText(r.total.cap)} across ${dealsText(r.total.n)}`;
    const parts: string[] = [];
    if (shareOfParent && shareOfParent.cap !== null && scope.kind !== "company") {
      parts.push(`${pctText(shareOfParent.cap)} of ${parentPhrase(shareOfParent.parentName, r.source, shareOfParent.parentSource, floor)}${filt ? " with the same filters" : ""}`);
    }
    if (change && change.cap !== null && scope.kind !== "company") parts.push(`${changeText(change.cap)} on the prior ${L === 1 ? "month" : `${L} months`}`);
    sentence = `${lensPrefix}${lensPrefix ? lowerSubject(subject) : subject} ${verb} ${what} ${range}${parts.length ? `, ${parts.join(", ")}` : ""}.`;
  }
  return {
    status: "ok",
    sentence: upperFirst(sentence),
    source: r.source,
    coverage: r.coverage,
    lens: r.lens,
    stats: { cap: r.total.cap, n: r.total.n, shareOfParent, change },
  };
}

/** "capital in Software", "all capital in Software" (rows over pivot) or "$100M+ capital in Software" (rows over rows). */
function parentPhrase(parentName: string, source: Source, parentSource: Source, floor: string): string {
  const all = parentName === "All VC";
  if (source === "rows" && parentSource === "rows") return all ? `${floor}+ venture capital` : `${floor}+ capital in ${parentName}`;
  if (source === "rows") return all ? "all venture capital" : `all capital in ${parentName}`;
  return all ? "all venture capital" : `capital in ${parentName}`;
}

function lowerSubject(s: string): string {
  // Keep proper names; only lower a generic first word.
  return /^(Deals|Venture)\b/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
}
