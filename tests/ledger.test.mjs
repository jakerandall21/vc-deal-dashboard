import test from "node:test";
import assert from "node:assert/strict";
import {
  ledger,
  totalRows,
  sum,
  validateRows,
  rowScope,
  splitLeaf,
  balanced,
  partition,
  auditCubes,
  auditCoverage,
  prior,
  comparisonSeries,
} from "../work/atlas-test/ledger.js";
import { categoryTitle, fmtCap, fmtMillions } from "../work/atlas-test/format.js";
import { query, seriesByPeriod } from "../work/atlas-test/query.js";
import { marketMap, firstRecorded } from "../work/atlas-test/marketMap.js";
import { classify, tags } from "../work/atlas-test/classification.js";

const f = {
  from: 0,
  to: 1,
  gran: "quarter",
  measure: "cap",
  branch: null,
  leaf: null,
  stage: null,
  geo: null,
  band: null,
};
const software = { ...f, branch: "tech", leaf: "software" };
// Independent monthly cells, including multi-deal cells with no underlying records.
const cells = [
  // m,leaf,stage,geo,band,cap,n
  [0, 0, 0, 0, 1, 200, 1],
  [0, 0, 0, 1, 1, 150, 1],
  [0, 0, 0, 1, 0, 150, 3],
  [1, 0, 1, 0, 1, 100, 1],
  [1, 1, 1, 1, 1, 125, 1],
  [1, 1, 0, 1, 1, 125, 1],
  [1, 1, 0, 1, 0, 100, 2],
  [1, 2, 1, 0, 0, 50, 1],
].map(([m, leaf, stage, geo, band, cap, n]) => ({ m, leaf, stage, geo, band, cap, n }));
function fixture() {
  const meta = {
    months: ["2026-01", "2026-02"],
    dataEnd:"2026-02",
    preliminaryFrom: "2026-02",
    dealFloor: 100,
    cubeTotals: {},
    branches: [{ id: "tech", name: "Tech" }, { id: "health", name: "Health" }, { id: "U", name: "Other" }],
    leaves: [
      { id: "software", branch: "tech", name: "Business & productivity software" },
      { id: "other", branch: "health", name: "Diagnostics" },
      { id: "U", branch: "U", name: "Unclassified" },
    ],
    stages: [{ id: "early" }, { id: "late" }],
    geos: [{ id: "us" }, { id: "row" }],
    bands: [{ id: "low" }, { id: "ge100" }],
  };
  const cubes = {};
  for (const [key, dims] of Object.entries({
    it: ["leaf", "stage"],
    ig: ["leaf", "geo"],
    is: ["leaf", "band"],
    tgs: ["stage", "geo", "band"],
  })) {
    cubes[key] = {
      dims,
      ...Object.fromEntries(["m", "n", "cap", ...dims].map((d) => [d, cells.map((c) => c[d])])),
    };
  }
  const deals = cells
    .filter((c) => c.band === 1)
    .map(({ m, leaf, stage, geo, cap }, i) => ({
      id: "d" + i,
      date: meta.months[m] + "-11",
      m,
      leaf,
      stage,
      geo,
      size: cap,
      verticals: i < 2 ? "Workflow automation" : null,
      keywords: i === 0 ? "AI, carbon capture, CRM" : null,
    }));
  return { meta, cubes, deals };
}

test("all filter and breakdown combinations use a single legal cube and preserve selected dimensions", () => {
  const data = fixture();
  assert.deepEqual(auditCubes(data), []);
  for (const leaf of [null, "software", "other", "U"])
    for (const stage of [null, 0, 1])
      for (const geo of [null, 0, 1])
        for (const band of [null, 0, 1]) {
          const cut = { ...f, leaf, stage, geo, band };
          const dims = ["leaf", "stage", "geo", "band"];
          for (const by of [null, ...dims]) {
            const active = dims.filter((d) => d === by || cut[d] !== null);
            const res = query(data.cubes, data.meta, cut, by);
            if (active.includes("leaf") && active.length > 2) {
              assert.equal(res, null);
              continue;
            }
            const source = cells.filter((c) =>
              dims.every(
                (d) => cut[d] === null || cut[d] === (d === "leaf" ? data.meta.leaves[c.leaf].id : c[d]),
              ),
            );
            const expected = source.reduce((t, c) => ({ cap: t.cap + c.cap, n: t.n + c.n }), {
              cap: 0,
              n: 0,
            });
            assert.deepEqual(res.total, expected);
            if (by) assert.ok(balanced(partition(data, cut, by), ledger(data, cut)));
          }
        }
});
test("both measures balance, including unclassified, exact threshold, themes and unmatched records", () => {
  const data = fixture(),
    l = ledger(data, software);
  assert.deepEqual(l.global, { cap: 1000, n: 11 });
  assert.deepEqual(l.cur.total, { cap: 600, n: 6 });
  assert.deepEqual(l.eligible, { cap: 450, n: 3 });
  assert.deepEqual(l.low, { cap: 150, n: 3 });
  assert.deepEqual(l.issues, []);
  const parts = splitLeaf(data, software, l);
  assert.ok(balanced(parts, l));
  assert.deepEqual(parts.find((p) => p.id === "workflow").total, { cap: 350, n: 2 });
  assert.deepEqual(parts.find((p) => p.id === "untagged").total, { cap: 100, n: 1 });
  assert.deepEqual(
    tags(l.rows[0]).map((t) => t.id),
    ["ai", "climate"],
  );
  assert.equal(classify(l.rows[0]).id, "workflow");
  assert.equal(rowScope(l.rows, "climate", "workflow").length, 1);
  assert.equal(tags({ keywords: "retail, blockchainish" }).length, 0);
  assert.deepEqual(ledger(data, { ...software, band: 1 }).cur.total, l.eligible);
  assert.deepEqual(ledger(data, { ...software, band: 0 }).rows, []);
  assert.equal(ledger(data, { ...software, stage: 1 }).eligible, null);
  assert.equal(
    splitLeaf(data, { ...software, geo: 0 }, ledger(data, { ...software, geo: 0 })).at(-1).name,
    "Unverified Remainder",
  );
});
test("missing rows, duplicate IDs, invalid floor and stage gaps cannot inflate the residual", () => {
  const data = fixture();
  assert.throws(() => validateRows(data.meta, [data.deals[0], data.deals[0]]));
  assert.throws(() => validateRows(data.meta, [{ ...data.deals[0], size: 99 }]));
  data.deals[0].stage = null;
  validateRows(data.meta, data.deals);
  assert.equal(
    ledger(data, { ...f, stage: 0 }).rows.some((d) => d.id === "d0"),
    false,
  );
  data.deals.splice(2, 1);
  const l = ledger(data, software);
  assert.equal(l.issues.length, 1);
  assert.deepEqual(l.low, { cap: 150, n: 3 });
  assert.equal(splitLeaf(data, software, l), null);
  data.deals = null;
  assert.equal(splitLeaf(data, software, ledger(data, software)), null);
});
test("offsetting errors do not disappear at the grand total", () => {
  const data = fixture();
  data.cubes.it.cap[2] += 10;
  data.cubes.it.cap[4] -= 10;
  assert.ok(auditCubes(data).length);
  const mismatch = fixture();
  mismatch.deals[0].size += 5;
  mismatch.deals[2].size -= 5;
  assert.equal(ledger(mismatch, software).issues.length, 2);
});
test("partial periods use only selected months and expose preliminary data", () => {
  const l = ledger(fixture(), { ...f, from: 1 });
  assert.deepEqual(l.series[0].p.months, [1]);
  assert.equal(l.series[0].p.partial, true);
  assert.equal(l.series[0].p.preliminary, true);
  assert.equal(prior(f), null);
  assert.deepEqual(prior({ ...f, from: 1 }), { ...f, to: 0 });
});

test("run totals, dimension bounds and monthly leaf shifts are checked separately", () => {
  const data = fixture();
  data.meta.cubeTotals.it = { cap: 1000, n: 10 };
  assert.match(auditCubes(data)[0], /differs from run total/);
  data.meta.cubeTotals.it.n = 11;
  data.cubes.ig.leaf[0] = 1;
  assert.ok(auditCubes(data).some((issue) => issue.includes("leaf 2026-01")));
  data.cubes.ig.geo[0] = 99;
  assert.throws(() => auditCubes(data), /Invalid cube cell/);
});

test("each period preserves its independent floor total with fractional deal sizes", () => {
  const data = fixture();
  for (const cube of Object.values(data.cubes)) cube.cap[0] += 0.123456;
  data.deals[0].size += 0.123456;
  const scope = { ...software, gran: "month" };
  const l = ledger(data, scope);
  assert.deepEqual(l.issues, []);
  const parts = splitLeaf(data, scope, l);
  assert.ok(balanced(parts, l));
  assert.deepEqual(
    parts.at(-1).trend.map((t) => +t.cap.toFixed(6)),
    [150, 0],
  );
  data.deals[0].size -= 0.000001;
  assert.equal(ledger(data, scope).issues.length, 1);
});

