import { describe, expect, it } from "vitest";
import { close, cubeSum, fixture, st, tiny } from "./helpers";
import {
  briefTakeaways,
  dataThrough,
  headline,
  takeawayAiShare,
  takeawayGeoMix,
  takeawayLargeDealShare,
  takeawayLargestBranch,
  takeawayLargestLeaf,
  takeawayT12m,
  takeawayTopDealsShare,
  type Takeaway,
} from "../takeaways";
import { houseRuleViolations } from "../text";
import { AI_VERTICAL } from "../dataset";
import type { Scope } from "../scope";

const ds = fixture();
const meta = ds.meta;
const last = meta.months.length - 1;
const tgs = ds.cubes.tgs;
const inRange = (m: number, a: number, b: number) => m >= a && m <= b;

function rules(t: { sentence: string; detail?: string }) {
  expect(houseRuleViolations(t.sentence)).toEqual([]);
  if (t.detail) expect(houseRuleViolations(t.detail)).toEqual([]);
  expect(t.sentence.endsWith(".")).toBe(true);
}

describe("brief takeaways match a direct recomputation", () => {
  const state = st(ds);

  it("trailing 12 months against the prior 12", () => {
    const t = takeawayT12m(ds, state)!;
    const cur = cubeSum(tgs, (i) => inRange(tgs.m[i], last - 11, last));
    const pri = cubeSum(tgs, (i) => inRange(tgs.m[i], last - 23, last - 12));
    expect(close(t.values.cap, cur.cap)).toBe(true);
    expect(t.values.n).toBe(cur.n);
    expect(close(t.values.priorCap, pri.cap)).toBe(true);
    expect(close(t.values.capChange, cur.cap / pri.cap - 1)).toBe(true);
    expect(close(t.values.nChange, cur.n / pri.n - 1)).toBe(true);
    expect(t.sentence).toContain(`${Math.round(Math.abs(cur.cap / pri.cap - 1) * 100)}%`);
    expect(t.detail).toMatch(/preliminary/);
    rules(t);
  });

  it("share of capital in $100M+ deals", () => {
    const t = takeawayLargeDealShare(ds, state)!;
    const all = cubeSum(tgs, () => true);
    const big = cubeSum(tgs, (i) => tgs.band![i] === 5);
    expect(close(t.values.capShare, big.cap / all.cap)).toBe(true);
    expect(close(t.values.nShare, big.n / all.n)).toBe(true);
    expect(t.sentence).toContain(`${Math.round((big.cap / all.cap) * 100)}%`);
    rules(t);
  });

  it("largest leaf and branch with change in share", () => {
    const it_ = ds.cubes.it;
    for (const [t, dim] of [
      [takeawayLargestLeaf(ds, state)!, "leaf"],
      [takeawayLargestBranch(ds, state)!, "branch"],
    ] as [Takeaway, "leaf" | "branch"][]) {
      const key = (i: number) => (dim === "leaf" ? meta.leaves[it_.leaf![i]].id : meta.leaves[it_.leaf![i]].branch);
      const tot = (a: number, b: number) => {
        const out = new Map<string, number>();
        let all = 0;
        for (let i = 0; i < it_.m.length; i++)
          if (inRange(it_.m[i], a, b)) {
            out.set(key(i), (out.get(key(i)) ?? 0) + it_.cap[i]);
            all += it_.cap[i];
          }
        return { out, all };
      };
      const cur = tot(last - 11, last);
      const pri = tot(last - 23, last - 12);
      const top = [...cur.out.entries()].sort((a, b) => b[1] - a[1])[0];
      const s1 = top[1] / cur.all;
      const s0 = (pri.out.get(top[0]) ?? 0) / pri.all;
      expect(close(t.values.share, s1)).toBe(true);
      expect(close(t.values.delta, s1 - s0)).toBe(true);
      expect(t.link.scope).toEqual(dim === "leaf" ? { kind: "leaf", leaf: top[0] } : { kind: "branch", branch: top[0] });
      rules(t);
    }
    expect(takeawayLargestLeaf(ds, state)!.sentence).toMatch(/^Business & productivity software was the largest industry leaf/);
  });

  it("AI-tagged share of $100M+ capital names its coverage", () => {
    const t = takeawayAiShare(ds, state)!;
    const rows = ds.deals!;
    const ai = rows.filter((d) => (d.verticals ?? "").split(", ").includes(AI_VERTICAL)).reduce((a, d) => a + d.size, 0);
    const all = rows.reduce((a, d) => a + d.size, 0);
    expect(close(t.values.share, ai / all)).toBe(true);
    expect(t.source).toBe("rows");
    expect(t.sentence).toMatch(/deals of \$100M or more/);
    expect(t.coverage.label).toBe("$100M+ deals");
    rules(t);
  });

  it("share of capital in the ten largest deals", () => {
    const t = takeawayTopDealsShare(ds, state)!;
    const top = [...ds.deals!].sort((a, b) => b.size - a.size).slice(0, 10);
    const all = cubeSum(tgs, () => true);
    expect(close(t.values.share, top.reduce((a, d) => a + d.size, 0) / all.cap)).toBe(true);
    expect(t.mixedSources).toBe(true);
    expect(t.sentence).toMatch(/^The 10 largest deals took/);
    rules(t);
  });

  it("geography mix change", () => {
    const t = takeawayGeoMix(ds, state)!;
    const ig = ds.cubes.ig;
    const shares = (a: number, b: number) => {
      const out = [0, 0, 0, 0];
      let all = 0;
      for (let i = 0; i < ig.m.length; i++)
        if (inRange(ig.m[i], a, b)) {
          out[ig.geo![i]] += ig.cap[i];
          all += ig.cap[i];
        }
      return out.map((x) => x / all);
    };
    const s1 = shares(last - 11, last);
    const s0 = shares(last - 23, last - 12);
    const deltas = s1.map((x, i) => x - s0[i]);
    const top = deltas.map((d, i) => [Math.abs(d), i]).sort((a, b) => b[0] - a[0])[0][1];
    expect(close(t.values.delta, deltas[top])).toBe(true);
    meta.geos.forEach((g, i) => expect(close(t.values[`share_${g.id}`], s1[i])).toBe(true));
    rules(t);
  });

  it("brief returns at most six, in order, all following the house rules", () => {
    const b = briefTakeaways(ds, state);
    expect(b.length).toBe(6);
    expect(b.map((t) => t.id)).toEqual(["t12m", "large-deal-share", "largest-leaf", "ai-share", "top-deals-share", "geo-mix"]);
    b.forEach(rules);
    expect(dataThrough(ds).text).toBe("Data through Nov 2026. Months from Sep 2026 are preliminary.");
  });
});

