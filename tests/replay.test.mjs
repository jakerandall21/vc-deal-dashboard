import assert from "node:assert/strict";
import test from "node:test";
import { answer } from "../work/atlas-test/ask.js";
import { startingPlan } from "../work/atlas-test/askPlan.js";
import { answerWithSearch } from "../work/atlas-test/answerWithSearch.js";
import { validSnapshot } from "../work/atlas-test/answerSnapshot.js";
import { fixedAnswer, replay } from "../work/atlas-test/replay.js";
import { applyEdit, initialWorkspace, Validation } from "../work/pilot-test/lib/workspace.js";

const base = startingPlan(
  {
    from: 12,
    to: 12,
    compareFrom: 0,
    gran: "month",
    measure: "cap",
    geo: null,
    stage: null,
    band: null,
    branch: null,
    leaf: null,
  },
  "all",
);

function fixture() {
  const months = Array.from({ length: 13 }, (_, m) => new Date(Date.UTC(2024, m)).toISOString().slice(0, 7));
  const meta = {
    months,
    dataEnd: months.at(-1),
    preliminaryFrom: "2025-01",
    runId: "SYNTHETIC",
    dealFloor: 100,
    geos: [{ id: "us", name: "United States" }],
    stages: [{ id: "seed", name: "Seed" }],
    bands: [
      { id: "ge100", name: "$100M+" },
      { id: "low", name: "Under $100M" },
    ],
    branches: [{ id: "tech", name: "Technology" }],
    leaves: [{ id: "sw", name: "Business & productivity software", branch: "tech" }],
  };
  const deals = [],
    cells = [];
  for (const m of [0, 12]) {
    const dims = { m, geo: 0, stage: 0, leaf: 0 };
    for (const [i, company] of ["Aster", "Briar", "Cedar", "Dahlia", "Elm", "Fir", "Grove"].entries()) {
      const size = 700 - (m ? i : 6 - i) * 100;
      cells.push({ ...dims, n: 1, cap: size, band: 0 });
      deals.push({
        ...dims,
        size,
        id: m + "-" + i,
        date: months[m] + "-01",
        company,
        companyId: "c" + i,
        desc: i < 3 ? "Insurance software for commercial underwriting" : "Retail payments",
        verticals: i % 2 ? "AI" : null,
        leads: i % 2 ? "Lake" : "Pond",
        investors: "Meadow",
        post: size * 3,
        pre: size * 2,
      });
    }
    cells.push({ ...dims, n: 2, cap: 50, band: 1 });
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
      ...Object.fromEntries(["m", "n", "cap", ...dims].map((key) => [key, cells.map((cell) => cell[key])])),
    };
  }
  return { meta, deals, cubes };
}

const ask = (data, q, previous) => answerWithSearch(data, [], base, q, previous?.plan);
const save = (data, a) => fixedAnswer(data, a, "Diligence");
const teamSave = (view) =>
  applyEdit(initialWorkspace(), { type: "save", space: "team", view }).spaces[0].views[0];
const roundTrip = (x) => JSON.parse(JSON.stringify(x));

test("A fixed team answer retains both sets of five IDs across follow-ups and JSON persistence", async () => {
  const data = fixture();
  const ranked = await ask(data, "Top 5 rounds");
  const leads = await ask(data, "Who led these rounds?", ranked);
  const view = teamSave(await save(data, leads));
  assert.equal(view.months, 0);
  assert.equal(view.lag, 12);
  assert.equal(view.snapshot.retrieval, "exact");
  assert.deepEqual(view.snapshot.plan.selected.ids, ["12-0", "12-1", "12-2", "12-3", "12-4"]);
  assert.deepEqual(view.snapshot.plan.selected.priorIds, ["0-6", "0-5", "0-4", "0-3", "0-2"]);
  const copy = roundTrip(view.snapshot);
  copy.plan.f = Object.fromEntries(Object.entries(copy.plan.f).reverse());
  const restored = await replay(data, [], copy);
  assert.deepEqual(roundTrip(restored), roundTrip(leads));
  assert.equal((await save(data, restored)).snapshot.digest, view.snapshot.digest);
  const narrower = await ask(data, "Only AI", restored);
  assert.deepEqual(narrower.selection.ids, ["12-1", "12-3"]);
  assert.deepEqual(narrower.selection.priorIds, ["0-5", "0-3"]);
  assert.deepEqual(
    (await replay(data, [], (await save(data, narrower)).snapshot)).selection,
    narrower.selection,
  );
});