test("snapshot audit catches offsetting transfers and unmapped stages outside an active filter", () => {
  const data = fixture();
  assert.deepEqual(auditCoverage(data), { issues: [], gaps: [] });
  data.deals[2].leaf = 1;
  assert.equal(auditCoverage(data).issues.length, 2);
  assert.deepEqual(ledger(data, f).issues, []);
  data.deals[2].leaf = 0;
  data.deals[0].stage = null;
  const { issues, gaps } = auditCoverage(data);
  assert.deepEqual(issues, []);
  assert.deepEqual(gaps, [{ m: 0, geo: 0, stage: 0, difference: { n: 1, cap: 200 } }]);
  const stage = ledger(data, { ...f, stage: 0 }, gaps);
  assert.deepEqual(stage.issues, []);
  assert.deepEqual(sum([stage.recorded, stage.stageGap]), stage.eligible);
  assert.equal(
    stage.rows.some((d) => d.id === "d0"),
    false,
  );
  assert.equal(data.deals[0].stage, null);
  for (const cut of [
    {},
    { stage: 1 },
    { stage: 0, geo: 1 },
    { stage: 0, band: 0 },
    { stage: 0, from: 1 },
    { stage: 0, ...software },
  ])
    assert.equal(ledger(data, { ...f, ...cut }, gaps).stageGap.n, 0);
  data.deals[0].geo = 1;
  assert.equal(auditCoverage(data).issues.length, 2);
  assert.ok(auditCoverage(data).issues.some((s) => s.includes("No mapped stage")));
  data.meta.leaves[0].branch = "unknown";
  assert.throws(() => auditCubes(data), /industry tree/);
});

test("stage offsets require matching month, amount, count, geography and balanced leaves", () => {
  for (const change of [
    (d) => d.deals[0].m++,
    (d) => d.deals[0].leaf++,
    (d) => d.deals[0].geo++,
    (d) => (d.cubes.tgs.cap[0] += 0.00000001),
    (d) => d.cubes.tgs.n[0]++,
    (d) => (d.deals[0].stage = 1),
    (d) => {
      d.cubes.tgs.stage[1] = 1;
      d.cubes.tgs.geo[1] = 0;
    },
  ]) {
    const data = fixture();
    data.deals[0].stage = null;
    change(data);
    assert.deepEqual(auditCoverage(data).gaps, []);
    assert.ok(auditCoverage(data).issues.length);
  }
});
test("long windows sum in cents and still flag a one-cent difference", () => {
  const lots = Array.from({ length: 20000 }, () => ({ cap: 201.01, n: 1 }));
  assert.deepEqual(sum(lots), { cap: 4020200, n: 20000 });
  const data = fixture();
  data.deals[0].size += 1e-8;
  assert.equal(ledger(data, f).issues.length, 1);
  assert.equal(auditCoverage(data).issues.length, 2);
  assert.throws(() => sum([{ cap: 0.000000005, n: 1 }]), /cents/);
});

import {
  project,
  scenarioChecks,
  exclusions,
  lenses,
  concentration,
  movement,
  auditProjection,
} from "../work/atlas-test/surface.js";
import { unknownStage, minus } from "../work/atlas-test/ledger.js";

test("each exclusion preserves monthly totals and legal partitions across all filter combinations", () => {
  const original = fixture();
  const snapshot = structuredClone(original);
  for (const lens of Object.keys(lenses)) {
    const data = project(original, f, lens);
    for (const leaf of [null, "software", "other", "U"])
      for (const stage of [null, 0, 1])
        for (const geo of [null, 0, 1])
          for (const band of [null, 0, 1]) {
            const cut = { ...f, leaf, stage, geo, band };
            if (!query(data.cubes, data.meta, cut, null)) continue;
            const book = ledger(data, cut);
            assert.deepEqual(auditProjection(book), []);
            assert.deepEqual(book.low, ledger(original, cut).low);
            for (const dim of ["leaf", "geo", "stage", "band"]) {
              const parts = partition(data, cut, dim);
              if (parts) assert.ok(balanced(parts, book));
            }
            if (leaf) assert.ok(balanced(splitLeaf(data, cut, book), book));
          }
  }
  assert.deepEqual(original, snapshot);
  const under = ledger(project(original, f, "m100"), f);
  assert.deepEqual(under.cur.total, { n: 6, cap: 300 });
  assert.deepEqual(under.rows, []);
  assert.deepEqual(under.removed, { n: 5, cap: 700 });
  under.cur.total.cap += 1e-8;
  assert.ok(auditProjection(under).length);
});
test("global ranking is independent of drill path, deterministic on ties and separate per window", () => {
  const source = fixture();
  const cut = { ...software, from: 1 };
  const ds = Array.from({ length: 120 }, (_, i) => ({
    ...source.deals[0],
    id: String(i).padStart(3, "0"),
    m: i % 2,
    size: i < 3 ? [500, 1000, 499.99][i] : 100,
    leaf: i === 1 ? 1 : 0,
  }));
  const data = project({ ...source, deals: ds }, cut, "top10");
  assert.equal(data.removed.length, 20);
  assert.deepEqual(
    data.removed.slice(0, 3).map((d) => d.id),
    ["001", "003", "005"],
  );
  assert.equal(data.removed[10].id, "000");
  assert.equal(exclusions(ds, f, "top50").length, 50);
  assert.equal(exclusions(ds, f, "m500").length, 2);
  assert.equal(exclusions(ds, f, "b1").length, 1);
  assert.deepEqual(exclusions(ds.toReversed(), f, "top10"), exclusions(ds, f, "top10"));
});
test("unmapped exclusions never create a synthetic stage", () => {
  const data = fixture();
  data.deals[0].stage = null;
  const adjusted = project(data, f, "m100");
  assert.equal(unknownStage(adjusted, f), true);
  assert.equal(partition(adjusted, f, "stage"), null);
  assert.throws(() => ledger(adjusted, { ...f, stage: 0 }), /unmapped/);
  assert.deepEqual(auditProjection(ledger(adjusted, f)), []);
  assert.equal(data.deals[0].stage, null);
});
test("ranked capital stops at the recorded floor, groups IDs and keeps missing IDs separate", () => {
  const data = fixture();
  data.deals[1].companyId = data.deals[2].companyId = "shared";
  const book = ledger(data, f);
  const rounds = concentration(book, false),
    companies = concentration(book, true);
  assert.equal(rounds.length, 5);
  assert.equal(companies.length, 4);
  assert.equal(companies[0].cap, 250);
  assert.equal(companies[0].n, 2);
  assert.equal(rounds[0].cap, 200);
  for (const xs of [companies, rounds]) {
    assert.deepEqual(xs.at(-1).cumulative, book.recorded);
    assert.equal(xs.at(-1).cumulative.cap / book.cur.total.cap, 0.7);
  }
});
test("category movement totals bridge comparison periods, including entries and the software residual", () => {
  const data = fixture();
  assert.deepEqual(prior({ ...f, from: 5, to: 7, compareFrom: 0 }), { ...f, from: 0, to: 2, compareFrom: 0 });
  for (const base of [f, software]) {
    const now = { ...base, from: 1 },
      old = prior(now);
    const l = ledger(data, now),
      p = ledger(data, old);
    const items = movement(data, now, l, p);
    assert.deepEqual(sum(items.map((d) => d.delta)), minus(l.cur.total, p.cur.total));
    assert.ok(items.some((d) => d.x === null && d.y === null));
    if (base === software) assert.equal(items.find((d) => d.residual).was.n, 3);
    else assert.equal(items.find((d) => d.id === "tech").y, -0.8);
  }
});
test("ordered software classification uses explicit evidence and reversible review", () => {
  const d = { verticals: "SaaS", keywords: "cybersecurity", desc: "A developer of large language models." };
  assert.deepEqual(classify(d), {
    id: "security",
    source: "Keyword",
    term: "cybersecurity",
  });
  assert.equal(classify({ ...d, reviewedSegment: "vertical" }).id, "vertical");
  assert.equal(classify({ desc: "Uses large language models to automate payroll" }).id, "workforce");
  assert.equal(classify({ spaces: "GPU cloud" }).id, "compute");
  assert.equal(classify({ verticals: "AI" }).id, "untagged");
  assert.equal(classify({ keywords: "cybersecurity and data infrastructure" }).id, "review");
});

test("Methods rebuilds every scenario for both windows and flags missing records", () => {
  const data = fixture(),
    cut = { ...f, from: 1 };
  const report = scenarioChecks(data, cut);
  assert.equal(report.length, Object.keys(lenses).length * 2);
  assert.ok(report.every((r) => !r.issues.length));
  data.deals.pop();
  assert.ok(scenarioChecks(data, cut).some((r) => r.issues.length));
});

test("partial quarters compare the same month offsets, including empty months", () => {
  const meta = {
    months: Array.from({ length: 12 }, (_, i) => "2025-" + String(i + 1).padStart(2, "0")),
    preliminaryFrom: "2025-11",
  };
  const current = { ...f, from: 7, to: 10, compareFrom: 0 };
  const series = seriesByPeriod(meta, current, new Map());
  const byKey = new Map([
    [0, { cap: 0.1, n: 1 }],
    [1, { cap: 0.2, n: 1 }],
    [3, { cap: 50, n: 3 }],
  ]);
  const compared = comparisonSeries(current, series, { cur: { byKey } });
  assert.deepEqual(compared, [
    { from: 0, to: 1, v: { cap: 0.3, n: 2 } },
    { from: 2, to: 3, v: { cap: 50, n: 3 } },
  ]);
  assert.deepEqual(sum(compared.map((d) => d.v)), sum(byKey.values()));
  assert.deepEqual(comparisonSeries(current, series, null), []);
});

