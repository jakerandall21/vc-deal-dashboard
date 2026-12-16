import { auditAnswer } from "../work/atlas-test/askEvidence.js";
import test from "node:test";
import assert from "node:assert/strict";
import { answer, answerFromPlan } from "../work/atlas-test/ask.js";
import { startingPlan } from "../work/atlas-test/askPlan.js";
import { AskError } from "../work/atlas-test/askPeriod.js";
import { verifyQuestionAudit } from "../scripts/verify-release.mjs";

// No production calculators, date selectors, classifiers, entity resolvers,
// rankers or source parsers are used to establish the expected outcomes.
const cents = (n) => Math.round(n * 100_000_000);
const ids = (rows) => rows.map((x) => x.id).sort();
const cap = (rows) => rows.reduce((sum, x) => sum + cents(x.size), 0);
const rank = (a, b) => b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id);

function source() {
  const months = Array.from({ length: 47 }, (_, i) => new Date(Date.UTC(2023, i)).toISOString().slice(0, 7));
  const meta = {
    months,
    dataEnd: months.at(-1),
    preliminaryFrom: "2026-09",
    runId: "SYNTHETIC",
    dealFloor: 100,
    branches: [
      { id: "tech", name: "Technology" },
      { id: "health", name: "Healthcare" },
    ],
    leaves: [
      { id: "sw", name: "Business & productivity software", branch: "tech" },
      { id: "dx", name: "Diagnostics", branch: "health" },
    ],
    stages: [
      { id: "seed", name: "Seed" },
      { id: "early", name: "Early Stage" },
    ],
    geos: [
      { id: "us", name: "United States" },
      { id: "eu", name: "Europe" },
    ],
    bands: [
      { id: "small", name: "Under $100M" },
      { id: "ge100", name: "$100M+" },
    ],
    checks: [],
    cubeTotals: {},
  };
  // Large ties deliberately require stable tie-breaking. Investor roles include
  // unknowns, duplicate names, co-leads and an investor who never leads a round.
  const cells = [];
  for (let m = 0; m < months.length; m++) {
    const monthRows = [
      [
        "Vireo",
        0,
        0,
        0,
        m === 46 ? 1900 : 500,
        "Insurance software automating claims processing for insurers.",
        "AI",
        "Lake Partners; North",
        810 + m,
      ],
      [
        "Aster",
        0,
        1,
        1,
        m % 5 === 0 ? 1000 : 500,
        "Insurance software for policy management.",
        "Cybersecurity",
        "Orchid",
        null,
      ],
      ["Solace", 1, 0, 1, 100, "Clinical testing for medical labs.", "AI", null, 200 + m],
      ["Fathom", 1, 1, 0, 100.00000001, "Laboratory equipment and supplies.", null, "Lake Partners", 400 + m],
    ];
    for (const [company, leaf, stage, geo, size, desc, verticals, leads, post] of monthRows) {
      cells.push({
        company,
        companyId: "c" + company,
        leaf,
        stage,
        geo,
        size,
        desc,
        verticals,
        leads,
        post,
        pre: post === null ? null : company === "Vireo" && m === 46 ? 50 : post - size,
        id: "r" + m + "-" + company,
        m,
        n: 1,
        band: 1,
        date: months[m] + "-15",
        investors: "North; Beacon; North",
        keywords: null,
        synopsis: null,
        spaces: null,
      });
    }
    cells.push({
      m,
      geo: 0,
      stage: 0,
      leaf: 0,
      band: 0,
      n: m === 46 ? 1 : 3,
      size: m === 46 ? 25 : 65 + m / 100,
    });
    cells.push({ m, geo: 1, stage: 1, leaf: 1, band: 0, n: 2, size: 92 - m / 100 });
  }
  const cubes = {};
  for (const [key, dims] of Object.entries({
    it: ["leaf", "stage"],
    ig: ["leaf", "geo"],
    is: ["leaf", "band"],
    tgs: ["stage", "geo", "band"],
  })) {
    const cols = Object.fromEntries(
      ["m", "n", "size", ...dims].map((d) => [d === "size" ? "cap" : d, cells.map((c) => c[d])]),
    );
    cubes[key] = { dims, ...cols };
  }
  return { cells, data: { meta, cubes, deals: cells.filter((c) => c.band === 1).map((d) => ({ ...d })) } };
}
const { cells, data } = source();
const filters = {
  from: 35,
  to: 46,
  geo: null,
  band: null,
  stage: null,
  branch: null,
  leaf: null,
  gran: "month",
  measure: "cap",
};
const ask = (prompts) =>
  prompts.reduce(
    (prev, q) => answer(data, [], startingPlan({ ...filters }, "all"), q, prev?.plan),
    undefined,
  );

