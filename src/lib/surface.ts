import type { Data, Ledger } from "./ledger";
import {
  ledger,
  globalCut,
  unknownStage,
  balanced,
  partition,
  splitLeaf,
  prior,
  totalRows,
  sum,
  equal,
  minus,
} from "./ledger";
import type { Deal, Filters } from "./types";
import { software } from "./classification";
import type { Agg } from "./query";
import { addCap } from "./query";

export const lenses = {
  all: "All Rounds",
  top10: "Exclude Global Top 10",
  top50: "Exclude Global Top 50",
  b1: "Exclude $1B+",
  m500: "Exclude $500M+",
  m100: "Exclude $100M+",
};
export const lensLabels = { ...lenses, custom: "Custom Scenario" };
export type Lens = keyof typeof lensLabels;
export function exclusionKeys(keys: unknown): keys is string[] {
  return (
    Array.isArray(keys) &&
    keys.length > 0 &&
    keys.length <= 50 &&
    keys.every((k) => typeof k === "string" && /^(company|deal)\/[^/\s]{1,90}$/.test(k)) &&
    new Set(keys).size === keys.length
  );
}
export function missingKeys(deals: Deal[], keys: string[]) {
  const available = new Set<string>();
  for (const d of deals) {
    available.add("deal/" + d.id);
    if (d.companyId) available.add("company/" + d.companyId);
  }
  return keys.filter((k) => !available.has(k));
}
export function matches(d: Deal, keys: Set<string>) {
  return keys.has("deal/" + d.id) || (!!d.companyId && keys.has("company/" + d.companyId));
}
export const bySize = (a: Deal, b: Deal) =>
  b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id);

// Freeze one global list per window, so opening an industry never re-ranks it.
export function exclusions(deals: Deal[], f: Filters, lens: Lens) {
  if (lens === "all") return [];
  if (lens === "custom") {
    if (!exclusionKeys(f.omit)) throw Error("Missing scenario IDs");
    const keys = new Set(f.omit);
    return deals.filter((d) => d.m >= f.from && d.m <= f.to && matches(d, keys)).sort(bySize);
  }
  const count = lens === "top10" ? 10 : lens === "top50" ? 50 : null;
  const threshold = lens === "b1" ? 1000 : lens === "m500" ? 500 : 100;
  const sorted = deals.filter((d) => d.m >= f.from && d.m <= f.to && d.size >= threshold).sort(bySize);
  return count === null ? sorted : sorted.slice(0, count);
}
export function project(data: Data, f: Filters, lens: Lens): Data {
  if (lens === "all" || !data.deals) return data;
  const prev = prior(f);
  const removed = [...exclusions(data.deals, f, lens), ...(prev ? exclusions(data.deals, prev, lens) : [])];
  const ids = new Set(removed.map((d) => d.id));
  return { ...data, removed, deals: data.deals.filter((d) => !ids.has(d.id)), history: data.deals };
}

export function concentration(l: Ledger, companies: boolean) {
  const totals = new Map<string, { name: string; cap: number; n: number; id: string }>();
  for (const d of l.rows) {
    const key = companies && d.companyId ? "company/" + d.companyId : "round/" + d.id;
    const x = totals.get(key) ?? { name: d.company, cap: 0, n: 0, id: d.id };
    x.n++;
    x.cap = addCap(x.cap, d.size);
    totals.set(key, x);
  }
  let cap = 0,
    n = 0;
  const points = [...totals.values()]
    .sort((a, b) => b.cap - a.cap || a.id.localeCompare(b.id))
    .map((x, i) => {
      cap = addCap(cap, x.cap);
      n += x.n;
      return { ...x, rank: i + 1, cumulative: { cap, n } };
    });
  if (!equal({ cap, n }, l.recorded) || cap > l.cur.total.cap || n > l.cur.total.n)
    throw Error("Unbalanced concentration");
  return points;
}
export type Point = ReturnType<typeof concentration>[number];
export function growth(x: number, old: number) {
  return old ? x / old - 1 : null;
}
export function movement(data: Data, f: Filters, l: Ledger, old: Ledger) {
  const before = prior(f);
  if (!before) return null;
  const cuts = (cut: Filters, book: Ledger) =>
    cut.leaf ? splitLeaf(data, cut, book) : partition(data, cut, "leaf");
  const a = cuts(before, old),
    b = cuts(f, l);
  if (!a || !b) return null;
  if (!balanced(a, old) || !balanced(b, l)) throw Error("Unbalanced industry periods");
  return b
    .map((part) => {
      const prev = a.find((p) => p.id === part.id);
      if (!prev) throw Error("Inconsistent categories");
      const now = part.total,
        was = prev.total;
      return {
        id: part.id,
        name: part.name,
        residual: !!part.residual,
        now,
        was,
        delta: minus(now, was),
        x: growth(now.n, was.n),
        y: growth(now.cap, was.cap),
      };
    })
    .filter((d) => d.was.n || d.now.n);
}
export type Movement = NonNullable<ReturnType<typeof movement>>[number];
export function auditProjection(l: Ledger) {
  const issues = [...l.issues];
  const valid = (x: Agg) => x.cap >= 0 && x.n >= 0 && (x.n > 0 || x.cap === 0);
  if (
    ![l.global, l.cur.total, minus(l.global, l.cur.total), ...l.cur.byKey.values()].every(valid) ||
    !equal(sum(l.series.map((s) => s.v)), l.cur.total) ||
    !equal(sum([l.global, l.removed]), l.rawGlobal) ||
    !equal(sum([l.cur.total, l.removedHere]), l.rawSelected) ||
    (l.eligible && !equal(sum([l.recorded, l.stageGap]), l.eligible)) ||
    !equal(totalRows(l.rows), l.recorded) ||
    !valid(minus(l.cur.total, l.recorded)) ||
    !equal(sum([minus(l.cur.total, l.recorded), l.recorded]), l.cur.total)
  )
    issues.push("Adjusted amounts or counts do not reconcile.");
  return issues;
}

// Rebuild each scenario from the original snapshot, never from an adjusted
// denominator. This runs on demand in Methods, entirely inside the browser.
export function scenarioChecks(original: Data, selection: Filters) {
  if (!original.deals || original.removed) throw Error("The original snapshot is required.");
  const f = { ...globalCut(selection), gran: "month" as const };
  const prev = prior(f);
  const leaf = original.meta.leaves.find((d) => software(original.meta, d.id));
  return (Object.keys(f.omit?.length ? lensLabels : lenses) as Lens[]).flatMap((lens) => {
    const data = project(original, f, lens);
    return [f, ...(prev ? [prev] : [])].map((window) => {
      const l = ledger(data, window);
      const issues = auditProjection(l);
      const stageMissing = unknownStage(data, window);
      for (const dim of ["leaf", "band", "geo", "stage"] as const) {
        if (dim === "stage" && stageMissing) continue;
        const parts = partition(data, window, dim);
        if (!parts || !balanced(parts, l)) issues.push("Mismatch in " + dim);
      }
      if (leaf) {
        const cut = { ...window, branch: leaf.branch, leaf: leaf.id };
        const book = ledger(data, cut);
        const split = splitLeaf(data, cut, book);
        if (auditProjection(book).length || !split || !balanced(split, book))
          issues.push("Software breakdown");
      }
      for (const group of [false, true]) {
        try {
          concentration(l, group);
        } catch {
          issues.push(group ? "Company ranking" : "Round ranking");
        }
      }
      return { lens, window, removed: l.removed, net: l.global, issues, stageMissing };
    });
  });
}