test("category titles preserve VC terms and audit cells preserve precision", () => {
  assert.equal(categoryTitle("Business & productivity software"), "Business & Productivity Software");
  assert.equal(categoryTitle("Pre-seed and B2B SaaS"), "Pre-Seed and B2B SaaS");
  assert.equal(fmtMillions(123456.123456789), "123,456.123456789");
  assert.equal(fmtCap(1575), "$1.58B");
  assert.equal(fmtCap(-1575), "−$1.58B");
  assert.equal(fmtCap(1574.99999999), "$1.57B");
  assert.equal(fmtCap(1.005), "$1.01M");
});
import {
  benchmark,
  bridge,
  companies,
  investorIndex,
  parties,
  saveView,
  viewPath,
} from "../work/atlas-test/research.js";
import { summarize, versions } from "../scripts/snapshots.mjs";

test("waterfall closes in cents and counts across exclusions and drill levels", () => {
  const original = fixture();
  for (const lens of Object.keys(lenses))
    for (const scope of [f, software, { ...f, branch: "tech" }, { ...software, geo: 0 }]) {
      const cut = { ...scope, from: 1 },
        data = project(original, cut, lens);
      const now = ledger(data, cut),
        old = ledger(data, prior(cut));
      const items = movement(data, cut, now, old);
      for (const m of ["cap", "n"]) {
        const steps = bridge(items, old.cur.total, now.cur.total, m);
        assert.equal(steps.at(-1)?.to ?? old.cur.total[m], now.cur.total[m]);
        assert.throws(() => bridge(items, old.cur.total, { ...now.cur.total, n: 999 }, m));
      }
    }
});
import { rollingSeries, position, attribution, rollForward, companyChanges } from "../work/atlas-test/rolling.js";
import {capitalIndex,quality} from "../work/atlas-test/capital.js";

test("historical windows reconstruct each global exclusion with the active scope", () => {
  const source = fixture();
  for (const lens of Object.keys(lenses))
    for (const scope of [f, software, { ...f, stage: 1 }, { ...f, band: 0 }]) {
      const cut = { ...scope, from: 1 };
      const data = project(source, cut, lens);
      const {points:windows} = rollingSeries(data, cut, lens,[]);
      assert.equal(windows.length, 2);
      assert.deepEqual(windows[0].total, ledger(data, prior(cut)).cur.total);
      assert.deepEqual(windows[1].total, ledger(data,cut).cur.total);
      assert.equal(windows[0].to, 0);
    }
  assert.equal(benchmark(12, []), null);
  assert.deepEqual(benchmark(10, [12, 10, 10, 8]), { low: 8, high: 12, median: 10, percentile: 50 });
  assert.equal(benchmark(1, [0, 1, 4, 6]).median, 2.5);
});
test("investor groups deduplicate co-leads, skip non-names and preserve suffixes", () => {
  const [one, two] = fixture().deals;
  const ranked = investorIndex([
    { ...one, leads: "A; A; B", investors: "B, C, A" },
    { ...two, leads: null, investors: "B|C" },
  ]);
  assert.equal(ranked.get("A").leads.length, 1);
  assert.equal(ranked.get("B").rounds.length, 2);
  assert.equal(ranked.get("B").leads.length, 1);
  assert.equal(ranked.get("C").leads.length, 0);
  assert.deepEqual(parties("Alpha, Inc., Beta, Undisclosed"), ["Alpha, Inc.", "Beta"]);
});
test("same-name companies require an ID match, missing IDs stay separate", () => {
  const ds = fixture().deals.map((d, i) => ({ ...d, company: "Same", companyId: i < 2 ? "a" : "" }));
  const grouped = companies(ds);
  assert.equal(grouped.length, ds.length - 1);
  assert.deepEqual(grouped.find((d) => d.id === "company/a").total, totalRows(ds.slice(0, 2)));
  assert.deepEqual(sum(grouped.map((d) => d.total)), totalRows(ds));
});
test("rolling saved periods follow the new snapshot and preserve the comparison lag", () => {
  const meta = { months: ["2025-01", "2025-02", "2025-03", "2025-04"] };
  const later = { months: [...meta.months, "2025-05"] };
  const cut = { ...f, from: 2, to: 3, compareFrom: 0 };
  const path = (rolling) =>
    new URL(
      viewPath(saveView("Test", "v=deals&theme=ai&compare=2025-01&deal=a", meta, cut, rolling), later),
      "https://example.test",
    ).searchParams;
  assert.equal(path(true).get("from"), "2025-04");
  assert.equal(path(true).get("compare"), "2025-02");
  assert.equal(path(true).get("theme"), "ai");
  assert.equal(path(true).get("deal"), null);
  assert.equal(path(false).get("to"), "2025-04");
  assert.equal(path(false).get("deal"), "a");
});
test("monthly releases retain totals and detect backfilled IDs only from complete snapshots", () => {
  const before = fixture();
  Object.assign(before.meta, { runId: "r1", pulledOn: "2026-03-01", checks: [] });
  const current = structuredClone(before);
  current.meta.runId = "r2";
  current.meta.pulledOn = "2026-04-01";
  current.deals[0].id = "new";
  const archive = versions(current, before, null);
  assert.equal(archive.runs.length, 2);
  assert.deepEqual(archive.added, ["new"]);
  assert.deepEqual(versions(current, current, archive), archive);
  assert.deepEqual(sum(archive.runs[0].monthly), ledger(before, f).global);
  assert.throws(() => versions(current, before, archive));
  before.cubes.it.cap[0] += 0.01;
  assert.throws(() => summarize(before), /disagree/);
  current.deals.pop();
  assert.throws(() => summarize(current), /Incomplete/);
});

import { breadth, quadrant, study, subIndustries, vary, trail } from "../work/atlas-test/intelligence.js";

test("breadth benchmarks always start from source, including an already excluded input", () => {
  const original = fixture();
  const adjusted = project(original, f, "top10");
  const results = breadth(adjusted, f, "top10", []);
  const base = results.get("all").current;
  assert.deepEqual(base.cur.total, { cap: 1000, n: 11 });
  for (const id of ["top10", "top50", "m100"]) {
    const book = results.get(id).current;
    assert.deepEqual(book.cur.total, { cap: 300, n: 6 });
    assert.deepEqual(book.cur.total, base.low);
    assert.deepEqual(sum([book.cur.total, book.removedHere]), base.cur.total);
    assert.deepEqual(
      book.series.map((x) => x.v.cap),
      [150, 150],
    );
  }
});

test("independent comparisons preserve other filters and reject unsupported or stale links", () => {
  const { meta } = fixture();
  const cut = { ...software, geo: 0 };
  assert.deepEqual(vary(meta, cut, "top10", "geo", "row"), { f: { ...cut, geo: 1 }, lens: "top10" });
  assert.equal(vary(meta, cut, "all", "stage", "early"), null);
  assert.equal(vary(meta, cut, "all", "band", "low"), null);
  assert.equal(vary(meta, f, "all", "geo", "missing"), null);
  assert.equal(vary(meta, f, "all", "lens", "fake"), null);
  assert.equal(vary(meta, f, "all", "period", "2026-02"), null);
  assert.equal(vary(meta, f, "all", "industry", "l/other").f.branch, "health");
  assert.equal(vary(meta, cut, "all", "industry", "*").f.geo, 0);
  assert.equal(vary(meta, { ...f, to: 0 }, "all", "period", "2026-02").f.to, 1);
  assert.equal(vary(meta, cut, "all", "lens", "top50").lens, "top50");
  assert.match(breadth(fixture(), cut, "all", []).get("m100").error, /size cube/);
});

test("matrix keeps zero-base categories in totals and separates flat axes", () => {
  const data = fixture(),
    cut = { ...f, from: 1, gran: "month" };
  const { current, previous } = study(data, cut, "all", []);
  const points = subIndustries(data, cut, current, previous);
  assert.deepEqual(sum(points.map((d) => d.now)), current.cur.total);
  assert.deepEqual(sum(points.map((d) => d.was)), previous.cur.total);
  assert.deepEqual(
    points.map((d) => quadrant(d.x, d.y)),
    ["Contraction", "No Prior Base", "No Prior Base"],
  );
  assert.equal(quadrant(-0.25, 0.2), "Concentration");
  assert.equal(quadrant(0.05, 0.1), "Expansion");
  assert.equal(quadrant(0.5, -0.2), "Smaller Rounds");
  assert.equal(quadrant(0, 0.1), "On Axis");
  assert.equal(subIndustries(data, { ...cut, geo: 0, stage: 0 }, current, previous), null);
});

test("unknown stage suppresses affected exclusions without suppressing valid cube totals", () => {
  const data = fixture();
  data.deals[0].stage = null;
  const gaps = auditCoverage(data).gaps;
  const cut = { ...f, stage: 0 };
  assert.equal(study(data, cut, "all", gaps).current.stageGap.n, 1);
  assert.match(study(data, cut, "top10", gaps).error, /no mapped stage/);
  assert.equal(study(data, f, "top10", gaps).current.cur.total.n, 6);
});

test("trail shifts both periods by the same offset and re-ranks each window", () => {
  const data = fixture();
  data.meta.months.push("2026-03", "2026-04", "2026-05");
  const history = trail(data, { ...f, from: 4, to: 4, compareFrom: 2 }, "top10", [], true);
  assert.deepEqual(
    history.map((x) => x.end),
    [2, 3],
  );
  assert.deepEqual(
    history[0].items.map((x) => x.was),
    [{ cap: 150, n: 3 }],
  );
  assert.deepEqual(sum(history[1].items.map((x) => x.was)), { cap: 150, n: 3 });
});

test("invalid source rows with offsetting values withhold the comparison", () => {
  const data = fixture();
  data.deals[0].size += 1;
  data.deals.at(-1).size -= 1;
  assert.match(study(data, f, "all", []).error, /does not reconcile/);
});