// Fixed review prompts. Month zero is January 2023. Date columns are inclusive
// start, inclusive end, comparator start (null when outside the release).
const finance = [
  ["What drove funding growth in November 2026?", 46, 46, 34, "bridge"],
  ["What changed in deal count for November 2026 vs October 2026?", 46, 46, 45, "counts"],
  ["Total investment in the TTM ending November 2026", 35, 46, 23],
  ["How much was invested YTD?", 36, 46, 24],
  ["How many deals in Q3 2026?", 42, 44, 30, "count"],
  ["Capital invested in Q1 2026 vs Q4 2025", 36, 38, 33],
  ["VC activity over the last six months", 41, 46, 29],
  ["Funding since January 2025", 24, 46, 1],
  ["Global VC for 2024", 12, 23, 0],
  ["Deals in January 2023", 0, 0, null],
  ["Funding in 2025-02 through 2025-04", 25, 27, 13],
  ["Capital invested across all history", 0, 46, null],
  ["Funding in Europe in 2025", 24, 35, 12, "eu"],
  ["US early stage deal count in Q2 2026", 39, 41, 27, "usEarly"],
  ["How much capital went to Technology in November?", 46, 46, 34, "tech"],
  ["Which sectors gained share with fewer deals in November?", 46, 46, 34, "share"],
  ["What drove the change in European funding last quarter?", 42, 44, 30, "euBridge"],
  ["US Technology VC in 2024", 12, 23, 0, "usTech"],
  ["Seed financing in Healthcare in the latest month", 46, 46, 34, "healthSeed"],
  ["How much capital was raised in $100M+ deals in 2025?", 24, 35, 12, "records"],
  ["List deals over $100M in October 2026", 45, 45, 33, "strict"],
  ["Largest rounds of $1B+ in 2026", 36, 46, 24, "billion"],
  ["Show the top 5 rounds in 2025", 24, 35, 12, "five"],
  ["Who led the most AI rounds in 2025?", 24, 35, 12, "aiLeads"],
  ["What were the largest cybersecurity deals in 2025?", 24, 35, 12, "cyber"],
  ["What was the median post-money valuation last month?", 46, 46, 34, "median"],
  ["Show valuation discrepancies across all history", 0, 46, null, "flags"],
  ["Who invested in Vireo in 2025?", 24, 35, 12, "vireoParticipants"],
  ["Show companies led by Lake Partners in 2025", 24, 35, 12, "lake"],
  ["Show the five largest US rounds in 2025", 24, 35, 12, "usFive"],
];
const turns = [
  [["Show the top 5 rounds in 2025", "Who led these rounds?"], 24, 35, 12, "fiveLeads"],
  [["Show the three largest US financings in 2025", "Show all investors"], 24, 35, 12, "usThreeParticipants"],
  [
    ["Largest 4 deals in Q3 2026", "Who led those rounds?", "Show all investors"],
    42,
    44,
    30,
    "fourParticipants",
  ],
  [["Top 2 European rounds YTD", "Who led these rounds?"], 36, 46, 24, "euTwoLeads"],
  [["What drove November funding?", "Exclude the three largest rounds"], 46, 46, 34, "drop3"],
  [
    ["What changed in November?", "Exclude the two largest rounds", "Include all rounds"],
    46,
    46,
    34,
    "bridge",
  ],
  [["How much funding in Q2 2026?", "What about the US?"], 39, 41, 27, "us"],
  [["Capital in Europe for 2025", "Worldwide"], 24, 35, 12],
  [["Find insurance software companies in 2025", "Only AI"], 24, 35, 12, "insuranceAI"],
  [
    ["Find insurance software companies in 2025", "Only AI", "Who led these rounds?"],
    24,
    35,
    12,
    "insuranceLeads",
  ],
  [["Who led the most AI rounds in 2025?", "Only Europe"], 24, 35, 12, "euAiLeads"],
  [["List $1B+ rounds in 2026", "Who led these rounds?"], 36, 46, 24, "billionLeads"],
  [["Show the largest $100M+ rounds in 2025", "Only US", "Only AI"], 24, 35, 12, "usAI"],
  [["How many US seed deals in 2025?", "All stages"], 24, 35, 12, "usCount"],
  [["Funding in March 2025", "What about April 2025?"], 27, 27, 15],
  [["Total VC in October 2026", "Month over month"], 45, 45, 44],
  [["Who invested in Vireo in 2025?", "Only lead investors"], 24, 35, 12, "vireoLeads"],
  [["How much was invested in US Technology in 2025?", "All industries"], 24, 35, 12, "us"],
  [["Show the largest AI rounds in 2025", "What were the valuations?"], 24, 35, 12, "aiMedian"],
  [["Show top 5 deals in Europe in 2025", "Reset. Funding in November 2026"], 46, 46, 34],
];
const blocked = [
  "How much funding went to US seed Technology?",
  "Show $100M+ deals in European Healthcare",
  "Which individual companies raised under $50M?",
  "Show the largest rounds between $25M and $100M",
  "What is the median pre-money valuation?",
  "How much did Lake Partners invest in check sizes?",
  "Show all US and European deals in AI",
  "How many AI and crypto deals were there?",
  "Which companies raised Series B in 2025?",
  "Find companies outside the US",
  "Companies in France in 2025",
  "List companies in 2027",
  "Show me yesterday's deals",
  "Show deals from 2025-11-09",
  "VC on 11/12/2025",
  "November 2026 funding vs Q3 2025",
  "LTM November 2026 vs LTM October 2026",
  "Show me November 2025 vs November 2026 funding",
  "Predict VC funding in 2027",
  "Show the ARR of the largest startups",
];

