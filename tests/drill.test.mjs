import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyDrill } from "../scripts/verify-drill.mjs";
import {
  auditCoverage,
  ledger,
  partition,
  prior,
  rowScope,
  splitLeaf,
  sum,
} from "../work/atlas-test/ledger.js";
import { marketMap, leafMap } from "../work/atlas-test/marketMap.js";
import { project } from "../work/atlas-test/surface.js";
import { segments, themes, segmentEvidence, tagEvidence } from "../work/atlas-test/classification.js";

const f = {
  from: 14,
  to: 25,
  leaf: null,
  branch: null,
  stage: null,
  geo: null,
  band: null,
  measure: "cap",
  gran: "month",
};
const sw = { id: "b2b", branch: "tech", name: "Business & productivity software" };
const software = { ...f, leaf: sw.id, branch: sw.branch };
const api = {
  marketMap,
  leafMap,
  ledger,
  partition,
  rowScope,
  project,
  splitLeaf,
  segments,
  themes,
  sw,
  segmentEvidence,
  tagEvidence,
};

function fixture() {
  const months = Array.from({ length: 26 }, (_, i) =>
    new Date(Date.UTC(2024, i, 1)).toISOString().slice(0, 7),
  );
  const meta = {
    months,
    preliminaryFrom: months.at(-2),
    dealFloor: 100,
    branches: [
      { id: "tech", name: "Tech" },
      { id: "other", name: "Other" },
    ],
    leaves: [
      sw,
      { id: "hardware", name: "Hardware", branch: "tech" },
      { id: "unknown", name: "Unclassified", branch: "other" },
    ],
    stages: [{ id: "early" }, { id: "late" }],
    geos: [{ id: "us" }, { id: "row" }],
    bands: [{ id: "under50" }, { id: "50to100" }, { id: "ge100" }],
  };
  const deals = [];
  const cells = [];
  for (const [m, month] of months.entries()) {
    // Tie by date and size, repeat financing, two overlapping tags and a 1-cent fraction.
    for (const [i, size] of [500, 500, 100.00000001, 1000].entries()) {
      const leaf = i === 3 ? 1 : 0;
      const geo = i % 2,
        stage = m % 2;
      deals.unshift({
        id: month + "-" + i,
        companyId: "c" + i,
        size,
        leaf,
        m,
        geo,
        stage,
        date: month + "-03",
        keywords: i < 2 ? "AI, carbon capture, developer tools" : "workflow automation",
      });
      cells.push({ leaf, m, geo, stage, band: 2, cap: size, n: 1 });
    }
    cells.push(
      { m, leaf: 0, stage: 0, geo: 0, band: 1, cap: 75, n: 1 },
      { m, leaf: 2, stage: 1, geo: 1, band: 0, cap: 18.75, n: 2 },
    );
  }
  const cubes = {};
  for (const [key, dims] of Object.entries({
    it: ["leaf", "stage"],
    ig: ["leaf", "geo"],
    is: ["leaf", "band"],
    tgs: ["stage", "geo", "band"],
  }))
    cubes[key] = {
      dims,
      ...Object.fromEntries(["m", "cap", "n", ...dims].map((d) => [d, cells.map((c) => c[d])])),
    };
  return { meta, cubes, deals };
}

function tiles(data, cut) {
  const before = prior(cut);
  return leafMap(data, cut, ledger(data, cut), before && ledger(data, before));
}

test("every published dimension, all exclusions, month and partial-calendar splits reconcile to raw cells", () => {
  const data = fixture();
  data.deals[0].stage = null;
  const { issues, gaps } = auditCoverage(data);
  assert.deepEqual(issues, []);
  assert.equal(gaps.length, 1);
  const report = verifyDrill(data, f, gaps, api);
  const { stages, bands, geos, branches, leaves } = data.meta;
  // Two windows per category, full history, six trailing lenses, custom IDs, last month, year and quarter.
  const windows = 1 + 2 * (stages.length + geos.length + bands.length) + 6 + 4;
  assert.equal(report.windows, windows);
  assert.equal(report.branches, windows * branches.length);
  assert.equal(report.leaves, windows * leaves.length);
  assert.equal(report.verified + report.unverified, report.leaves);
  assert.equal(report.segments, windows * segments.length);
  assert.equal(report.overlays, windows * (segments.length + leaves.length - 1) * themes.length);
  assert.equal(report.refused, 4);
});