import { themes, segmentEvidence, tagEvidence } from "../work/atlas-test/classification.js";
import {
  activity,
  network,
  peers,
  repeated,
  shared,
  signals,
  themeBook,
  softwareEvidence,
  roleRows,
  mix,
} from "../work/atlas-test/signals.js";
import { verify, verifyMarketHistory } from "../scripts/verify-release.mjs";

test("each software round has one evidence tier, with reversible decisions and preserved rule hits", () => {
  const data = fixture();
  const [mixed, strong, limited] = data.deals;
  const inferred = { ...limited, desc: "A cloud security platform" };
  const manual = { ...mixed, reviewedSegment: "sales" };
  assert.equal(segmentEvidence(inferred).decision.source, "Description");
  assert.equal(segmentEvidence(manual).decision.id, "sales");
  assert.equal(segmentEvidence(mixed).decision.id, "workflow");
  assert.deepEqual(segmentEvidence(manual).matches, segmentEvidence(mixed).matches);
  assert.equal(segmentEvidence({ ...mixed, reviewedSegment: "retired" }).strength, "Mixed");
  const rows = [strong, inferred, mixed, limited, manual];
  const evidence = softwareEvidence(rows);
  assert.deepEqual(
    evidence.map((x) => x.records),
    rows.map((d) => [d]),
  );
  assert.deepEqual(sum(evidence), totalRows(rows));
  data.deals[0] = manual;
  const book = ledger(data, software);
  assert.ok(balanced(splitLeaf(data, software, book), book));
  assert.deepEqual(book.cur.total, { cap: 600, n: 6 });
});

test("theme comparisons exclude missing metadata, keep overlaps and add to selected capital and count", () => {
  const data = fixture();
  data.deals[2].keywords = "N/A; Undisclosed; Unknown";
  data.deals[2].desc = "AI";
  const book = ledger(data, f);
  const ai = themeBook(book, "ai");
  assert.equal(ai.valid, true);
  assert.deepEqual(
    [ai.matched, ai.untagged, ai.unknown, ai.residual],
    [
      { cap: 200, n: 1 },
      { cap: 150, n: 1 },
      { cap: 350, n: 3 },
      { cap: 300, n: 6 },
    ],
  );
  assert.equal(tagEvidence(ai.known[0])[0].source, "Keyword");
  assert.deepEqual(ai.overlap.find((t) => t.id === "climate").shared, ai.matched);
  assert.deepEqual(themeBook(book, "climate").overlap[0].shared, ai.matched);
  assert.equal(themeBook({ ...book, series: [] }, "ai").valid, false);
  assert.equal(themeBook(book, "invalid").valid, false);
});

test("all theme partitions reconcile for every exclusion, granularity and legal software cut", () => {
  const input = fixture();
  for (const lens of Object.keys(lenses))
    for (const cut of [
      f,
      software,
      { ...software, geo: 0 },
      { ...software, stage: 1 },
      { ...software, band: 1 },
      { ...f, geo: 1, stage: 0, band: 1 },
    ])
      for (const gran of ["month", "quarter", "year"]) {
        const scope = { ...cut, gran };
        const book = ledger(project(input, scope, lens), scope);
        for (const t of themes) {
          const x = themeBook(book, t.id);
          assert.ok(x.valid);
          assert.deepEqual(sum([x.matched, x.untagged, x.unknown, x.residual]), book.cur.total);
        }
      }
});

test("co-occurring signals count each round once and compare with the same prior cohort", () => {
  const rows = fixture()
    .deals.slice(0, 2)
    .map((d) => ({ ...d, keywords: "AI; Workflow Automation; SaaS" }));
  const result = signals(rows, rows.slice(0, 1), "ai");
  assert.deepEqual(
    result.map((x) => [x.name, x.n, x.delta]),
    [["workflow automation", 2, 1]],
  );
  assert.equal(signals(rows, null, "ai")[0].old, null);
});

test("network edges count distinct rounds, co-leads use both roles, repeat backing requires an ID", () => {
  const input = fixture();
  const rows = input.deals.map((d, i) => ({
    ...d,
    company: "Same",
    companyId: i < 2 ? "known" : null,
    leads: i === 0 ? "A; B" : "A",
    investors: "A; B; B; C",
  }));
  const index = investorIndex(rows);
  assert.equal(roleRows(rows, "B").length, 5);
  assert.equal(roleRows(rows, "B", true).length, 1);
  assert.equal(shared(index.get("A").leads, index.get("B").leads).length, 1);
  assert.deepEqual(
    network(index, "A", true).map((x) => x.name),
    ["A", "B"],
  );
  assert.deepEqual(
    network(index, "A", false).map((x) => x.name),
    ["A", "B", "C"],
  );
  assert.deepEqual(
    repeated(rows).map((x) => x.total),
    [{ cap: 350, n: 2 }],
  );
  assert.deepEqual(activity({ ...input, deals: rows }, f, "all", "ai", null, "B", true)[0].totals, {
    cap: 200,
    n: 1,
  });
  assert.deepEqual(activity({ ...input, deals: rows }, f, "m100", null, null, "B", false)[0].totals, {
    cap: 0,
    n: 0,
  });
});

test("peer similarity compares three distributions independently of shared rounds and keeps unmapped stages", () => {
  const { meta, deals } = fixture();
  const rows = deals.map((d, i) => ({
    ...d,
    stage: i === 0 ? null : d.stage,
    leads: "A",
    investors: i < 2 ? "Tiny" : null,
  }));
  const clone = rows.map((d) => ({ ...d, id: "x" + d.id, leads: "B", investors: null }));
  const index = investorIndex([...rows, ...clone]);
  const ranked = peers(meta, index, "A", false);
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].common, 0);
  assert.ok(Math.abs(ranked[0].score - 1) < 1e-9);
  assert.deepEqual(peers(meta, index, "Tiny", false), []);
  assert.equal(mix(meta, rows, "stage").find((x) => x.name === "Unmapped").n, 1);
  for (const axis of ["industry", "geo", "stage"])
    assert.deepEqual(sum(mix(meta, rows, axis)), totalRows(rows));
});

test("preview checks exercise the release and fail on a changed source amount", () => {
  const input = fixture();
  input.meta.checks = [{ status: "pass" }];
  const report = verify(input, "work/atlas-test");
  assert.equal(report.themeChecks, themes.length * (report.defaultScenarios + report.historyScenarios));
  // Five cuts × seven exclusion choices × two months. Four cuts have company coverage.
  assert.deepEqual(report.history, { scenarios: 35, months: 70, companyMonths: 56, windows: 35, withheld: 0 });
  // Seven windows × four cohorts and seven maps × two measures × three leaves.
  assert.deepEqual(report.map, { windows: 7, cohorts: 28, areas: 42, refused: 3 });
  input.deals[0].size++;
  assert.throws(() => verify(input, "work/atlas-test"));
});

test("stage differences never enter a verified low band or disappear from the theme series", () => {
  const data = fixture();
  data.deals[0].stage = null;
  data.meta.checks = [{ status: "pass" }];
  const { gaps } = auditCoverage(data);
  for (const band of [null, 1])
    for (const gran of ["month", "quarter", "year"]) {
      const l = ledger(data, { ...f, stage: 0, band, gran }, gaps);
      const x = themeBook(l, "ai");
      assert.ok(x.valid);
      assert.deepEqual(x.stageGap, { n: 1, cap: 200 });
      assert.deepEqual(x.residual, band === null ? { n: 5, cap: 250 } : { n: 0, cap: 0 });
      assert.deepEqual(sum(x.series.map((v) => v.offset)), x.stageGap);
      assert.deepEqual(sum(x.series.map((v) => v.gap)), l.low);
      assert.equal(themeBook({ ...l, stageOffsets: new Map() }, "ai").valid, false);
    }
  assert.equal(verify(data, "work/atlas-test").stageChecks, 16);
});

test("preview rejects empty checks and stage or geography swaps that preserve the other margins", () => {
  const input = fixture();
  input.meta.checks = [];
  assert.throws(() => verify(input, "work/atlas-test"), /source check/);
  for (const axis of ["stage", "geo"]) {
    const data = fixture();
    data.meta.checks = [{ status: "pass" }];
    // Give two equal-sized rounds different leaves in all three industry cubes.
    data.deals[3].leaf = 0;
    for (const cube of ["it", "ig", "is"]) data.cubes[cube].leaf[4] = 0;
    if (axis === "geo") {
      data.deals[4].geo = 0;
      data.cubes.ig.geo[5] = data.cubes.tgs.geo[5] = 0;
      data.deals[4].stage = 1;
      data.cubes.it.stage[5] = data.cubes.tgs.stage[5] = 1;
    }
    assert.deepEqual(auditCubes(data), []);
    assert.deepEqual(auditCoverage(data).issues, []);
    const [a, b] = data.deals.slice(3);
    [a[axis], b[axis]] = [b[axis], a[axis]];
    assert.match(auditCoverage(data).issues.join(" "), /Impossible remainder/);
    assert.throws(() => verify(data, "work/atlas-test"), /Source mismatch/);
  }
});

import { investorHistory, mixDimensions } from "../work/atlas-test/signals.js";