const dimensions = {
  eu: (d) => d.geo === 1,
  euBridge: (d) => d.geo === 1,
  us: (d) => d.geo === 0,
  usCount: (d) => d.geo === 0,
  usEarly: (d) => d.geo === 0 && d.stage === 1,
  tech: (d) => d.leaf === 0,
  usTech: (d) => d.geo === 0 && d.leaf === 0,
  healthSeed: (d) => d.leaf === 1 && d.stage === 0,
};
const ai = (d) => ["Vireo", "Solace"].includes(d.company);
const us = (d) => d.geo === 0;
const eu = (d) => d.geo === 1;
const vireo = (d) => d.company === "Vireo";
const billion = (d) => d.size >= 1000;
const recordPredicates = {
  records: () => true,
  strict: (d) => d.size > 100,
  billion,
  five: () => true,
  aiLeads: ai,
  cyber: (d) => d.company === "Aster",
  median: () => true,
  flags: () => true,
  vireoParticipants: vireo,
  lake: (d) => ["Vireo", "Fathom"].includes(d.company),
  usFive: us,
  fiveLeads: () => true,
  usThreeParticipants: us,
  fourParticipants: () => true,
  euTwoLeads: eu,
  insuranceAI: vireo,
  insuranceLeads: vireo,
  euAiLeads: (d) => eu(d) && ai(d),
  billionLeads: billion,
  usAI: (d) => us(d) && ai(d),
  vireoLeads: vireo,
  aiMedian: ai,
};
function expected(kind, m, end) {
  const direct = recordPredicates[kind];
  const rows = cells.filter(
    (d) =>
      d.m >= m &&
      d.m <= end &&
      (direct ? d.band === 1 && direct(d) : !dimensions[kind] || dimensions[kind](d)),
  );
  const limit = {
    five: 5,
    usFive: 5,
    fiveLeads: 5,
    fourParticipants: 4,
    usThreeParticipants: 3,
    euTwoLeads: 2,
  }[kind];
  if (limit) return rows.sort(rank).slice(0, limit);
  if (kind !== "drop3") return rows;
  const removed = ids(
    rows
      .filter((d) => d.band === 1)
      .sort(rank)
      .slice(0, 3),
  );
  return rows.filter((d) => !removed.includes(d.id));
}