test("equal-dollar substitutions, stale winners and hidden period transfers fail independent checks", () => {
  const data = fixture();
  const audit = (overrides) => verifyDrill(data, f, [], { ...api, ...overrides });
  assert.throws(
    () =>
      audit({
        rowScope(...args) {
          const rows = rowScope(...args);
          if (rows.length > 1 && rows[0].size === rows[1].size) rows[0] = rows[1];
          return rows;
        },
      }),
    /record identity/,
  );
  assert.throws(
    () =>
      audit({
        leafMap(...args) {
          const cells = leafMap(...args);
          const dev = cells.find((x) => x.id === "developers");
          if (dev) dev.now.largest = data.deals.find((d) => d.size === 500 && d.id.endsWith("-1"));
          return cells;
        },
      }),
    /tile winner/,
  );
  assert.throws(
    () =>
      audit({
        partition(...args) {
          const result = partition(...args);
          const trend = result[0].trend;
          trend[0].cap += 1e-8;
          trend[1].cap -= 1e-8;
          return result;
        },
      }),
    /period/,
  );
});

test("misleading residual labels and share changes fail even with perfect parent totals", () => {
  const data = fixture();
  assert.throws(
    () =>
      verifyDrill(data, f, [], {
        ...api,
        splitLeaf(...args) {
          const parts = splitLeaf(...args);
          parts.at(-1).name = "Deals under $100M";
          return parts;
        },
      }),
    /residual basis/,
  );
  assert.throws(
    () =>
      verifyDrill(data, f, [], {
        ...api,
        leafMap(...args) {
          const cells = leafMap(...args);
          if (cells[0].old) cells[0].shift = 1;
          return cells;
        },
      }),
    /tile share/,
  );
});

test("leaf cells keep both periods, deterministic tie breaks, aggregate-only dollars, exclusions and unknowns", () => {
  const data = fixture();
  const now = tiles(data, software);
  const dev = now.find((x) => x.id === "developers");
  assert.equal(dev.now.largest.id, "2026-02-0");
  assert.equal(dev.old.largest.id, "2025-02-0");
  assert.equal(dev.shift, 0);
  assert.deepEqual(sum(now.map((x) => x.now.total)), ledger(data, software).cur.total);
  const residual = now.find((x) => x.residual);
  assert.equal(residual.now.largest, null);
  assert.deepEqual(residual.now.below, { n: 12, cap: 900 });
  const filtered = tiles(data, { ...software, geo: 0 }).find((x) => x.residual);
  assert.equal(filtered.name, "Unverified Remainder");
  assert.equal(filtered.now.below, null);
  assert.equal(filtered.old.below, null);
  const excluded = tiles(project(data, software, "m100"), software);
  assert.ok(excluded.every((x) => !x.now.largest && !x.old.largest));
  assert.deepEqual(excluded[0].now.total, residual.now.total);
  const low = tiles({ ...data, deals: null }, { ...software, band: 1 });
  assert.deepEqual(low[0].now.total, residual.now.total);
  assert.equal(tiles({ ...data, deals: null }, software), null);
  assert.equal(leafMap(data, { ...software, geo: 0, stage: 0 }, ledger(data, software), null), null);
  assert.throws(() => tiles(data, { ...software, branch: "other" }), /reconcile/);
  assert.throws(() => leafMap(data, software, ledger(data, software), null), /reconcile/);
});

test("a one-cent discrepancy with zero residual deals blocks a stage-filtered map", () => {
  const data = fixture();
  const cut = { ...software, stage: 1 };
  const record = data.deals.find((d) => d.leaf === 0 && d.stage === 1 && d.size === 500);
  record.size -= 1e-8;
  const broken = ledger(data, cut);
  assert.equal(broken.issues.length, 1);
  assert.equal(tiles(data, cut), null);
  assert.throws(() => marketMap(data, cut, broken, ledger(data, prior(cut))), /reconcile/);
});

test("reusing a Deal ID, editing tags and changing a review never reuse a stale assignment", () => {
  const d = { id: "same" };
  const pick = (segment, theme = null) => rowScope([d], theme, segment).length;
  assert.equal(pick("untagged"), 1);
  d.desc = "developer tools";
  assert.equal(pick("developers"), 1);
  assert.equal(pick("developers", "ai"), 0);
  d.keywords = "AI";
  assert.equal(pick("developers", "ai"), 1);
  d.verticals = "workflow automation";
  assert.equal(pick("workflow"), 1);
  d.spaces = "cybersecurity";
  assert.equal(pick("review"), 1);
  d.reviewedSegment = "security";
  assert.equal(pick("security"), 1);
  delete d.reviewedSegment;
  assert.equal(pick("review"), 1);
  const replacement = { id: "same", keywords: "CRM" };
  assert.deepEqual(rowScope([d, replacement], null, "sales"), [replacement]);
  const source = [d, replacement];
  rowScope(source, null, null).reverse();
  assert.equal(source[0], d);
});