test("specific product evidence outranks generic software and ambiguous ties stay reviewable", () => {
  const cloud = segmentEvidence({ verticals: "Cloud Management", keywords: "Enterprise software" });
  assert.equal(cloud.decision.id, "cloud");
  assert.equal(cloud.previous, "enterprise");
  assert.equal(classify({ keywords: "E-commerce platform, enterprise software" }).id, "commerce");
  assert.equal(
    classify({ verticals: "Developer tools", desc: "Manages payments and fraud detection" }).id,
    "developers",
  );
  const d = { keywords: "workflow automation, CRM" };
  assert.equal(classify(d).id, "review");
  assert.equal(classify({ ...d, reviewedSegment: "sales" }).id, "sales");
  const input = fixture();
  input.deals[0] = { ...input.deals[0], verticals: null, ...d };
  const l = ledger(input, software);
  const parts = splitLeaf(input, software, l);
  assert.ok(balanced(parts, l));
  assert.deepEqual(parts.find((x) => x.id === "review").total, totalRows(rowScope(l.rows, null, "review")));
});

test("investment mix removes fixed dimensions and suppresses identical constant distributions", () => {
  const { meta, deals } = fixture();
  const rows = deals.slice(0, 3).map((d) => ({ ...d, investors: "A; B", stage: 0, geo: 0 }));
  assert.deepEqual(peers(meta, investorIndex(rows), "A", false), []);
  rows[1].geo = 1;
  assert.deepEqual(
    mixDimensions(meta, rows)
      .filter((x) => x.variable)
      .map((x) => x.name),
    ["Geography"],
  );
  const other = rows.map((d) => ({ ...d, id: "other" + d.id, investors: "C", geo: 1 }));
  const scores = peers(meta, investorIndex([...rows, ...other]), "A", false);
  assert.equal(scores.find((x) => x.name === "C").score, 1 / 3);
});

test("lead history is date ordered, has no unrelated companies and never mutates the ledger", () => {
  const rows = fixture().deals.map((d, i) => ({
    ...d,
    leads: i === 1 ? "X" : i === 2 ? "Y" : null,
    investors: i < 3 ? "X" : null,
  }));
  const original = structuredClone(rows);
  assert.deepEqual(
    investorHistory(rows, "X", true).map((x) => x.id),
    ["d1"],
  );
  assert.deepEqual(
    investorHistory(rows, "X", false).map((x) => x.id),
    ["d2", "d0", "d1"],
  );
  assert.deepEqual(rows, original);
});

test("descriptor losses include disappearing terms and expose the prior records", () => {
  const prior = fixture().deals.map((d) => ({ ...d, keywords: "AI,carbon accounting" }));
  const now = prior.map((d) => ({ ...d, keywords: "AI, observability" }));
  const changes = signals(now, prior, "ai");
  const gone = changes.find((x) => x.name === "carbon accounting");
  assert.equal(gone.delta, -5);
  assert.equal(gone.records.length, 0);
  assert.deepEqual(gone.priorRecords, prior);
  assert.equal(changes[0].delta, 5);
});

import {
  indexHistory,
  pricing,
  evidenceBook,
  sensitivity,
  issuerLinks,
} from "../work/atlas-test/evidence.js";
import { announcements } from "../work/atlas-test/announcements.js";

test("public evidence has dated, unique issuer links and never transfers to a namesake", () => {
  assert.equal(announcements.length, new Set(announcements.map((a) => a.url)).size);
  for (const a of announcements) {
    assert.equal(new URL(a.url).protocol, "https:");
    assert.ok(Date.parse(a.date) <= Date.parse(a.accessed) && a.amount > 0 && a.note);
  }
  const a = { issuer: "Test", date: "2025-01-01" };
  const d = { id: "a", companyId: "x", company: " TEST ", country: "United States", date: "2025-02-15" };
  assert.equal(issuerLinks([d], [a]).get("a")[0], a);
  for (const override of [
    { companyId: null },
    { country: "Canada" },
    { date: "2025-02-16" },
    { company: "Test Health" },
  ])
    assert.equal(issuerLinks([{ ...d, ...override }], [a]).size, 0);
  for (const extra of [{ companyId: "y", date: "2022-02-02" }, { date: "2025-01-01" }])
    assert.equal(issuerLinks([d, { ...d, id: "b", ...extra }], [a]).size, 0);
});

test("same-day rounds never create a false repeat or contaminate earlier investor history", () => {
  const d = { id: "1", companyId: "x", company: "Test", date: "2025-02-01", investors: "Fund A" };
  const rows = [
    { ...d, id: "3", date: "2026-01-02", investors: "Fund A, Fund B, Fund C" },
    d,
    { ...d, id: "2", investors: "Fund B" },
    { ...d, id: "4", companyId: "" },
  ];
  const idx = indexHistory(rows);
  assert.deepEqual(idx.prior.get("2"), { date: null, sameDay: true, returning: [] });
  assert.deepEqual(idx.prior.get("3"), { date: d.date, sameDay: false, returning: ["Fund A", "Fund B"] });
  assert.equal(idx.prior.get("4"), undefined);
});

test("pricing flags preserve reported values, with strict materiality and null handling", () => {
  const d = { size: 200, pre: 500, post: 710 };
  assert.equal(pricing(d).mismatch, false);
  assert.equal(pricing({ ...d, post: 689.99 }).mismatch, true);
  assert.equal(pricing({ ...d, pre: null }).gap, null);
  assert.equal(pricing({ ...d, post: -1 }).gap, null);
  assert.equal(pricing({ ...d, post: 150 }).below, true);
  assert.equal(d.post, 710);
});

test("overlapping evidence signals neither duplicate capital nor manufacture coverage", () => {
  const data = fixture();
  Object.assign(data.deals[0], { est: true, pre: 300, post: 305, leads: null });
  const full = ledger(data, f);
  const snap = JSON.stringify(data);
  const idx = indexHistory(data.deals);
  const book = evidenceBook(full, data.meta, idx);
  assert.equal(book.valid, true);
  assert.equal(book.amounts.estimated.n, 1);
  assert.equal(book.amounts.mismatch.n, 1);
  assert.deepEqual(sum([book.reported, book.amounts.estimated, book.remainder]), full.cur.total);
  const leaf = ledger(data, software);
  const x = sensitivity(leaf, 1);
  assert.equal(x.removed.cap, Math.max(...leaf.rows.map((d) => d.size)));
  assert.deepEqual(sum([x.selected, x.removed]), leaf.cur.total);
  assert.deepEqual(sum([x.global, x.removed]), leaf.global);
  const cut = ledger(data, { ...software, stage: 0 });
  assert.equal(sensitivity(cut, 1), null);
  assert.equal(evidenceBook(cut, data.meta, idx).valid, true);
  assert.equal(sensitivity({ ...full, stageGap: { n: 1, cap: 100 } }, 1), null);
  assert.equal(evidenceBook({ ...full, rows: full.rows.slice(1) }, data.meta, idx).valid, false);
  assert.equal(snap, JSON.stringify(data));
});

import { stageRefresh, differences } from "../scripts/refresh.mjs";
function release() {
  const prior = fixture();
  Object.assign(prior.meta, { runId: "old", pulledOn: "2026-03-01", checks: [] });
  const patch = {
    base: "old",
    meta: { ...prior.meta, runId: "next", pulledOn: "2026-04-01" },
    cubes: prior.cubes,
    upserts: [],
  };
  return { prior, patch };
}

test("a flat monthly total can hide opposite revisions and changed valuations", () => {
  const { prior, patch } = release();
  const [a, b] = prior.deals;
  patch.upserts = [
    { ...a, size: a.size - 10, pre: 400 },
    { ...b, size: b.size + 10, investors: "New" },
  ];
  const { candidate, changes, rollback } = stageRefresh(prior, patch);
  const v = versions(candidate, prior, null);
  assert.deepEqual(v.runs[0].monthly, v.runs[1].monthly);
  assert.equal(v.revisions.changed, 2);
  assert.deepEqual(v.timeline[0].events.map(x=>[x.id,x.deltas.size]),[[a.id,-10],[b.id,10]]);
  assert.ok(!JSON.stringify(v.timeline).includes("New"));
  const next={...candidate,meta:{...candidate.meta,runId:"third"}};
  const archived=versions(next,candidate,v);
  assert.equal(archived.timeline.length,2);
  assert.deepEqual(archived.timeline[0],v.timeline[0]);
  assert.deepEqual(archived.timeline[1].events,[]);
  assert.deepEqual(v.revisions.fields, { size: 2, pre: 1, investors: 1 });
  assert.deepEqual(changes.revisions, v.revisions);
  assert.deepEqual(rollback.restore, prior.deals.slice(0, 2));
  candidate.meta = prior.meta;
  assert.throws(() => versions(candidate, prior, null), /new run/);
  assert.equal(prior.deals[0].size, 200);
});

test("staging rejects silent drops, partial rows, stale keys, duplicate IDs and shifted cells", () => {
  const { prior, patch } = release();
  const [a] = prior.deals;
  for (const change of [
    { base: "oldest" },
    { upserts: [a, a] },
    { upserts: [{ id: a.id, size: 200 }] },
    { removals: [{ id: a.id }] },
    { removals: [{ id: a.id, reason: "reviewed" }] },
    { upserts: [{ ...a, leaf: 1 }] },
    { upserts: [{ ...a, date: "2026-02-12" }] },
    { upserts: [a], removals: [{ id: a.id, reason: "reviewed" }] },
  ]) {
    assert.throws(() => stageRefresh(prior, { ...patch, ...change }));
  }
  const { changes, rollback } = stageRefresh(prior, {
    ...patch,
    upserts: [{ ...a, id: "other" }],
    removals: [{ id: a.id, reason: "replacement ID" }],
  });
  assert.deepEqual(changes.added, ["other"]);
  assert.equal(changes.revisions.missing, 1);
  assert.deepEqual(rollback.discard, ["other"]);
  const next = structuredClone(prior);
  next.deals.reverse();
  assert.equal(differences(prior, next).revisions.changed, 0);
});

