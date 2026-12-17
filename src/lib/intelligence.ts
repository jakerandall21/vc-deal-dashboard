import type { Filters, Meta } from "./types";
import { type Data, ledger, minus, prior, unknownStage, partition, balanced, type Ledger } from "./ledger";
import { movement, lenses, auditProjection, project, growth, type Lens, type Movement } from "./surface";
import { supported } from "./query";

export type Gaps = NonNullable<Parameters<typeof ledger>[2]>;
export function source(data: Data): Data {
  return {
    meta: data.meta,
    cubes: data.cubes,
    leadership: data.leadership,
    deals: data.history ?? data.deals,
    rowError: data.rowError,
  };
}

// Each side starts with the unadjusted release. Never subtract a second exclusion from a projected book.
export function study(input: Data, filter: Filters, lens: Lens, gaps: Gaps) {
  const f = { ...filter, gran: "month" as const };
  if (!supported(f)) return { error: "Industry accepts only one of stage, region or size." } as const;
  if (!input.deals) return { error: input.rowError ?? "Loading deal records…" } as const;
  const data = project(source(input), f, lens);
  const before = prior(f);
  if (f.stage !== null && (unknownStage(data, f) || (before && unknownStage(data, before))))
    return { error: "An excluded round has no mapped stage. Clear Stage to calculate this series." } as const;
  const current = ledger(data, f, gaps);
  const previous = before ? ledger(data, before, gaps) : null;
  if (auditProjection(current).length || (previous && auditProjection(previous).length))
    return { error: "This series does not reconcile. Check Methods." } as const;
  return { data, current, previous, f, lens } as const;
}

export function breadth(data: Data, f: Filters, lens: Lens, gaps: Gaps) {
  const results = new Map<Lens, ReturnType<typeof study>>();
  for (const id of new Set<Lens>(["all", "top10", "top50", "m100", lens])) {
    if (id === "m100" && !supported(f, "band")) {
      results.set(id, { error: "The under-$100M split requires a size cube. Clear stage or region." });
    } else results.set(id, study(data, f, id, gaps));
  }
  return results;
}

export function subIndustries(data: Data, f: Filters, now: Ledger, old: Ledger): Movement[] | null {
  const prev = prior(f);
  if (!prev || f.leaf || !supported(f, "leaf")) return null;
  const parts = (cut: Filters) =>
    data.meta.branches
      .filter((b) => !cut.branch || b.id === cut.branch)
      .flatMap((b) => partition(data, { ...cut, branch: b.id }, "leaf") ?? []);
  const a = parts(prev),
    b = parts(f);
  if (!balanced(a, old) || !balanced(b, now)) return null;
  return b
    .map(({ id, name, total }, i) => {
      const was = a[i].total;
      return {
        id,
        name,
        now: total,
        was,
        x: growth(total.n, was.n),
        y: growth(total.cap, was.cap),
        delta: minus(total, was),
        residual: false,
      };
    })
    .filter((row) => row.now.n || row.was.n);
}

export function quadrant(x: number | null, y: number | null) {
  if (x === null || y === null) return "No Prior Base";
  if (x === 0 || y === 0) return "On Axis";
  return y > 0 ? (x > 0 ? "Expansion" : "Concentration") : x > 0 ? "Smaller Rounds" : "Contraction";
}

export const axes = {
  geo: "Geography",
  industry: "Industry",
  stage: "Stage",
  band: "Size Band",
  lens: "Round Selection",
  period: "Period",
};
export type Axis = keyof typeof axes;
export function vary(meta: Meta, f: Filters, lens: Lens, axis: Axis, key: string) {
  const result = { ...f };
  if (axis === "period") {
    const from = meta.months.indexOf(key);
    const to = from + f.to - f.from;
    if (from < 0 || to >= meta.months.length) return null;
    return { f: { ...result, from, to, compareFrom: undefined }, lens };
  }
  if (axis === "lens")
    return Object.hasOwn(lenses, key) || (key === "custom" && f.omit?.length)
      ? { f: result, lens: key as Lens }
      : null;
  if (axis === "industry") {
    const leaf = meta.leaves.find((d) => "l/" + d.id === key);
    const branch = meta.branches.find((d) => "b/" + d.id === key);
    if (key !== "*" && !leaf && !branch) return null;
    result.leaf = leaf?.id ?? null;
    result.branch = leaf?.branch ?? branch?.id ?? null;
  } else {
    const i = meta[axis === "geo" ? "geos" : axis === "stage" ? "stages" : "bands"].findIndex(
      (x) => x.id === key,
    );
    if (key !== "*" && i < 0) return null;
    result[axis] = key === "*" ? null : i;
  }
  return supported(result) ? { f: result, lens } : null;
}

// Slide both windows by the same number of months. Rebuild exclusions for each pair.
export function trail(input: Data, f: Filters, lens: Lens, gaps: Gaps, leaves: boolean) {
  const before = prior(f);
  if (!before || f.leaf) return [];
  const history: { end: number; items: Movement[] }[] = [];
  for (let step = Math.min(3, before.from); step > 0; step--) {
    const cut = { ...f, from: f.from - step, to: f.to - step, compareFrom: before.from - step };
    const { data, current, previous, f: monthly } = study(input, cut, lens, gaps);
    if (!data || !current || !previous) {
      history.push({ end: cut.to, items: [] });
      continue;
    }
    const points = (leaves ? subIndustries : movement)(data, monthly, current, previous);
    history.push({ end: cut.to, items: points?.filter((x) => x.x !== null && x.y !== null) ?? [] });
  }
  return history;
}