describe("takeaways omit what the data cannot support", () => {
  it("no prior 12 months", () => {
    const s = st(ds, { to: 20 });
    expect(takeawayT12m(ds, s)).toBeNull();
    expect(takeawayGeoMix(ds, s)).toBeNull();
    expect(takeawayLargestLeaf(ds, s)).toBeNull();
    expect(takeawayLargeDealShare(ds, s)).not.toBeNull();
  });

  it("filters that make a candidate meaningless", () => {
    expect(takeawayGeoMix(ds, st(ds, { geo: 0 }))).toBeNull();
    expect(takeawayLargeDealShare(ds, st(ds, { band: 5 }))).toBeNull();
    expect(takeawayAiShare(ds, st(ds, { band: 1 }))).toBeNull();
    expect(takeawayTopDealsShare(ds, st(ds, { band: 1 }))).toBeNull();
  });

  it("zero denominators (tiny: no rows in the period, no capital in the prior window)", () => {
    const t = tiny();
    expect(takeawayAiShare(t, st(t, { from: 0, to: 2 }))).toBeNull();
    expect(takeawayTopDealsShare(t, st(t, { from: 0, to: 2 }))).toBeNull();
    expect(takeawayT12m(t, st(t))).not.toBeNull();
    const noRows = tiny({ rows: false });
    expect(takeawayAiShare(noRows, st(noRows))).toBeNull();
    expect(takeawayTopDealsShare(noRows, st(noRows))).toBeNull();
  });

  it("fewer than ten rows says how many", () => {
    const t = tiny();
    const tk = takeawayTopDealsShare(t, st(t))!;
    expect(tk.values.count).toBe(6);
    expect(tk.sentence).toMatch(/^All 6 deals of \$100M or more took/);
  });
});

describe("explore headlines", () => {
  const scopes: Scope[] = [
    { kind: "all" },
    { kind: "branch", branch: "1" },
    { kind: "leaf", leaf: "1.2" },
    { kind: "segment", leaf: "1.2", segment: "ai" },
    { kind: "segment", leaf: "1.2", segment: "other" },
    { kind: "theme", vertical: "SaaS" },
  ];

  it("state their numbers, share of parent and follow the house rules", () => {
    for (const scope of scopes) {
      for (const state of [st(ds), st(ds, { from: last - 11 }), st(ds, { from: last - 11, exclude: 10, stage: 3 })]) {
        const h = headline(ds, scope, state);
        if (h.status !== "ok") throw new Error(h.reason);
        rules(h);
        if (h.source === "rows") expect(h.sentence).toMatch(/\$100M or more/);
        if (state.exclude) expect(h.sentence).toMatch(/^Excluding the 10 largest deals, /);
      }
    }
    const h = headline(ds, { kind: "leaf", leaf: "1.2" }, st(ds, { from: last - 11 }));
    if (h.status !== "ok") throw new Error(h.reason);
    const leaf = cubeSum(ds.cubes.it, (i) => ds.cubes.it.leaf![i] === 1 && inRange(ds.cubes.it.m[i], last - 11, last));
    const br = cubeSum(ds.cubes.it, (i) => ds.cubes.it.leaf![i] <= 3 && inRange(ds.cubes.it.m[i], last - 11, last));
    const prior = cubeSum(ds.cubes.it, (i) => ds.cubes.it.leaf![i] === 1 && inRange(ds.cubes.it.m[i], last - 23, last - 12));
    expect(close(h.stats.cap, leaf.cap)).toBe(true);
    expect(close(h.stats.shareOfParent!.cap!, leaf.cap / br.cap)).toBe(true);
    expect(close(h.stats.change!.cap!, leaf.cap / prior.cap - 1)).toBe(true);
    expect(h.sentence).toMatch(/^Business & productivity software drew \$[\d,.]+B across [\d,]+ deals from Dec 2025 to Nov 2026, \d+% of capital in Software, (up|down) \d+% on the prior 12 months\.$/);
  });

  it("omits the change when the prior period is before the data", () => {
    const h = headline(ds, { kind: "all" }, st(ds));
    if (h.status !== "ok") throw new Error(h.reason);
    expect(h.stats.change).toBeNull();
    expect(h.stats.shareOfParent).toBeNull();
    expect(h.sentence).not.toMatch(/prior/);
  });

  it("company headline", () => {
    const t = tiny();
    const h = headline(t, { kind: "company", companyId: "c1" }, st(t));
    if (h.status !== "ok") throw new Error(h.reason);
    expect(h.sentence).toBe("Company c1 raised $520M in 2 rounds of $100M or more from Jan 2019 to Dec 2020.");
  });
});
