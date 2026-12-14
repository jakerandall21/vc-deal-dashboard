import { describe, expect, it } from "vitest";
import { close, cubeSum, fixture, st, tiny } from "./helpers";
import { resolve, type Resolved, type Resolution } from "../resolve";
import { segmentSplit } from "../segments";
import { periods, query } from "../query";
import { toFilters } from "../urlState";
import { children, type Scope } from "../scope";

function okr(r: Resolution): Resolved {
  if (r.status !== "ok") throw new Error(`unavailable: ${r.reason}`);
  return r;
}

describe("children sum to the parent at every level (fixture)", () => {
  const ds = fixture();
  const states = [st(ds), st(ds, { stage: 3 }), st(ds, { geo: 1, gran: "year" }), st(ds, { band: 5, from: 60 })];

  for (const [si, state] of states.entries()) {
    it(`state ${si}: All VC -> branches -> leaves -> segments -> companies -> deals`, () => {
      const check = (scope: Scope, depth: number) => {
        const r = okr(resolve(ds, { scope, state, by: "children" }));
        const gsum = { cap: 0, n: 0 };
        for (const g of r.groups!) {
          gsum.cap += g.total.cap;
          gsum.n += g.total.n;
        }
        expect(close(gsum.cap, r.total.cap, 1e-9)).toBe(true);
        expect(close(gsum.n, r.total.n, 1e-9)).toBe(true);
        // Per period as well.
        r.series.forEach((p, pi) => {
          const c = r.groups!.reduce((a, g) => a + g.series[pi].cap, 0);
          const n = r.groups!.reduce((a, g) => a + g.series[pi].n, 0);
          expect(close(c, p.cap, 1e-9)).toBe(true);
          expect(close(n, p.n, 1e-9)).toBe(true);
        });
        // Each drillable child's own total equals its group value.
        for (const g of r.groups!.slice(0, depth >= 3 ? 2 : 3)) {
          if (!g.drill?.scope || g.drill.hash) continue;
          const own = okr(resolve(ds, { scope: g.drill.scope, state }));
          expect(close(own.total.cap, g.total.cap, 1e-9)).toBe(true);
          expect(own.total.n).toBe(g.total.n);
          if (depth < 4) check(g.drill.scope, depth + 1);
        }
      };
      check({ kind: "all" }, 0);
    });
  }

  it("every branch and leaf sums, not just the first few", () => {
    const state = st(ds);
    const all = okr(resolve(ds, { scope: { kind: "all" }, state, by: "children" }));
    for (const b of all.groups!) {
      const br = okr(resolve(ds, { scope: { kind: "branch", branch: b.key }, state, by: "children" }));
      expect(close(br.total.cap, b.total.cap, 1e-9)).toBe(true);
      expect(br.groups!.reduce((a, g) => a + g.total.n, 0)).toBe(br.total.n);
      for (const l of br.groups!) {
        const lr = okr(resolve(ds, { scope: { kind: "leaf", leaf: l.key }, state, by: "children" }));
        expect(close(lr.total.cap, l.total.cap, 1e-9)).toBe(true);
        expect(close(lr.groups!.reduce((a, g) => a + g.total.cap, 0), lr.total.cap, 1e-9)).toBe(true);
      }
    }
  });

  it("pivot totals match v1 query() for the same filters", () => {
    for (const state of states) {
      const v1 = query(ds.cubes, ds.meta, { ...toFilters(state), branch: "1" }, null);
      const r = okr(resolve(ds, { scope: { kind: "branch", branch: "1" }, state }));
      expect(v1).not.toBeNull();
      expect(r.source).toBe("pivot");
      expect(close(r.total.cap, v1!.total.cap, 1e-9)).toBe(true);
      expect(r.total.n).toBe(v1!.total.n);
    }
  });
});

