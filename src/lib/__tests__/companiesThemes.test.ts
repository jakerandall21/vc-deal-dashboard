import { houseRuleViolations } from "../text";
import { fmtN as fmtNV2, monthLabel as monthLabelV2 } from "../v2";
import { describe, expect, it } from "vitest";
import { close, fixture, st, tiny } from "./helpers";
import { companiesCsv, companiesIn, companyDeals, companyProfile, csvCell, dealsCsv, dealsIn, topCompanies, topDeals } from "../companies";
import { themesOverview, themeResolve } from "../themes";
import { resolve } from "../resolve";
import { AI_VERTICAL } from "../dataset";
import type { Scope } from "../scope";

describe("companies and deals", () => {
  const ds = fixture();
  const seg: Scope = { kind: "segment", leaf: "1.2", segment: "ai" };

  it("companies in a scope add up to the scope's rows", () => {
    const r = companiesIn(ds, seg, st(ds));
    if (r.status !== "ok") throw new Error(r.reason);
    const rows = resolve(ds, { scope: seg, state: st(ds) });
    if (rows.status !== "ok") throw new Error(rows.reason);
    expect(close(r.items.reduce((a, c) => a + c.cap, 0), rows.total.cap, 1e-9)).toBe(true);
    expect(r.items.reduce((a, c) => a + c.rounds, 0)).toBe(rows.total.n);
    for (let i = 1; i < r.items.length; i++) expect(r.items[i - 1].cap).toBeGreaterThanOrEqual(r.items[i].cap);
    expect(r.coverage.source).toBe("rows");
    expect(r.items.every((c) => c.latest.deal.date === c.lastDate)).toBe(true);
  });

  it("top companies and deals respect period and filters", () => {
    const state = st(ds, { from: 72, stage: 3 });
    const td = topDeals(ds, { kind: "branch", branch: "1" }, state, 10);
    if (td.status !== "ok") throw new Error(td.reason);
    expect(td.items).toHaveLength(10);
    expect(td.items.every((v) => v.deal.m >= 72 && v.deal.stage === 3 && v.branchId === "1")).toBe(true);
    const sizes = td.items.map((v) => v.deal.size);
    expect([...sizes].sort((a, b) => b - a)).toEqual(sizes);
    const tc = topCompanies(ds, { kind: "all" }, state, 5);
    if (tc.status !== "ok") throw new Error(tc.reason);
    expect(tc.items).toHaveLength(5);
    expect(tc.count).toBeGreaterThan(5);
  });

  it("marks deals removed by the lens", () => {
    const r = dealsIn(ds, { kind: "all" }, st(ds, { exclude: 3 }), { limit: 5 });
    if (r.status !== "ok") throw new Error(r.reason);
    expect(r.items.map((v) => v.excludedByLens)).toEqual([true, true, true, false, false]);
  });

  it("is unavailable below the floor band and while rows load", () => {
    expect(dealsIn(ds, { kind: "all" }, st(ds, { band: 1 })).status).toBe("unavailable");
    expect(companiesIn(tiny({ rows: false }), { kind: "all" }, st(ds)).status).toBe("unavailable");
  });

  it("search matches company and investors", () => {
    const t = tiny();
    const r = dealsIn(t, { kind: "all" }, st(t), { query: "company c1" });
    if (r.status !== "ok") throw new Error(r.reason);
    expect(r.items.map((v) => v.deal.id)).toEqual(["d5", "d4"]);
    const byDate = dealsIn(t, { kind: "all" }, st(t), { sort: "date", ascending: true });
    if (byDate.status !== "ok") throw new Error(byDate.reason);
    expect(byDate.items[0].deal.id).toBe("d4");
  });

  it("company profile and rounds", () => {
    const t = tiny();
    const p = companyProfile(t, "c1")!;
    expect(p.rounds.map((r) => r.deal.id)).toEqual(["d4", "d5"]);
    expect(p.total).toEqual({ cap: 520, n: 2 });
    expect(p.segment).toBe("ai");
    expect(p.verticals).toContain(AI_VERTICAL);
    expect(p.investors[0]).toMatchObject({ name: "Lead Fund 01", rounds: 2, led: 2 });
    expect(p.branch).toEqual({ id: "1", name: "Software" });
    expect(p.coverage).toMatchObject({ source: "rows", label: "$100M+ deals", rows: { cap: 520, n: 2 } });
    expect(houseRuleViolations(p.coverage.text)).toEqual([]);
    expect(companyDeals(t, "c1").map((v) => v.anchor)).toEqual(["deal-d4", "deal-d5"]);
    expect(companyProfile(t, "nope")).toBeNull();
  });

  it("v2 re-exports the number and month formats", () => {
    expect(fmtNV2(12345)).toBe("12,345");
    expect(monthLabelV2("2024-03")).toMatch(/2024/);
  });

  it("CSV escapes quotes, commas and formula prefixes", () => {
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell(-3)).toBe("-3");
    expect(csvCell(null)).toBe("");
    const t = tiny();
    const d = dealsIn(t, { kind: "all" }, st(t));
    const c = companiesIn(t, { kind: "all" }, st(t));
    if (d.status !== "ok" || c.status !== "ok") throw new Error("unavailable");
    expect(dealsCsv(d.items).split("\n")).toHaveLength(7);
    expect(companiesCsv(c.items).split("\n")[0]).toMatch(/^Company,Raised in \$100M\+ rounds/);
  });
});

describe("themes", () => {
  const ds = fixture();
  it("per-vertical totals match a direct recomputation and carry the overlap flag", () => {
    const state = st(ds, { from: 60 });
    const r = themesOverview(ds, state);
    if (r.status !== "ok") throw new Error(r.reason);
    expect(r.overlap.overlapping).toBe(true);
    expect(r.overlap.text).toMatch(/overlap/);
    expect(r.sumOfThemes.n).toBeGreaterThan(r.rowsTotal.n);
    for (const t of r.themes) {
      const direct = ds.deals!.filter((d) => d.m >= 60 && (d.verticals ?? "").split(", ").includes(t.name));
      expect(t.total.n).toBe(direct.length);
      expect(close(t.total.cap, direct.reduce((a, d) => a + d.size, 0), 1e-9)).toBe(true);
      expect(close(t.series.reduce((a, p) => a + p.cap, 0), t.total.cap, 1e-9)).toBe(true);
    }
    const ai = r.themes.find((t) => t.name === AI_VERTICAL)!;
    const viaResolve = themeResolve(ds, ai.slug, state);
    if (viaResolve.status !== "ok") throw new Error(viaResolve.reason);
    expect(close(viaResolve.total.cap, ai.total.cap, 1e-9)).toBe(true);
    expect(viaResolve.overlap).not.toBeNull();
    expect(themeResolve(ds, "no-such-theme", state).status).toBe("unavailable");
  });
});