test("Removing two rounds before ranking three freezes both exclusions and never subtracts twice", async () => {
  const data = fixture();
  const original = await ask(data, "What drove the change in funding?");
  const cut = await ask(data, "Exclude the two largest rounds", original);
  const ranked = await ask(data, "Top 3 rounds", cut);
  const { snapshot } = await save(data, ranked);
  assert.deepEqual(snapshot.plan.removed.ids, ["12-0", "12-1"]);
  assert.deepEqual(snapshot.plan.removed.priorIds, ["0-6", "0-5"]);
  const restored = await replay(data, [], roundTrip(snapshot));
  assert.deepEqual(restored.selection.ids, ["12-2", "12-3", "12-4"]);
  assert.deepEqual(restored.now, { n: 3, cap: 1200 });
  assert.deepEqual(restored.then, { n: 3, cap: 1200 });
  assert.deepEqual(restored.selection.market, { n: 7, cap: 1550 });
  const missingIds = structuredClone(snapshot);
  delete missingIds.plan.removed;
  assert.equal(validSnapshot(missingIds), false);
});

test("A product screen stores a normalized plan, without URLs or source passages, and replays in its own mode", async () => {
  const data = fixture(),
    question = "Find companies building insurance software";
  for (const a of [await ask(data, question), answer(data, [], base, question)]) {
    const view = teamSave(await save(data, a));
    assert.equal(view.snapshot.retrieval, "local");
    assert.doesNotMatch(view.query, /insurance|topic|company|question|id=/i);
    assert.doesNotMatch(
      JSON.stringify(view),
      /commercial underwriting|Find companies|Aster|investors|post|size/i,
    );
    const restored = await replay(data, [], roundTrip(view.snapshot));
    assert.deepEqual(restored.lines, a.lines);
    assert.equal(restored.now.n, 3);
    await assert.rejects(replay(data, [], { ...view.snapshot, retrieval: "hybrid" }), /unavailable/);
  }
});

test("A missing historical peer anchor leaves the earlier window unavailable on both save and replay", async () => {
  const data = fixture();
  data.deals[0].company = "Former";
  data.deals[0].companyId = "former";
  const a = await ask(data, "Find companies similar to Aster");
  assert.equal(a.then, undefined);
  assert.match(a.basis, /peer comparison is unavailable/);
  const restored = await replay(data, [], teamSave(await save(data, a)).snapshot);
  assert.equal(restored.then, undefined);
  assert.equal(restored.basis, a.basis);
  const changed = structuredClone(data);
  changed.deals[7].desc += ".";
  await assert.rejects(replay(changed, [], (await save(data, a)).snapshot), /changed/);
});

test("Release, row, and cell changes with unchanged headline totals still withhold the saved answer", async () => {
  const data = fixture();
  const { snapshot } = await save(data, await ask(data, "Top 5 rounds"));
  for (const patch of [
    (d) => (d.meta.runId = "NEW"),
    (d) => (d.meta.preliminaryFrom = "2025-02"),
    (d) => d.deals.pop(),
    (d) => (d.deals[0].desc = "Corrected evidence"),
    (d) => (d.deals[7].post += 1),
    (d) => {
      d.cubes.tgs.cap[0] += 1;
      d.cubes.tgs.cap[1] -= 1;
    },
  ]) {
    const changed = structuredClone(data);
    patch(changed);
    await assert.rejects(replay(changed, [], snapshot), Error);
  }
  const invalid = await ask(data, "Top 5 rounds");
  invalid.now.cap += 1;
  await assert.rejects(save(data, invalid), /source check/);
});

test("Valid-looking changes to filters, ranking, IDs, and digest cannot silently substitute a result", async () => {
  const data = fixture();
  const { snapshot } = await save(data, await ask(data, "Top 5 rounds"));
  for (const patch of [
    (s) => (s.plan.f.geo = 0),
    (s) => (s.plan.f.measure = "n"),
    (s) => (s.plan.take = 4),
    (s) => s.plan.selected.ids.reverse(),
    (s) => (s.plan.selected.priorIds[0] = "0-0"),
    (s) => (s.digest = "a".repeat(64)),
  ]) {
    const changed = structuredClone(snapshot);
    patch(changed);
    assert.equal(validSnapshot(changed), true);
    await assert.rejects(replay(data, [], changed), /changed|source|withheld/);
  }
});