describe("segments", () => {
  const ds = fixture();
  it("ai + other + under-floor equal the leaf pivot total in every month, every leaf", () => {
    const state = st(ds, { gran: "month" });
    for (const leaf of ds.meta.leaves) {
      const r = okr(segmentSplit(ds, { kind: "leaf", leaf: leaf.id }, state));
      expect(r.source).toBe("pivot");
      expect(r.mixedSources).toBe(true);
      const li = ds.meta.leaves.indexOf(leaf);
      r.series.forEach((p, pi) => {
        const m = p.months[0];
        const pv = cubeSum(ds.cubes.is, (i) => ds.cubes.is.leaf![i] === li && ds.cubes.is.m[i] === m);
        const sum = r.groups!.reduce((a, g) => ({ cap: a.cap + g.series[pi].cap, n: a.n + g.series[pi].n }), { cap: 0, n: 0 });
        expect(close(sum.cap, pv.cap, 1e-9)).toBe(true);
        expect(close(sum.n, pv.n, 1e-9)).toBe(true);
        expect(close(p.cap, pv.cap, 1e-9)).toBe(true);
      });
      // Fixture rows never exceed the pivot, so no warning.
      expect(r.warnings).toEqual([]);
    }
  });

  it("AI split lens works at All VC and branch level and sums to the pivot", () => {
    for (const scope of [{ kind: "all" }, { kind: "branch", branch: "1" }] as Scope[]) {
      const r = okr(segmentSplit(ds, scope, st(ds, { stage: 3 })));
      const plain = okr(resolve(ds, { scope, state: st(ds, { stage: 3 }) }));
      expect(close(r.total.cap, plain.total.cap, 1e-9)).toBe(true);
      expect(close(r.groups!.reduce((a, g) => a + g.total.cap, 0), plain.total.cap, 1e-9)).toBe(true);
      expect(r.groups!.every((g) => g.drill === null)).toBe(true);
    }
  });

  it("falls back to rows when the scope's pivot cannot carry the filters", () => {
    const r = okr(segmentSplit(ds, { kind: "leaf", leaf: "1.2" }, st(ds, { stage: 3, geo: 0 })));
    expect(r.source).toBe("rows");
    expect(r.groups!.map((g) => g.key)).toEqual(["ai", "other"]);
    expect(r.notes[0]).toMatch(/cannot be shown here/);
  });

  it("warns, without clamping, when rows exceed the pivot (tiny)", () => {
    const t = tiny({ negative: true });
    const state = st(t, { gran: "month" });
    const r = okr(segmentSplit(t, { kind: "leaf", leaf: "2.1" }, state));
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0].kind).toBe("negative-residual");
    expect(r.warnings[0].months!.map((x) => x.month)).toEqual(["2019-08"]);
    const uf = r.groups!.find((g) => g.key === "under-floor")!;
    expect(uf.series[7].cap).toBeCloseTo(-110, 9);
    expect(uf.series[7].n).toBe(-1);
    // Still sums to the pivot total.
    const piv = okr(resolve(t, { scope: { kind: "leaf", leaf: "2.1" }, state }));
    r.series.forEach((p, i) => expect(close(p.cap, piv.series[i].cap, 1e-12)).toBe(true));
  });

  it("is unavailable below a leaf", () => {
    const r = segmentSplit(ds, { kind: "segment", leaf: "1.2", segment: "ai" }, st(ds));
    expect(r.status).toBe("unavailable");
  });
});

describe("pivot path and row path agree for the ge100 band", () => {
  it("exactly, on the tiny dataset, for every leaf, branch and All VC", () => {
    const t = tiny();
    const state = st(t, { band: 5, gran: "month" });
    const scopes: Scope[] = [{ kind: "all" }, { kind: "branch", branch: "1" }, ...t.meta.leaves.map((l) => ({ kind: "leaf", leaf: l.id }) as Scope)];
    for (const scope of scopes) {
      const p = okr(resolve(t, { scope, state }));
      const r = okr(resolve(t, { scope, state, force: "rows" }));
      expect(p.source).toBe("pivot");
      expect(r.source).toBe("rows");
      expect(r.total).toEqual(p.total);
      p.series.forEach((x, i) => expect(r.series[i]).toMatchObject({ cap: x.cap, n: x.n }));
      expect(r.coverage.share == null || close(r.coverage.share, 1)).toBe(true);
    }
  });

  it("on the fixture: rows never exceed the pivot and match it in most leaf-months", () => {
    const ds = fixture();
    const state = st(ds, { band: 5, gran: "month" });
    let cells = 0;
    let equal = 0;
    for (const leaf of ds.meta.leaves) {
      const p = okr(resolve(ds, { scope: { kind: "leaf", leaf: leaf.id }, state }));
      const r = okr(resolve(ds, { scope: { kind: "leaf", leaf: leaf.id }, state, force: "rows" }));
      expect(p.cube).toBe("is");
      p.series.forEach((x, i) => {
        if (x.n === 0) return;
        cells += 1;
        expect(r.series[i].cap).toBeLessThanOrEqual(x.cap + 1e-6);
        expect(r.series[i].n).toBeLessThanOrEqual(x.n);
        if (close(r.series[i].cap, x.cap) && r.series[i].n === x.n) equal += 1;
      });
    }
    expect(equal / cells).toBeGreaterThan(0.9);
  });
});

