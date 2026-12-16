import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { answer } from "../work/atlas-test/ask.js";
import { startingPlan } from "../work/atlas-test/askPlan.js";
import { verifyAsk } from "../scripts/verify-release.mjs";

const f = {
  from: 23,
  to: 34,
  gran: "month",
  measure: "cap",
  geo: null,
  stage: null,
  band: null,
  branch: null,
  leaf: null,
};
const base = startingPlan(f, "all");
function fixture() {
  const months = Array.from({ length: 35 }, (_, m) => new Date(Date.UTC(2024, m)).toISOString().slice(0, 7));
  const meta = {
    months,
    dataEnd: months.at(-1),
    preliminaryFrom: "2026-09",
    runId: "SYNTHETIC",
    dealFloor: 100,
    branches: [
      { id: "tech", name: "Technology" },
      { id: "bio", name: "Healthcare" },
    ],
    leaves: [
      { id: "sw", branch: "tech", name: "Business & productivity software" },
      { id: "ph", branch: "bio", name: "Pharma" },
    ],
    geos: [
      { id: "us", name: "United States" },
      { id: "eu", name: "Europe" },
    ],
    stages: [
      { id: "seed", name: "Seed" },
      { id: "early", name: "Early Stage" },
    ],
    bands: [
      { id: "small", name: "Under $100M" },
      { id: "ge100", name: "$100M+" },
    ],
  };
  const deals = [],
    cells = [];
  for (let m = 0; m < months.length; m++) {
    const names = ["Arbor", "Birch", "Cedar"];
    const sizes = m === 34 ? [1500.01, 150, 100] : [200.01, 150, 100];
    for (const [i, company] of names.entries()) {
      const common = { m, stage: i % 2, geo: i % 2, leaf: i === 2 ? 1 : 0 };
      deals.push({
        ...common,
        id: m + "-" + i,
        companyId: "c" + i,
        company,
        date: months[m] + "-14",
        size: sizes[i],
        investors: "Oak Capital; Oak Capital",
        leads: i === 0 ? "Oak Capital" : "Pine",
        verticals: i === 0 ? "Artificial Intelligence" : null,
        desc:
          i === 0
            ? "Vertical software for insurance and risk assessment"
            : i === 1
              ? "Insurance underwriting and risk assessment"
              : "Drug development",
        keywords: i === 0 ? "Underwriting" : null,
        pre: 400,
        post: m === 34 && i === 0 ? 190 : 400 + sizes[i],
      });
      cells.push({ ...common, band: 1, n: 1, cap: sizes[i] });
    }
    cells.push({ m, stage: 0, geo: 0, leaf: 0, band: 0, n: m === 34 ? 1 : 2, cap: m === 34 ? 25 : 50 });
  }
  const cubes = {};
  for (const [name, dims] of Object.entries({
    it: ["leaf", "stage"],
    ig: ["leaf", "geo"],
    is: ["leaf", "band"],
    tgs: ["stage", "geo", "band"],
  })) {
    cubes[name] = {
      dims,
      ...Object.fromEntries(["m", "n", "cap", ...dims].map((k) => [k, cells.map((c) => c[k])])),
    };
  }
  return { meta, cubes, deals };
}
const data = fixture();
const ask = (q, prev) => answer(data, [], base, q, prev?.plan);
test("Every monthly and trailing question matches independent control columns, including all row IDs and price flags", () => {
  assert.deepEqual(verifyAsk(data, f, [], resolve("work/atlas-test")), {
    months: 35,
    trailing: 24,
    exclusions: 2,
    records: 105,
    flags: 1,
  });
});
test("A November funding bridge attributes the increase and the aggregate residual exactly, including both exclusion lists", () => {
  const a = ask("What drove the jump in November funding?");
  assert.deepEqual(a.now, { cap: 1775.01, n: 4 });
  assert.deepEqual(a.then, { cap: 500.01, n: 5 });
  assert.deepEqual(
    a.lines.map((l) => l.value),
    [1300, -25],
  );
  assert.match(a.comparison, /Nov 2025/);
  assert.equal(a.preliminary, true);
  const b = ask("Exclude the three largest financings. How does that change the picture?", a);
  assert.deepEqual(b.now, { cap: 25, n: 1 });
  assert.deepEqual(b.then, { cap: 50, n: 2 });
  const params = new URL(b.href, "https://local.test").searchParams;
  assert.equal(JSON.parse(params.get("omit")).length, 6);
  assert.equal(params.get("compare"), "2025-11");
  assert.deepEqual(ask("Include all rounds", b).now, a.now);
  assert.equal(ask("What drove the change in November deal count?").lines.at(-1).value, -1);
});
test("Calendar prompts are release-relative and refuse unequal or overlapping periods", () => {
  assert.match(ask("What was funding YTD?").comparison, /Jan 2025 – Nov 2025/);
  assert.equal(ask("Total VC last quarter").title, "Jul 2026 – Sep 2026");
  assert.equal(ask("VC in Q2 2025").title, "Apr 2025 – Jun 2025");
  assert.equal(ask("Funding 2025-11 through 2026-03").title, "Nov 2025 – Mar 2026");
  assert.match(ask("Funding November 2026 vs October 2026").comparison, /Month Over Month/);
  assert.match(ask("Funding LTM Nov 2026").comparison, /Dec 2024 – Nov 2025/);
  assert.equal(ask("Funding Nov 2024").then, undefined);
  for (const q of [
    "Funding LTM November 2026 vs LTM October 2026",
    "Funding YTD vs 2025",
    "Funding Nov 2026 vs Q2 2025",
    "Funding Dec 2026",
    "Funding November 15 2026",
    "Funding 2026-01-01",
  ])
    assert.throws(() => ask(q), /period|month/i);
});
test("Product evidence survives follow-ups, including distinct investors by role and deal ID", () => {
  const a = ask("Find companies building vertical software for insurance");
  assert.equal(a.lines.length, 1);
  assert.match(a.lines[0].evidence, /Description.*insurance/);
  assert.match(a.lines[0].link, /deal=/);
  assert.equal(a.limited, true);
  const b = ask("Who led these rounds?", a);
  assert.equal(b.lines[0].name, "Oak Capital");
  assert.equal(b.lines[0].value, 12);
  assert.equal(b.now.n, 12);
  assert.equal(ask("Who invested in Arbor?").lines[0].value, 12);
  assert.equal(ask("What does Arbor do?").lines[0].name, "Arbor");
  assert.equal(ask("How much did Arbor raise in November?").now.cap, 1500.01);
  assert.equal(ask("Show companies backed by Oak Capital").lines.length, 3);
  assert.equal(ask("Who led the most AI rounds?").now.n, 12);
  assert.equal(ask("Which companies raised multiple $100M+ rounds?").lines.length, 3);
  assert.equal(ask("Find companies similar to Arbor").lines[0].name, "Birch");
  assert.equal(ask("Find companies similar to Arbor that last raised 18–36 months ago").lines.length, 0);
});
test("Industry share, valuations and threshold screens disclose their selection", () => {
  assert.equal(ask("Which industries gained share with fewer deals?").lines[0].name, "Technology");
  assert.equal(ask("Show valuation discrepancies across all history").lines[0].ids[0], "34-0");
  assert.match(ask("What is the median post-money valuation?").insight, /\$550M/);
  assert.equal(ask("Largest $1B+ deals").now.n, 1);
  assert.equal(ask("How many US early stage deals in November?").now.n, 0);
});
test("Unsupported data combinations and incomplete evidence fail explicitly", () => {
  for (const q of [
    "VC in US seed Technology",
    "Show $30M deals",
    "Give me revenue",
    "Largest deals $50M to $100M",
    "AI and crypto funding",
    "Funding in Atlantis",
    "Individual deals under $100M",
    "Exclude the largest round",
    "Find companies similar to UnknownCo",
  ])
    assert.throws(() => ask(q), Error, q);
  const bad = fixture();
  bad.cubes.is.cap[bad.cubes.is.cap.length - 2] += 0.01;
  assert.throws(() => verifyAsk(bad, f, [], resolve("work/atlas-test")), /controls/);
  bad.cubes.tgs.cap[bad.cubes.tgs.cap.length - 2] += 0.01;
  assert.throws(() => answer(bad, [], base, "November funding"), /reconcile/);
  assert.throws(() => answer({ ...data, deals: undefined }, [], base, "November funding"), /loading/);
});

test("Screen direction, deal rank and investor role cannot silently change the question", () => {
  assert.deepEqual(
    ask("Which industries are losing share?").lines.map((x) => x.name),
    ["Healthcare"],
  );
  assert.deepEqual(
    ask("Which sectors gained share?").lines.map((x) => x.name),
    ["Technology"],
  );
  assert.equal(ask("Which companies raised two or more rounds?").lines.length, 3);
  assert.equal(ask("Show companies led by Oak Capital").lines.length, 1);
  const rounds = ask("Show the top 5 deals in AI and the lead investors");
  assert.equal(rounds.headline, "Largest Financings");
  assert.match(rounds.lines[0].detail, /Led by Oak Capital/);
  assert.equal(ask("What were the 10 largest deals?").plan.take, 10);
  assert.equal(ask("How much did the market grow last year?").title, "Jan 2025 – Dec 2025");
  assert.equal(ask("Show deals over $100M").now.n, 24);
  assert.equal(ask("Show $100M+ deals").now.n, 36);
  assert.equal(ask("Who are Arbor’s investors?").lines[0].value, 12);
});