test("a staging candidate must match all monthly controls and cannot redefine a dimension", () => {
  const { prior, patch } = release();
  const damaged = structuredClone(patch);
  damaged.cubes.ig.cap[0]++;
  assert.throws(() => stageRefresh(prior, damaged), /disagree/);
  const moved = structuredClone(patch);
  moved.meta.leaves.reverse();
  assert.throws(() => stageRefresh(prior, moved), /Dimension/);
  const next = structuredClone(prior);
  next.meta.leaves.reverse();
  next.deals.forEach((d) => {
    d.leaf = 2 - d.leaf;
  });
  assert.equal(differences(prior, next).revisions.changed, 0);
});

test("valuation comparisons use only the directly preceding unique recorded close", () => {
  const row = { id: "1", company: "Example", companyId: "a", date: "2025-01-01", post: 1000, pre: 800 };
  const next = { ...row, id: "2", date: "2025-03-01", pre: 900 };
  const compare = (rows) => indexHistory(rows).comparisons.get("2");
  assert.deepEqual(compare([next, row]), { post: 1000, pre: 900, date: row.date, multiple: 0.9 });
  for (const mid of [
    { ...row, id: "3" },
    { ...next, id: "3" },
    { ...row, post: 0, date: "2025-02-01", id: "3" },
  ])
    assert.equal(compare([row, mid, next]), undefined);
  assert.equal(compare([row, { ...next, companyId: "different" }]), undefined);
  assert.equal(compare([row, { ...next, pre: 0 }]), undefined);
});

test("repeat pricing and unpriced observations reconcile in count and capital", () => {
  const input = fixture();
  input.deals.forEach((d, i) =>
    Object.assign(d, {
      companyId: "same",
      date: input.meta.months[d.m] + "-0" + (i + 1),
      post: 1000,
      pre: [500, 1100, 1000, 800, null][i],
    }),
  );
  const l = ledger(input, f);
  const book = evidenceBook(l, input.meta, indexHistory(input.deals));
  assert.equal(book.valid, true);
  assert.deepEqual(
    ["repeat", "repriced", "higher", "flat", "lower"].map((k) => book.amounts[k].n),
    [4, 3, 1, 1, 1],
  );
  assert.deepEqual(sum([book.amounts.higher, book.amounts.flat, book.amounts.lower]), book.amounts.repriced);
});

// A month-grain control independent of the rolling implementation. Short
// windows and a changing global top ten exercise both directions of re-ranking.
function rollingFixture(amounts) {
  const data = fixture();
  data.meta.months = amounts.map((_, i) => new Date(Date.UTC(2020, i, 1)).toISOString().slice(0, 7));
  data.meta.preliminaryFrom = data.meta.months.at(-1);
  data.meta.dataEnd = data.meta.months.at(-1);
  data.deals = [];
  for (const cube of Object.values(data.cubes))
    for (const key of ["m", "n", "cap", ...cube.dims]) cube[key] = [];
  amounts.forEach((month, m) =>
    month.forEach((cap, i) => {
      const cell = { m, n: 1, cap, stage: 0, band: Number(cap >= 100), leaf: 0, geo: 0 };
      for (const cube of Object.values(data.cubes))
        for (const key of ["m", "n", "cap", ...cube.dims]) cube[key].push(cell[key]);
      if (cap >= 100)
        data.deals.push({
          id: m + "-" + i,
          company: "Demo " + i,
          companyId: "co-" + i,
          date: data.meta.months[m] + "-01",
          m,
          leaf: 0,
          stage: 0,
          geo: 0,
          size: cap,
        });
    }),
  );
  return data;
}

import { marketHistory, matchesWindow, selectPeriod } from "../work/atlas-test/marketHistory.js";

test("date changes keep a valid custom lag or fall back to a complete previous period", () => {
  const base = { ...software, from: 20, to: 22, compareFrom: 8, geo: 0, omit: ["company/a"] };
  const shifted = selectPeriod(base, 12, 12);
  assert.deepEqual(shifted, { ...base, from: 12, to: 12, compareFrom: 0 });
  assert.equal(prior(shifted).to, 0);
  for (const [start, end, expected] of [[20, 31, 8], [20, 32, 7], [10, 11, 8]]) {
    const next = selectPeriod(base, start, end);
    assert.equal(next.compareFrom, undefined);
    assert.equal(prior(next).from, expected);
    assert.equal(prior(next).to, start - 1);
  }
  assert.equal(prior(selectPeriod(base, 0, 22)), null);
  assert.equal(prior(selectPeriod(f, 5, 7)).from, 2);
});

test("fixed exclusions cover every month, including outside both windows, without double subtraction", () => {
  const raw = rollingFixture([
    [100.12345678, 230, 40], [500, 210, 30], [1000, 220, 20], [1100, 250, 10], [900, 240, 3], [],
  ]);
  const cut = { ...f, from: 3, to: 3, compareFrom: 1, omit: ["company/co-0", "deal/0-0", "deal/2-1"] };
  const projected = project(raw, cut, "custom");
  const points = marketHistory(projected, cut, "custom", "company/co-1");
  assert.deepEqual(points, marketHistory(raw, cut, "custom", "company/co-1"));
  assert.deepEqual(points.map((p) => p.total.cap), [270, 240, 20, 260, 243, 0]);
  assert.deepEqual(points.map((p) => p.total.n), [2, 2, 1, 2, 2, 0]);
  assert.deepEqual(points.map((p) => p.company.cap), [230, 210, 0, 250, 240, 0]);
  assert.deepEqual(points.map((p) => p.preliminary), [false, false, false, false, false, true]);
  const fixed = marketHistory(projected, cut, "m500", "company/co-0");
  assert.deepEqual(fixed.map((p) => p.total.cap), [370.12345678, 240, 240, 260, 243, 0]);
  assert.deepEqual(fixed.map((p) => p.company.cap), [100.12345678, 0, 0, 0, 0, 0]);
});

test("Top 10 reranks by window, leaving outside months and a custom comparison gap as reported", () => {
  const data = rollingFixture([
    [135], [110, ...Array(9).fill(200)], [150, 9], [5200],
    [1200, ...Array(9).fill(500)], [120, 50], [1100],
  ]);
  const cut = { ...f, from: 4, to: 5, compareFrom: 1 };
  const key = "company/co-0";
  const projected = project(data, cut, "top10");
  const points = marketHistory(projected, cut, "top10", key);
  assert.deepEqual(points.map((p) => p.total.cap), [135, 110, 9, 5200, 0, 170, 1100]);
  assert.deepEqual(points.map((p) => p.company.cap), [135, 110, 0, 5200, 0, 120, 1100]);
  for (const period of [cut, prior(cut)]) {
    assert.ok(matchesWindow(points, period, ledger(projected, period), key));
  }
  const moved = structuredClone(points);
  [moved[4], moved[5]] = [moved[5], moved[4]];
  assert.equal(matchesWindow(moved, cut, ledger(projected, cut), key), false);
});

test("highlights use in-scope IDs and distinguish unavailable rows, withheld months and zero", () => {
  const input = fixture();
  input.deals[0].companyId = input.deals[1].companyId = input.deals[2].companyId = "a";
  const scoped = marketHistory(input, { ...software, geo: 0 }, "all", "company/a");
  assert.deepEqual(scoped.map((p) => p.company), [{ n: 1, cap: 200 }, { n: 1, cap: 100 }]);
  const fallback = marketHistory(input, f, "all", "deal/d3");
  assert.deepEqual(fallback.map((p) => p.company), [{ n: 0, cap: 0 }, { n: 1, cap: 125 }]);
  const unloaded = { ...input, deals: null };
  for (const points of [
    marketHistory(input, f, "all"),
    marketHistory(unloaded, f, "all", "company/a"),
    marketHistory(input, { ...f, band: 0 }, "all", "company/a"),
  ]) assert.ok(points.every((p) => p.company === null && p.total.n > 0));
  assert.throws(() => marketHistory(unloaded, f, "m100"));
  assert.throws(() => marketHistory(input, { ...software, geo: 0, stage: 0 }, "all"));
  input.deals[0].stage = null;
  const stage = marketHistory(input, { ...f, stage: 0 }, "m100", "company/a");
  assert.equal(stage[0].total, null);
  assert.equal(stage[0].company, null);
  assert.deepEqual(stage[1].total, { n: 2, cap: 100 });
  assert.deepEqual(stage[1].company, { n: 0, cap: 0 });
});

test("preview history audit rejects offsetting one-cent shifts in chart or company values", () => {
  const data = rollingFixture(Array.from({ length: 27 }, () => [200, 110, 25]));
  const cut = { ...f, from: 15, to: 26 };
  const audit = (field) => verifyMarketHistory(data, cut, data.meta.leaves[0], (scope, lens, key) => {
    const points = marketHistory(data, scope, lens, key);
    if (field && scope.compareFrom !== undefined && lens === "all") {
      points[0][field].cap += 1e-8;
      points[1][field].cap -= 1e-8;
    }
    return { points, fits: () => true };
  });
  assert.equal(audit().windows, 5 * 7 * 2);
  for (const field of ["company", "total"]) assert.throws(() => audit(field), /Market history/);
});