describe("exclude the N largest deals", () => {
  const ds = fixture();
  const cases: { scope: Scope; patch: object; by?: "children" | "stage" | "geo" }[] = [
    { scope: { kind: "all" }, patch: {} },
    { scope: { kind: "all" }, patch: { stage: 3 }, by: "geo" },
    { scope: { kind: "branch", branch: "1" }, patch: { from: 72 }, by: "children" },
    { scope: { kind: "leaf", leaf: "1.2" }, patch: { geo: 0 }, by: "stage" },
    { scope: { kind: "leaf", leaf: "1.2" }, patch: { stage: 3, geo: 0 } },
    { scope: { kind: "segment", leaf: "1.2", segment: "ai" }, patch: {}, by: "children" },
  ];
  for (const [ci, c] of cases.entries()) {
    it(`case ${ci}: lens equals the plain answer minus the excluded rows`, () => {
      const plain = okr(resolve(ds, { scope: c.scope, state: st(ds, c.patch), by: c.by }));
      const lens = okr(resolve(ds, { scope: c.scope, state: st(ds, { ...c.patch, exclude: 10 }), by: c.by }));
      expect(lens.source).toBe(plain.source);
      const ex = lens.lens!;
      expect(ex.excluded).toBe(10);
      const exCap = ex.deals.reduce((a, d) => a + d.size, 0);
      expect(close(lens.total.cap, plain.total.cap - exCap, 1e-9)).toBe(true);
      expect(lens.total.n).toBe(plain.total.n - 10);
      // The excluded rows are the 10 largest in scope and period.
      const sizes = ex.deals.map((d) => d.size);
      expect([...sizes].sort((a, b) => b - a)).toEqual(sizes);
      // Per period: subtract each excluded deal from the period it falls in.
      plain.series.forEach((p, i) => {
        const sub = ex.deals.filter((d) => p.months.includes(d.m));
        expect(close(lens.series[i].cap, p.cap - sub.reduce((a, d) => a + d.size, 0), 1e-9)).toBe(true);
        expect(lens.series[i].n).toBe(p.n - sub.length);
      });
      // Per group, where there is a breakdown.
      if (plain.groups) {
        for (const g of lens.groups!) {
          const pg = plain.groups.find((x) => x.key === g.key)!;
          const diff = pg.total.cap - g.total.cap;
          expect(diff).toBeGreaterThanOrEqual(-1e-6);
        }
        const totalDiff = plain.groups.reduce((a, g) => a + g.total.cap, 0) - lens.groups!.reduce((a, g) => a + g.total.cap, 0);
        expect(close(totalDiff, exCap, 1e-9)).toBe(true);
      }
      // Excluded deals are not annotated.
      for (const a of lens.annotations) expect(ex.deals.includes(a.deal)).toBe(false);
    });
  }

  it("excludes what exists and says how many when fewer than N rows are in scope (tiny)", () => {
    const t = tiny();
    const r = okr(resolve(t, { scope: { kind: "leaf", leaf: "1.2" }, state: st(t, { exclude: 10 }) }));
    expect(r.lens!.excluded).toBe(3);
    expect(r.lens!.text).toMatch(/all 3 deals/);
    const plain = okr(resolve(t, { scope: { kind: "leaf", leaf: "1.2" }, state: st(t) }));
    expect(close(r.total.cap, plain.total.cap - 1350)).toBe(true);
  });

  it("is unavailable while rows load", () => {
    const t = tiny({ rows: false });
    expect(resolve(t, { scope: { kind: "all" }, state: st(t, { exclude: 10 }) }).status).toBe("unavailable");
    expect(resolve(t, { scope: { kind: "all" }, state: st(t) }).status).toBe("ok");
  });
});

