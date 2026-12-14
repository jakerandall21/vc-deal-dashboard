import test from "node:test";
import assert from "node:assert/strict";
import {
  ledger,
  sum,
  validateRows,
  rowScope,
  splitLeaf,
  balanced,
  partition,
  auditCubes,
  auditCoverage,
  prior,
} from "../work/atlas-test/ledger.js";
import { query } from "../work/atlas-test/query.js";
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
    preliminaryFrom: "2026-02",
    dealFloor: 100,
    cubeTotals: {},
    branches: [{ id: "tech" }, { id: "health" }, { id: "U" }],
    leaves: [
      { id: "software", branch: "tech", name: "Business & productivity software" },
      { id: "other", branch: "health" },
      { id: "U", branch: "U" },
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
              dims.every((d) => cut[d] === null || cut[d] === (d === "leaf" ? data.meta.leaves[c.leaf].id : c[d])),
            );
            const expected = source.reduce((t, c) => ({ cap: t.cap + c.cap, n: t.n + c.n }), { cap: 0, n: 0 });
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
    "Unverified remainder",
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