test("every trailing month appears once, including all eleven overlapping windows", () => {
  const data = rollingFixture(
    Array.from({ length: 95 }, (_, i) => [i === 82 ? 5600 : i === 93 ? 1600 : 100, 1000, 37.01]),
  );
  const cut = { ...f, from: 83, to: 94 };
  const series = rollingSeries(data, cut, "all", []);
  assert.equal(series.points.length, 84);
  assert.deepEqual(
    series.points.map((x) => x.to),
    Array.from({ length: 84 }, (_, i) => i + 11),
  );
  assert.deepEqual(series.points.at(-1).total, ledger(data, cut).cur.total);
  const last = series.points.at(-1);
  assert.deepEqual(last.lower, { n: 12, cap: 444.12 });
  assert.deepEqual(last.middle, { n: 11, cap: 1100 });
  assert.deepEqual(last.mega, { n: 13, cap: 13600 });
  assert.equal(last.preliminary, true);
  assert.deepEqual(series.moves.at(-1).delta, { cap: -5500, n: 0 });
  assert.equal(series.moves[0], null);
  const stats = position(series, 83, "cap");
  assert.equal(stats.count, 84);
  assert.equal(stats.rank, 13);
  assert.equal(stats.peak.to, 93);
  assert.equal(position(series, 83, "n").rank, 1);
  assert.equal(position(series, 83, "n").stats.percentile, 50);
  assert.equal(position(series, 0, "cap").stats, null);
  assert.throws(() => rollForward(series.points[0], last), /reconcile/);
  assert.throws(
    () => rollForward(series.points.at(-2), { ...last, total: { ...last.total, n: 9 } }),
    /reconcile/,
  );
  const parts = attribution(last, 3);
  assert.deepEqual(sum([parts.top, parts.others, parts.remainder]), last.total);
  assert.deepEqual(parts.remainder, last.lower);
  assert.deepEqual(parts.top, { cap: 3600, n: 3 });
});

test("moving exclusions never count a returning shared-month round as new financing", () => {
  const source = rollingFixture([
    [100, 10],
    Array.from({ length: 10 }, (_, i) => 200 + i),
    [1000, 20],
    [120, 30],
  ]);
  const cut = { ...f, from: 2, to: 3 };
  const series = rollingSeries(project(source, cut, "top10"), cut, "top10", []);
  const a = series.moves[1];
  assert.deepEqual(a.incoming.total, { n: 1, cap: 20 });
  assert.deepEqual(a.outgoing.total, { n: 2, cap: 110 });
  assert.deepEqual(
    a.restored.map((d) => d.size),
    [200],
  );
  assert.deepEqual(a.reranked, { n: 1, cap: 200 });
  assert.deepEqual(a.delta, { n: 0, cap: 110 });
  const opposite = rollingFixture([[1000], Array.from({ length: 10 }, (_, i) => 200 + i), [110]]);
  const b = rollingSeries(opposite, { ...f, from: 1, to: 2 }, "top10", []).moves[1];
  assert.deepEqual(
    b.removed.map((d) => d.size),
    [200],
  );
  assert.deepEqual(b.reranked, { n: -1, cap: -200 });
  assert.deepEqual(b.delta, { n: 0, cap: -90 });
  assert.equal(rollingSeries(source, cut, "b1", []).moves[1].reranked.cap, 0);
});

test("a stage gap stays separate, an unsupported split stays unknown and missing months keep their slots", () => {
  const source = rollingFixture([
    [30, 120],
    [130, 40],
    [100, 50],
  ]);
  source.deals[1].stage = null;
  const { issues, gaps } = auditCoverage(source);
  assert.deepEqual(issues, []);
  const cut = { ...f, from: 2, to: 2, stage: 0 };
  const a = rollingSeries(source, cut, "all", gaps);
  assert.deepEqual(a.points[1].gap, { cap: 130, n: 1 });
  assert.deepEqual(a.points[1].lower, { cap: 40, n: 1 });
  assert.equal(
    rollingSeries(source, { ...cut, ...{ leaf: "software", branch: "tech" } }, "all", gaps).verified,
    false,
  );
  const b = rollingSeries(source, cut, "m100", gaps);
  assert.equal(b.points[1], null);
  assert.equal(b.moves[2], null);
  assert.equal(position(b, 2, "cap").count, 2);
  assert.throws(() => rollingSeries(source, cut, "all", []), /reconcile/);
  const low = rollingSeries(source, { ...cut, band: 0 }, "all", gaps);
  assert.equal(low.below, true);
  assert.deepEqual(low.points[1].lower, { cap: 40, n: 1 });
  assert.throws(() => rollingSeries({ ...source, deals: null }, cut, "all", gaps), /unavailable/);
});

test("commitments and debt are non-additive review signals, with deduplicated whole-round coverage", () => {
  const rows = [
    {
      id: "a",
      companyId: "1",
      company: "Anthropic (NAS: ANT)",
      date: "2026-05-28",
      size: 65000,
      country: "US",
    },
    {
      id: "b",
      companyId: "2",
      company: "Other",
      date: "2026-04-01",
      size: 800,
      est: true,
      synopsis: "A $200 million loan was included in prior commitments.",
    },
    {
      id: "c",
      companyId: "3",
      company: "OpenAI",
      date: "2026-03-31",
      size: 122000,
      country: "United States",
    },
    { id: "d", companyId: "4", company: "Other", date: "2026-01-01", size: 100 },
  ];
  const idx = capitalIndex(rows);
  assert.equal(idx.get("a").signals.commitment, true);
  assert.equal(idx.get("c").sources.length, 1);
  assert.equal(idx.get("c").sources[0].amount, 122000);
  assert.deepEqual(idx.get("b").debtText, ["$200 million loan"]);
  const result = quality(rows, idx);
  assert.deepEqual(result.marked, { n: 3, cap: 187800 });
  assert.deepEqual(result.unmarked, { n: 1, cap: 100 });
  assert.deepEqual(
    result.groups.map((x) => x.total.n),
    [3, 1, 1],
  );
  const double = capitalIndex([...rows, { ...rows[0], id: "extra", companyId: "5", company: "Anthropic" }]);
  assert.equal(double.get("a").sources.length, 0);
  assert.equal(capitalIndex([{ ...rows[0], size: 7900 }]).get("a").sources.length, 0);
});

test("company movements keep repeat financings together and isolate rows without IDs", () => {
  const data = rollingFixture([
    [100, 130, 14],
    [600, 150, 8],
    [1200, 11],
  ]);
  data.deals[1].companyId = null;
  data.deals[3].companyId = null;
  const book = ledger(data, { ...f, from: 1, to: 2 });
  const comparison = ledger(data, { ...f, from: 0, to: 0 });
  const now = { total: book.cur.total, rows: book.rows };
  const then = { total: comparison.cur.total, rows: comparison.rows };
  const { rows, outside, change } = companyChanges(now, then);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0].delta, { cap: 1700, n: 1 });
  assert.equal(rows[0].current.length, 2);
  assert.equal(rows[0].previous.length, 1);
  assert.deepEqual(
    rows.slice(1).map((a) => a.delta.cap),
    [150, -130],
  );
  assert.deepEqual(outside, { cap: 5, n: 1 });
  assert.deepEqual(change, { cap: 1725, n: 2 });
});

import { verifyCuts, verifyWindows } from "../scripts/reference.mjs";
import { exclusionKeys, missingKeys } from "../work/atlas-test/surface.js";
import { structure, quartiles, acceleration } from "../work/atlas-test/structure.js";

test("custom exclusions retain historical IDs, remove overlaps once, and reconcile comparison windows", () => {
  const d = rollingFixture([
    [200, 100, 10],
    [200, 100, 10],
    [200, 100, 10],
    [200, 100, 10],
  ]);
  const omit = ["company/co-0", "deal/2-0", "deal/3-1"];
  const cut = { ...f, from: 2, to: 3, omit };
  const data = project(d, cut, "custom");
  assert.equal(data.removed.length, 5);
  assert.equal(d.deals.length, 8);
  assert.deepEqual(ledger(data, cut).cur.total, { n: 3, cap: 120 });
  assert.deepEqual(ledger(data, prior(cut)).cur.total, { n: 4, cap: 220 });
  const run = rollingSeries(data, cut, "custom", []);
  assert.deepEqual(
    run.points.map((p) => p.total.cap),
    [220, 220, 120],
  );
  assert.deepEqual(run.moves.at(-1).reranked, { n: 0, cap: 0 });
  assert.deepEqual(missingKeys(d.deals, [...omit, "deal/missing"]), ["deal/missing"]);
  assert.ok(exclusionKeys(omit));
  for (const bad of [[], null, ["company/"], ["company/a", "company/a"], ["company/abc/123"], ["name/x"]])
    assert.ok(!exclusionKeys(bad));
  assert.throws(() => project(d, f, "custom"));
});

test("independent source calculation covers every month and rejects forbidden cuts or wrong cents", () => {
  const d = fixture();
  const read = (cut) => query(d.cubes, d.meta, cut, "m");
  const counts = verifyCuts(d, read);
  assert.deepEqual(counts, { accepted: 69, refused: 120, months: 138 });
  assert.throws(
    () =>
      verifyCuts(d, (cut) => {
        const q = read(cut);
        if (q && cut.leaf === "software") q.total.cap += 1e-8;
        return q;
      }),
    /Independent/,
  );
  assert.throws(() => verifyCuts(d, (cut) => read(cut) ?? read(f)), /Independent/);
  const data = rollingFixture(Array.from({ length: 14 }, (_, i) => [110.01, 1500 + i, 25.33]));
  const filter = { ...f, from: 2, to: 13 };
  const observe = (k, cut) => rollingSeries(data, cut, k, []);
  assert.deepEqual(verifyWindows(data, filter, observe), { windows: 21, scenarios: 7 });
  assert.throws(
    () =>
      verifyWindows(data, filter, (k, cut) => {
        const run = observe(k, cut);
        if (k === "custom") run.points[0].total.cap += 0.01;
        return run;
      }),
    /Independent/,
  );
});