function investors(a, rows, includeParticipants) {
  const tally = new Map();
  for (const d of rows) {
    const names = new Set([
      ...(d.leads?.split("; ") ?? []),
      ...(includeParticipants ? ["North", "Beacon"] : []),
    ]);
    for (const name of names) tally.set(name, [...(tally.get(name) ?? []), d.id]);
  }
  assert.equal(a.lines.length, tally.size, "investor count");
  assert.deepEqual(a.lines.map((l) => l.name).sort(), [...tally.keys()].sort(), "investor identities");
  for (const l of a.lines) {
    assert.equal(l.value, tally.get(l.name).length, "one count per distinct round and reported name");
    assert.deepEqual([...l.ids].sort(), tally.get(l.name).sort(), "role-specific IDs");
  }
}

function checkCase(questions, from, to, compare, kind) {
  const a = ask(Array.isArray(questions) ? questions : [questions]);
  assert.ok(auditAnswer(data, a).valid, "source audit failed");
  const replay = answerFromPlan(data, [], JSON.parse(JSON.stringify(a.plan)));
  assert.deepEqual(replay.selection, a.selection, "replayed selection changed");
  assert.deepEqual(replay.now, a.now, "replayed totals changed");
  assert.deepEqual(replay.then, a.then, "replayed comparison changed");
  assert.equal(a.plan.f.from, from, "start month");
  assert.equal(a.plan.f.to, to, "end month");
  const duration = to - from + 1;
  const prev = a.plan.f.compareFrom ?? from - duration;
  assert.equal(prev < 0 ? null : prev, compare, "comparison start");
  const now = expected(kind, from, to),
    old = compare === null ? [] : expected(kind, compare, compare + duration - 1);
  const checkSide = (reported, rows, period) => {
    assert.equal(
      reported?.n,
      rows.reduce((n, d) => n + d.n, 0),
      period + " count",
    );
    assert.equal(cents(reported.cap), cap(rows), period + " source cents");
  };
  checkSide(a.now, now, "current");
  if (compare !== null) checkSide(a.then, old, "comparison");
  else assert.equal(a.then, undefined);
  if (["bridge", "counts", "euBridge", "drop3"].includes(kind)) {
    const metric = kind === "counts" ? (r) => r.reduce((n, d) => n + d.n, 0) : cap;
    assert.equal(a.plan.kind, "drivers");
    assert.equal(
      a.lines.reduce((n, l) => n + (kind === "counts" ? l.value : cents(l.value)), 0),
      metric(now) - metric(old),
      "bridge total",
    );
    const residual = a.lines.find((l) => l.name === "Under $100M");
    assert.ok(residual);
    assert.equal(
      kind === "counts" ? residual.value : cents(residual.value),
      metric(now.filter((d) => !d.band)) - metric(old.filter((d) => !d.band)),
      "aggregate residual",
    );
  }
  if (["counts", "count", "usCount", "usEarly"].includes(kind)) assert.equal(a.plan.f.measure, "n");
  if (kind?.endsWith("Leads") || kind?.endsWith("Participants"))
    investors(a, now, kind.endsWith("Participants"));
  if (["cyber", "five", "usFive", "strict", "billion", "usAI", "insuranceAI", "lake"].includes(kind)) {
    assert.deepEqual(a.lines.flatMap((l) => l.ids).sort(), ids(now), "line membership");
  }
  if (kind === "share") {
    assert.deepEqual(
      a.lines.map((x) => x.name),
      ["Technology"],
    );
    const techShare = (rows) => cap(rows.filter((d) => d.leaf === 0)) / cap(rows);
    assert.ok(Math.abs(100 * (techShare(now) - techShare(old)) - a.lines[0].value) < 1e-9);
  }
  if (kind === "flags")
    assert.deepEqual(
      a.lines.flatMap((l) => l.ids),
      ["r46-Vireo"],
    );
  if (kind === "median" || kind === "aiMedian") {
    const priced = now.filter((d) => d.post > 0).sort((x, y) => x.post - y.post);
    const middle = [priced[Math.floor((priced.length - 1) / 2)], priced[Math.floor(priced.length / 2)]];
    assert.deepEqual(a.lines.flatMap((l) => l.ids).sort(), ids(priced), "valuation sample");
    const median = (middle[0].post + middle[1].post) / 2;
    assert.equal(a.valuation?.median, median, "auditable median");
    assert.deepEqual([...new Set(a.valuation.middleIds)].sort(), [...new Set(ids(middle))]);
  }
  assert.deepEqual([...a.selection.ids].sort(), ids(now.filter((d) => d.band)), "selected IDs");
  assert.deepEqual([...a.selection.priorIds].sort(), ids(old.filter((d) => d.band)), "comparison IDs");
}
for (const [name, list, n] of [
  ["finance", finance, 30],
  ["follow-up", turns, 20],
  ["unsupported", blocked, 20],
]) {
  assert.equal(list.length, n);
  list.forEach((spec, i) => {
    const label = typeof spec === "string" ? spec : [spec[0]].flat().join(" → ");
    test("Ask controls · " + name + " " + (i + 1) + " · " + label, () => {
      if (typeof spec !== "string") return checkCase(...spec);
      assert.throws(
        () => ask([spec]),
        (e) => e instanceof AskError && e.message.length > 5,
      );
    });
  });
}