test("Only small typed plans can enter a team workspace, with fixed dates and measure bound to the answer", async () => {
  const data = fixture();
  const view = await save(data, await ask(data, "Top 5 rounds"));
  for (const patch of [
    (s) => (s.version = 9),
    (s) => (s.digest = "malformed"),
    (s) => (s.retrieval = "unspecified"),
    (s) => (s.question = "Never persist raw chat"),
    (s) => (s.plan.f.untrusted = "not a dimension"),
    (s) => (s.plan.f.geo = NaN),
    (s) => (s.plan.f.compareFrom = 12),
    (s) => (s.plan.take = 26),
    (s) => (s.plan.topic = "<strong>html</strong>"),
    (s) => (s.plan.topic = "hidden\u202e"),
    (s) => (s.plan.topic = "a".repeat(241)),
    (s) => s.plan.selected.ids.push("12-0"),
    (s) => (s.plan.selected.limit = 1),
    (s) => (s.plan.selected.priorIds[0] = "12-0"),
    (s) => (s.plan.selected.release = "elsewhere"),
    (s) => (s.plan.selected.ids[0] = "../escape"),
    (s) => (s.plan.selected.source = "Raw row"),
    (s) => (s.plan.drop = 2),
    (s) => Object.assign(s.plan, JSON.parse('{"__proto__":{"extra":true}}')),
    (s) => Object.assign(s.plan, { lens: "custom", f: { ...s.plan.f, omit: ["deal/12-1", "deal/12-1"] } }),
    (s) =>
      Object.assign(s.plan.selected, {
        by: "companies",
        ids: Array.from({ length: 100 }, (_, i) => i + "a".repeat(84)),
      }),
  ]) {
    const copy = structuredClone(view);
    patch(copy.snapshot);
    assert.equal(validSnapshot(copy.snapshot), false, String(patch));
    assert.throws(() => teamSave(copy), Validation);
  }
  for (const query of [
    view.query + "&topic=exfil",
    view.query.replace("ms=cap", "ms=n"),
    view.query.replace("SYNTHETIC", "UNAVAILABLE"),
    view.query.replaceAll("-01", "-02"),
  ])
    assert.throws(() => teamSave({ ...view, query }), Validation);
  assert.throws(() => teamSave({ ...view, months: 1 }), Validation);
});

test("An unavailable or mismatched semantic index cannot silently replace a saved hybrid screen", async (t) => {
  const data = fixture();
  data.meta.runId = "MOCK";
  const calls = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      release: "MOCK",
      ids: data.deals.map((d) => d.id),
      scores: data.deals.map(() => 0.5),
    }),
  );
  const query = "Find companies building insurance software";
  const result = await ask(data, query);
  const { snapshot } = await save(data, result);
  assert.equal(snapshot.retrieval, "hybrid");
  assert.deepEqual((await replay(data, [], snapshot)).selection, result.selection);
  assert.equal(calls.mock.callCount(), 2);
  for (const {
    arguments: [uri, init],
  } of calls.mock.calls) {
    assert.equal(uri, "/api/semantic");
    assert.deepEqual(JSON.parse(init.body), { release: "MOCK", topic: result.plan.topic });
  }
  calls.mock.mockImplementation(async () =>
    Response.json({
      release: "MOCK",
      ids: data.deals.map((d) => d.id).reverse(),
      scores: data.deals.map(() => 0.5),
    }),
  );
  await assert.rejects(replay(data, [], snapshot), /unavailable/);
  calls.mock.mockImplementation(async () => new Response("", { status: 503 }));
  await assert.rejects(replay(data, [], snapshot), /unavailable/);
  const fallback = await ask(data, query);
  const local = await save(data, fallback);
  assert.equal(local.snapshot.retrieval, "local");
  const count = calls.mock.callCount();
  await replay(data, [], local.snapshot);
  assert.equal(calls.mock.callCount(), count);
});