test("first financings use full company history before filters, exclusions and same-day ties", () => {
  const data = rollingFixture([[100, 200, 350], [400, 150, 120, 260]]);
  const rows = data.deals;
  for (const d of rows) d.company = "Same name";
  rows[2].companyId = rows[1].companyId;
  rows[5].companyId = "";
  const group = firstRecorded([...rows].reverse());
  const all = group(rows);
  assert.deepEqual(all.first.map((x) => x.id), ["0-0", "1-3"]);
  assert.deepEqual(all.repeat.map((x) => x.id), ["1-0", "1-1"]);
  assert.deepEqual(all.tied.map((x) => x.id), ["0-1", "0-2"]);
  assert.deepEqual(all.unknown.map((x) => x.id), ["1-2"]);
  const cut = { ...f, omit: ["deal/0-0", "deal/0-2"] };
  const book = ledger(project(data, cut, "custom"), cut);
  const selected = group(book.rows);
  assert.deepEqual(selected.first, [rows[6]]);
  assert.deepEqual(selected.tied, [rows[1]]);
  assert.deepEqual(selected.repeat, [rows[3], rows[4]]);
  assert.deepEqual(sum(Object.values(selected).map(totalRows)), book.recorded);
  assert.deepEqual(group(ledger(data, { ...f, from: 1 }).rows).first, [rows[6]]);
  assert.throws(() => group([{ ...rows[0], companyId: "outside" }]), /reconcile/);
});

test("map areas include aggregate-only leaves, empty branches and each measure's prior-period shares", () => {
  const data = fixture();
  data.meta.leaves[1].branch = "tech";
  const full = marketMap(data, f, ledger(data, f), null);
  const tech = full.find((x) => x.id === "tech");
  assert.deepEqual(tech.total, { cap: 950, n: 10 });
  assert.deepEqual(tech.cells.map((c) => c.now.below), [{ cap: 150, n: 3 }, { cap: 100, n: 2 }]);
  assert.ok(tech.cells.every((c) => c.old === null && c.shift === null));
  assert.deepEqual(full.find((x) => x.id === "health").total, { cap: 0, n: 0 });
  const residual = full.find((x) => x.id === "U").cells[0];
  assert.deepEqual(residual.now, { total: { cap: 50, n: 1 }, below: { cap: 50, n: 1 }, largest: null });
  for (const measure of ["cap", "n"]) {
    const cut = { ...f, from: 1, measure };
    const now = ledger(data, cut), old = ledger(data, prior(cut));
    const cols = marketMap(data, cut, now, old);
    const branch = cols.find((x) => x.id === "tech");
    const cell = branch.cells.find((c) => c.id === "software");
    const area = branch.total[measure] / now.cur.total[measure] * cell.now.total[measure] / branch.total[measure];
    assert.ok(Math.abs(area - (measure === "cap" ? 100 / 500 : 1 / 6)) < 1e-12);
    assert.ok(Math.abs(cell.shift - 100 * (area - 1)) < 1e-10);
    assert.equal(cell.old.largest.id, "d0");
    assert.equal(cell.now.largest.id, "d2");
    assert.throws(() => marketMap(data, cut, now, null), /reconcile/);
  }
});

test("map preserves exact size splits, withholds unsupported crossings and refuses a wrong leaf balance", () => {
  const data = fixture();
  const map = (cut, source = data) => marketMap(source, cut, ledger(source, cut), null);
  for (const cut of [{ ...f, geo: 0 }, { ...f, stage: 1 }]) {
    const cells = map(cut).flatMap((b) => b.cells);
    assert.ok(cells.every((c) => c.now.below === null));
    assert.deepEqual(sum(cells.map((c) => c.now.total)), ledger(data, cut).cur.total);
  }
  assert.equal(map({ ...f, stage: 1, geo: 0 }), null);
  const low = map({ ...f, band: 0 }).flatMap((b) => b.cells);
  for (const c of low) assert.deepEqual(c.now.total, c.now.below);
  const unloaded = map(f, { ...data, deals: null }).flatMap((b) => b.cells);
  assert.ok(unloaded.every((c) => c.now.largest === null));
  assert.deepEqual(sum(unloaded.map((c) => c.now.below)), { cap: 300, n: 6 });
  data.deals[0].size -= 1e-8;
  data.deals[3].size += 1e-8;
  assert.throws(() => map(f), /reconcile/);
});

test("structure preserves repeated financing history, withholds same-day pricing and isolates unknown IDs", () => {
  const d = rollingFixture([
    [300, 200, 10],
    [600, 350, 10],
    [1100, 170, 10],
  ]);
  d.deals[0].post = 300;
  d.deals[2].pre = 450;
  d.deals[3].companyId = "";
  d.deals[5].companyId = "new";
  d.deals[4].investors = "A, B";
  const cut = { ...f, from: 1, to: 2 };
  const b = structure(ledger(d, cut), indexHistory(d.deals));
  assert.equal(b.first, 1);
  assert.equal(b.repeat, 1);
  assert.deepEqual(b.totals.other, { cap: 350, n: 1 });
  assert.deepEqual(b.residual, { cap: 20, n: 2 });
  assert.equal(b.multiple.median, 1.5);
  assert.equal(b.investors.length, 2);
  assert.equal(b.known.cap, 1870);
  assert.equal(b.mega.cap, 1100);
  assert.deepEqual(quartiles([100, 200, 300, 400]), { lower: 175, median: 250, upper: 325, n: 4 });
  assert.equal(quartiles([]), null);
  d.deals[3].companyId = d.deals[2].companyId;
  const uncertain = structure(ledger(d, cut), indexHistory(d.deals));
  assert.equal(uncertain.multiple, null);
  assert.equal(uncertain.hhi > 0, true);
});

test("acceleration applies the selected lag twice and keeps each scenario independent", () => {
  const d = rollingFixture([
    [100, 100, 10],
    [120, 120, 10],
    [200, 200, 10],
    [230, 230, 10],
    [500, 500, 10],
  ]);
  const cut = { ...f, from: 4, to: 4, compareFrom: 2, omit: ["company/co-0"] };
  const result = acceleration(d, cut, "custom", []);
  assert.deepEqual(
    result.cuts.map((c) => c.from),
    [0, 2, 4],
  );
  const x = result.rows[0];
  assert.deepEqual([x.a.cap, x.b.cap, x.now.cap], [110, 210, 510]);
  assert.equal(x.change, 510 / 210 - 1 - (210 / 110 - 1));
  assert.equal(acceleration(d, { ...cut, geo: 0, band: 1 }, "custom", []), null);
  assert.equal(acceleration(d, { ...cut, compareFrom: 1 }, "custom", []), null);
});

import { presets, windowEnding, comparisonLabel, disjoint } from "../work/atlas-test/periods.js";
import { verifyPeriods } from "../scripts/verify-release.mjs";

test("release rejects invalid calendar keys, coverage floors, duplicate dimensions and impossible dates", () => {
  for (const months of [["2025-12","2026-02"],["2026-02","2026-02"],["2026-01","2026-03"],["2026-00","2026-01"]]) {
    const bad = fixture();
    bad.meta.months = months;
    assert.throws(() => auditCubes(bad), /calendar/);
  }
  const bad = fixture();
  bad.meta.dealFloor = 50;
  assert.throws(() => auditCubes(bad), /coverage floor/);
  bad.meta.dealFloor = 100;
  bad.meta.geos[0].id = bad.meta.geos[1].id;
  assert.throws(() => auditCubes(bad), /dimension labels/);
  const feb = bad.deals.at(-1);
  assert.throws(() => validateRows(bad.meta, [{...feb, date:"2026-02-29"}]));
});

test("November LTM, short presets and YTD have disjoint year-ago comparisons at all endpoints", () => {
  const data = rollingFixture(Array.from({length:83}, (_,i)=>[100+i, 5]));
  const cuts = presets(data.meta);
  const last = {...f, ...cuts.find(x=>x.key==="12M")};
  const old = prior(last);
  assert.deepEqual([last.from, last.to, old.from, old.to].map(i=>data.meta.months[i]),
    ["2025-12","2026-11","2024-12","2025-11"]);
  for (const x of cuts.slice(0,4)) {
    const cut = {...f,...x}, before = prior(cut);
    assert.equal(comparisonLabel(cut,before),"Year Over Year");
    assert.equal(before.to,70);
    assert.ok(disjoint(before,cut));
  }
  assert.equal(prior({...last,compareFrom:last.from-1}),null);
  assert.equal(disjoint(last,windowEnding(last,last.to-1)),false);
  assert.equal(prior(windowEnding({...f,...cuts[1]},6)),null);
  const api = { presets, windowEnding, prior, ledger, rollingSeries };
  const stats = verifyPeriods(data,last,api);
  assert.equal(stats.presets,6);
  assert.equal(stats.pairs+stats.withoutBase,stats.windows);
  assert.throws(() => verifyPeriods(data,last,{...api,prior:(f)=>windowEnding(f,f.to-1)}),/disagreement/);
});