// These integration checks are separate from the frozen task denominator.
test("Release checks reconstruct ranking, pricing, role follow-up and both export scopes", () => {
  const report = verifyQuestionAudit(data, filters, [], "work/atlas-test");
  assert.deepEqual(report, { answers: 8, membership: 24, exports: 2, refusals: 3 });
  const typed = structuredClone(data);
  for (const d of typed.deals) d.type = d.stage === 0 ? "Seed Round" : "Early Stage VC";
  assert.equal(verifyQuestionAudit(typed, filters, [], "work/atlas-test").answers, 9);
  // Leave every ID, stage and amount intact. The independent source label disagrees.
  typed.deals.find((d) => d.stage === 0 && d.date.startsWith("2026-")).type = "Angel (individual)";
  assert.throws(() => verifyQuestionAudit(typed, filters, [], "work/atlas-test"), /independent source check/);
  const tampered = structuredClone(data);
  tampered.deals[0].id = tampered.deals.at(-1).id;
  assert.throws(() => verifyQuestionAudit(tampered, filters, [], "work/atlas-test"));
});

test("A post-exclusion ranking removes each period’s top two just once at selection, replay and follow-up", () => {
  const turns = ["What drove the change in funding?", "Exclude the two largest rounds", "Show top 3 rounds"];
  const top = ask(turns);
  const replay = answerFromPlan(data, [], JSON.parse(JSON.stringify(top.plan)));
  const leads = ask([...turns, "Who led those rounds?"]);
  const ranked = expected("records", 35, 46).sort(rank);
  const prior = expected("records", 23, 34).sort(rank);
  const omitted = ids([...ranked.slice(0, 2), ...prior.slice(0, 2)]);
  for (const a of [top, replay, leads]) {
    assert.deepEqual([...a.selection.excludedIds].sort(), omitted);
    assert.deepEqual([...a.selection.ids].sort(), ids(ranked.slice(2, 5)));
    assert.deepEqual([...a.selection.priorIds].sort(), ids(prior.slice(2, 5)));
    assert.ok(auditAnswer(data, a).valid);
  }
  investors(leads, ranked.slice(2, 5), false);
});

test("Investor ranking respects an explicit top-five scope in a single sentence and a narrowing follow-up", () => {
  const now = expected("five", 35, 46);
  const lead = ask(["Who were the leads of the five largest rounds?"]);
  investors(lead, now, false);
  assert.deepEqual([...lead.selection.ids].sort(), ids(now));
  const selectedAI = now.filter(ai);
  assert.ok(selectedAI.length > 0 && selectedAI.length < now.length);
  const refined = ask(["Show top 5 rounds", "Only AI", "Who led these rounds?"]);
  investors(refined, selectedAI, false);
  assert.deepEqual([...refined.selection.ids].sort(), ids(selectedAI));
});

test("A stale release, unknown record or duplicate cannot produce a plausible replay", () => {
  const original = ask(["Show me the top 5 rounds in 2025"]);
  for (const patch of [
    { release: "OTHER" },
    { ids: ["unknown"] },
    { ids: Array(2).fill(original.selection.ids[0]) },
    { ids: original.selection.priorIds },
  ]) {
    const plan = { ...original.plan, selected: { ...original.plan.selected, ...patch } };
    assert.throws(() => answerFromPlan(data, [], plan), AskError);
  }
});