describe("query resolution", () => {
  const ds = fixture();
  it("chooses pivot when one other dimension is used and rows otherwise", () => {
    const b1: Scope = { kind: "branch", branch: "1" };
    expect(okr(resolve(ds, { scope: b1, state: st(ds, { stage: 2 }) })).source).toBe("pivot");
    expect(okr(resolve(ds, { scope: b1, state: st(ds, { stage: 2 }), by: "stage" })).source).toBe("pivot");
    expect(okr(resolve(ds, { scope: b1, state: st(ds, { stage: 2 }), by: "geo" })).source).toBe("rows");
    expect(okr(resolve(ds, { scope: { kind: "all" }, state: st(ds, { stage: 2, geo: 1 }), by: "band" })).cube).toBe("tgs");
    expect(okr(resolve(ds, { scope: { kind: "all" }, state: st(ds, { stage: 2, geo: 1 }), by: "children" })).source).toBe("rows");
    expect(okr(resolve(ds, { scope: { kind: "segment", leaf: "1.2", segment: "ai" }, state: st(ds) })).source).toBe("rows");
  });

  it("explains what rows cannot answer", () => {
    const b1: Scope = { kind: "branch", branch: "1" };
    const below = resolve(ds, { scope: b1, state: st(ds, { stage: 2, geo: 0, band: 2 }) });
    expect(below.status).toBe("unavailable");
    if (below.status === "unavailable") expect(below.reason).toMatch(/\$5M to \$25M band/);
    const split = resolve(ds, { scope: b1, state: st(ds, { stage: 2, geo: 0 }), by: "band" });
    expect(split.status).toBe("unavailable");
    expect(resolve(ds, { scope: { kind: "leaf", leaf: "9.9" }, state: st(ds) }).status).toBe("unavailable");
  });

  it("rows coverage uses the nearest pivot-answerable superset", () => {
    const t = tiny();
    // Leaf 1.2 with stage and geo: supersets leaf+stage (it) and leaf+geo (ig); pick the smaller.
    const state = st(t, { stage: 3, geo: 0 });
    const r = okr(resolve(t, { scope: { kind: "leaf", leaf: "1.2" }, state }));
    expect(r.source).toBe("rows");
    const ls = cubeSum(t.cubes.it, (i) => t.cubes.it.leaf![i] === 1 && t.cubes.it.stage![i] === 3);
    const lg = cubeSum(t.cubes.ig, (i) => t.cubes.ig.leaf![i] === 1 && t.cubes.ig.geo![i] === 0);
    const want = Math.min(ls.cap, lg.cap);
    expect(r.coverage.superset!.total.cap).toBeCloseTo(want, 9);
    expect(r.coverage.share).toBeCloseTo((900 + 150) / want, 9);
    expect(r.coverage.label).toBe("$100M+ deals");
    expect(r.coverage.text).toMatch(/^\$100M\+ deals, \d+% of capital in Business & productivity software, /);
    const p = okr(resolve(t, { scope: { kind: "leaf", leaf: "1.2" }, state: st(t) }));
    expect(p.coverage).toMatchObject({ source: "pivot", label: "All deals" });
  });

  it("series carry v1's partial and preliminary flags", () => {
    const state = st(ds, { from: 2, to: ds.meta.months.length - 1 });
    const r = okr(resolve(ds, { scope: { kind: "all" }, state }));
    const v1 = periods(ds.meta, toFilters(state));
    expect(r.series.map((p) => [p.key, p.partial, p.preliminary])).toEqual(v1.map((p) => [p.key, p.partial, p.preliminary]));
    expect(r.series[0].partial).toBe(true);
    expect(r.series[r.series.length - 1].preliminary).toBe(true);
    expect(r.series[r.series.length - 1].partial).toBe(true);
  });

  it("annotates the largest deals in the periods they sit in", () => {
    const r = okr(resolve(ds, { scope: { kind: "leaf", leaf: "1.2" }, state: st(ds) }));
    expect(r.annotations).toHaveLength(3);
    for (const a of r.annotations) expect(r.series[a.periodIndex].months).toContain(a.deal.m);
    expect(r.annotations[0].deal.size).toBeGreaterThan(10000);
  });

  it("company scope: children are its deals; theme scope carries the overlap caveat", () => {
    const c = children(ds, { kind: "segment", leaf: "1.2", segment: "ai" })[0];
    const r = okr(resolve(ds, { scope: c.scope!, state: st(ds), by: "children" }));
    expect(r.groups!.every((g) => g.drill?.hash?.startsWith("deal-"))).toBe(true);
    const th = okr(resolve(ds, { scope: { kind: "theme", vertical: "SaaS" }, state: st(ds) }));
    expect(th.overlap?.overlapping).toBe(true);
    expect(th.source).toBe("rows");
  });
});
