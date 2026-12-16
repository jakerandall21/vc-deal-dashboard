import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { answer } from "../work/atlas-test/ask.js";
import { startingPlan } from "../work/atlas-test/askPlan.js";
import { answerWithSearch, retrievalMode } from "../work/atlas-test/answerWithSearch.js";
import { fixedAnswer, replay } from "../work/atlas-test/replay.js";
import { discover } from "../work/atlas-test/askSearch.js";
import { issuerLinks } from "../work/atlas-test/evidence.js";
import { auditAnswer, inspectIssuer, validQuote } from "../work/atlas-test/askEvidence.js";
import { conflictChecks } from "./relevance/conflicts.mjs";
import { searches } from "./relevance/questions.mjs";
import { corpus, labels, probes, score } from "./relevance/gold.mjs";

// Frozen top 5 Deal IDs returned by retrieve(corpus, corpus, query) on 93c61ee.
// No source data, generated text or model outputs are required by this suite.
const original = JSON.parse(readFileSync(new URL("./relevance/baseline-top5.json", import.meta.url)));
const questions = searches.map(([q]) => [q, q]);
const variants = Object.entries(probes).map(([n, q]) => [searches[Number(n) - 1][0], q]);

function evaluate(pairs, offset) {
  const modes = ["original", "lexical", "fusion", "rerank"];
  const pooled = [];
  for (const [i, [truth, query]] of pairs.entries()) {
    for (const mode of modes) {
      const hits =
        mode === "original" ? null : discover(corpus, corpus, query, false, 2, mode).matches.slice(0, 5);
      const ids = hits ? hits.map((h) => h.deal.id) : original[i + offset];
      if (mode === "rerank") {
        for (const hit of hits) {
          assert.ok(
            hit.source && validQuote(hit.deal, hit.source),
            "Displayed passage must match the cited field",
          );
        }
      }
      const blind = createHash("sha256")
        .update(JSON.stringify([query, ids]))
        .digest("hex");
      pooled.push({ blind, mode, truth, query, ids });
    }
  }
  // Lock labels before scoring. A shuffled pool avoids scoring in method order.
  // Neither the builder's confidence nor the method label reaches the judge.
  const judged = pooled
    .sort((a, b) => a.blind.localeCompare(b.blind))
    .map((row) => ({ ...row, ...score(row.truth, row.ids) }));
  return Object.fromEntries(
    modes.map((m) => {
      const rows = judged.filter((r) => r.mode === m);
      const supported = rows.reduce((n, r) => n + r.supported, 0);
      const ndcg = rows.reduce((n, r) => n + r.ndcg, 0) / rows.length;
      const delta = rows.map(
        (r) => r.ndcg - judged.find((b) => b.mode === "original" && b.query === r.query).ndcg,
      );
      const record = [1, 0, -1].map((sign) => delta.filter((v) => Math.sign(v) === sign).length);
      return [m, { supported, ndcg, winTieLoss: record }];
    }),
  );
}

test("Discovery relevance under a fixed 150-slot budget with missing ranks counted as misses", (t) => {
  assert.equal(questions.length, 30);
  assert.equal(corpus.length, 180);
  assert.equal(labels.size, 30);
  assert.equal(original.length, questions.length + variants.length);
  assert.equal(new Set(corpus.map((d) => d.id)).size, corpus.length);
  for (const group of labels.values()) assert.ok(group.size >= 5);
  const result = evaluate(questions, 0);
  t.diagnostic(JSON.stringify(result));
  assert.equal(result.original.supported, 136);
  assert.ok(result.rerank.supported >= result.original.supported);
  assert.ok(result.rerank.supported >= 135, "Fewer than 90% of the top-five slots had supported evidence");
});
test("A separate ten paraphrases improve on the prior exact-word control", (t) => {
  assert.equal(variants.length, 10);
  const result = evaluate(variants, questions.length);
  t.diagnostic(JSON.stringify(result));
  assert.equal(result.original.supported, 10);
  assert.ok(result.rerank.supported > result.original.supported);
  assert.ok(result.rerank.ndcg > result.original.ndcg);
});
const conflicts = conflictChecks({
  answer,
  startingPlan,
  issuerLinks,
  auditAnswer,
  inspectIssuer,
  validQuote,
});
assert.equal(conflicts.length, 20);
for (const [description, verify] of conflicts) test(description, verify);

function workspace() {
  const filters = {
    from: 2,
    to: 2,
    gran: "month",
    measure: "cap",
    geo: null,
    stage: null,
    band: null,
    branch: null,
    leaf: null,
  };
  const meta = {
    months: ["2025-01", "2025-02", "2025-03"],
    dataEnd: "2025-03",
    preliminaryFrom: "2025-04",
    runId: "SYNTHETIC",
    dealFloor: 100,
    branches: [{ id: "tech", name: "Technology" }],
    leaves: [{ id: "sw", branch: "tech", name: "Business & productivity software" }],
    geos: [{ id: "us", name: "United States" }],
    stages: [{ id: "early", name: "Early Stage" }],
    bands: [
      { id: "small", name: "Under $100M" },
      { id: "ge100", name: "$100M+" },
    ],
  };
  const deals = corpus.map((d) => ({ ...d, geo: 0, stage: 0, leaf: 0, country: "US" }));
  const cubes = {};
  const dims = {
    it: ["leaf", "stage"],
    ig: ["leaf", "geo"],
    is: ["leaf", "band"],
    tgs: ["stage", "geo", "band"],
  };
  for (const [key, fields] of Object.entries(dims)) {
    cubes[key] = {
      dims: fields,
      m: [2],
      cap: [deals.reduce((s, d) => s + d.size, 0)],
      n: [deals.length],
      ...Object.fromEntries(fields.map((k) => [k, [k === "band" ? 1 : 0]])),
    };
  }
  const data = { meta, cubes, deals };
  const base = startingPlan(filters, "all");
  return { data, base };
}

function inspect(data, result, truth) {
  assert.equal(result.plan.kind, "companies", truth);
  const audit = auditAnswer(data, result);
  assert.equal(audit.valid, true, truth + " " + audit.reason);
  const ids = result.lines.flatMap((l) => l.ids);
  const selected = new Set(ids);
  // The corpus has one company per financing, all in a single month.
  const rows = data.deals.filter((d) => selected.has(d.id));
  assert.deepEqual(result.now, { n: rows.length, cap: rows.reduce((t, d) => t + d.size, 0) }, truth);
  assert.equal(ids.length, rows.length);
  for (const candidate of result.related) {
    assert.equal(candidate.value, 0);
    assert.ok(
      candidate.ids.every((id) => !selected.has(id)),
      truth,
    );
  }
  return {
    confirmed: score(truth, ids),
    shortlist: score(truth, [...ids, ...result.related.flatMap((l) => l.ids)]),
  };
}
const prompt = (query) => "Find companies building " + query;
function summary(values) {
  return {
    supported: values.reduce((n, v) => n + v.supported, 0),
    ndcg: values.reduce((n, v) => n + v.ndcg, 0) / values.length,
  };
}
test("Product discovery survives question planning, row selection and citation audit", (t) => {
  const { data, base } = workspace();
  for (const pairs of [questions, variants]) {
    const verified = pairs.map(([truth, query]) =>
      inspect(data, answer(data, [], base, prompt(query)), truth),
    );
    const matched = summary(verified.map((v) => v.confirmed));
    t.diagnostic(JSON.stringify({ queries: pairs.length, matched }));
    assert.ok(pairs === questions ? matched.supported >= 143 : matched.supported >= 48);
  }
});

// This test needs the local encoder and its compiled server functions. It never
// opens the release index. Run ATLAS_TEST_DENSE=1 node --test tests/askRelevance.test.mjs
// after npm test and compiling src/server/vectorIndex.ts to work/model-compile.
if (process.env.ATLAS_TEST_DENSE === "1")
  test("Sealed BGE and cross-encoder index, evidence ranking and related leads", async (t) => {
    const { buildIndex, sealIndex, unsealIndex, similarities, pairRanks } = await import(
      "../work/model-compile/server/vectorIndex.js"
    );
    const { attachScores } = await import("../work/atlas-test/dense.js");
    const { data, base } = workspace();
    data.meta.runId = "SYNTHETIC_DENSE";
    const { index } = await buildIndex(data.meta.runId, data.deals);
    t.mock.method(globalThis, "fetch", async (url, init) => {
      assert.equal(url, "/api/semantic");
      const { topic } = JSON.parse(init.body);
      return Response.json({
        release: active.release,
        ids: active.ids,
        scores: await similarities(active, topic),
        ranks: await pairRanks(active, topic, await similarities(active, topic)),
      });
    });
    const secret = Buffer.alloc(32, 8).toString("base64");
    const sealed = sealIndex(index, secret);
    const active = unsealIndex(sealed, secret);
    assert.deepEqual(
      active.ids,
      data.deals.map((d) => d.id),
    );
    const invalid = Buffer.from(sealed);
    invalid[invalid.length - 1] ^= 1;
    assert.throws(() => unsealIndex(invalid, secret));
    const bind = async (rows, topic) => {
      const sims = await similarities(active, topic);
      const pairs = rows.map((d, i) => [d.id, sims[i]]);
      attachScores(rows, topic, new Map(pairs));
      return pairs;
    };
    for (const pairs of [questions, variants]) {
      const runs = [];
      for (const [truth, query] of pairs) {
        const rows = data.deals.slice();
        const sorted = (await bind(rows, query)).sort((a, b) => b[1] - a[1]);
        const metrics = {
          dense: score(
            truth,
            sorted.map(([id]) => id),
          ),
        };
        for (const mode of ["fusion", "rerank"]) {
          const { matches } = discover(rows, rows, query, false, 2, mode);
          metrics[mode] = score(
            truth,
            matches.map((h) => h.deal.id),
          );
        }
        const question = prompt(query);
        const result = await answerWithSearch(data, [], base, question);
        assert.equal(retrievalMode(result), "hybrid", query);
        runs.push({ ...metrics, ...inspect(data, result, truth) });
      }
      const result = Object.fromEntries(Object.keys(runs[0]).map((m) => [m, summary(runs.map((r) => r[m]))]));
      t.diagnostic(JSON.stringify({ queries: pairs.length, result }));
      assert.ok(pairs === questions ? result.confirmed.supported >= 143 : result.confirmed.supported >= 48);
    }
  });

test("Search sends only the topic and release and fails closed on fixed hybrid replay", async (t) => {
  const { data, base } = workspace();
  const release = "SYNTHETIC_SEARCH";
  data.meta.runId = release;
  const ids = data.deals.map((d) => d.id);
  const scores = ids.map(() => 0.1);
  const reply = { release, ids, scores };
  const requests = [];
  let respond = () => Response.json(reply);
  t.mock.method(globalThis, "fetch", (url, init) => {
    requests.push({ url, ...init });
    return respond();
  });
  const exact = await answerWithSearch(data, [], base, "Show the top 5 rounds");
  assert.equal(retrievalMode(exact), "exact");
  assert.equal(requests.length, 0);
  const topic = "invoice factoring";
  const ask = () => answerWithSearch(data, [], base, prompt(topic));
  const result = await ask();
  assert.equal(retrievalMode(result), "hybrid");
  assert.equal(requests.length, 1);
  const [req] = requests;
  assert.equal(req.url, "/api/semantic");
  assert.equal(req.method, "POST");
  assert.equal(req.redirect, "error");
  assert.equal(req.cache, "no-store");
  assert.deepEqual(JSON.parse(req.body), { release, topic });
  const view = await fixedAnswer(data, result, "Factoring screen");
  const serialized = JSON.stringify(view);
  assert.ok(!serialized.includes(prompt(topic)));
  assert.ok(!serialized.includes(result.lines[0].evidence));
  const snapshot = JSON.parse(serialized).snapshot;
  const copy = await replay(data, [], snapshot);
  assert.deepEqual(copy.selection, result.selection);
  assert.deepEqual(copy.now, result.now);
  for (const invalid of [
    () => Response.json({}, { status: 401 }),
    () => Response.json({ ...reply, release: "SYNTHETIC_STALE" }),
    () => Response.json({ ...reply, ids: ids.slice().reverse() }),
    () => Response.json({ ...reply, ranks: scores.slice(1) }),
    () => Response.json({ ...reply, ranks: [-1, ...scores.slice(1)] }),
    () => Response.json({ ...reply, ranks: ["0.5", ...scores.slice(1)] }),
    () => Response.json({ ...reply, scores: scores.slice(1) }),
    () => Response.json({ ...reply, scores: [1.1, ...scores.slice(1)] }),
  ]) {
    respond = invalid;
    const fallback = await ask();
    assert.equal(retrievalMode(fallback), "local");
    inspect(data, fallback, topic);
    await assert.rejects(replay(data, [], snapshot), /unavailable/);
  }
});

// Adversarial follow-up cases. Keep these out of the discovery denominator.
// Each description is judged in isolation. A near miss can stay in Related,
// never in the documented financial results.
test("Product evidence distinguishes provider, buyer, timing, feature and negation scope", () => {
  const probes = [
    ["merchant payment processors", "Designs processors and payment cards for banks.", 0],
    ["merchant payment processors", "We do not process payments for merchants.", 0],
    ["robots handling goods in warehouses", "Warehouse security robots track intruders.", 0],
    ["payment processing", "We make semiconductor processors for mobile payment terminals.", 0],
    [
      "insurance software",
      "We build retail analytics software. We also advise insurance providers on credit.",
      0,
    ],
    ["insurance software", "Venture investor focused on insurance software companies.", 0],
    ["insurance software", "Training for users of insurance software.", 0],
    [
      "insurance software",
      "The founders formerly developed insurance software. The new business builds a food delivery app.",
      0,
    ],
    ["insurance software", "Insurance software is no longer offered.", 0],
    ["insurance software", "Insurance software was discontinued in 2021.", 0],
    ["insurance software", "Exited insurance software to focus on core banking.", 0],
    ["insurance software", "Manufactures office furniture purchased by insurance software companies.", 0],
    ["payments for merchants", "Payments platform for e-commerce merchants.", 1],
    [
      "payments for merchants",
      "Provides analytics for merchants. Its founders have experience with payments.",
      0,
    ],
    ["claims processing", "Cloud software for insurance claims processing.", 1],
    ["claims processing", "Insurance claims workflow statistics.", 0],
    ["AI for hospitals", "AI software used by hospitals for chest scans.", 1],
    ["AI for hospitals", "Provides meal delivery to hospitals. Future plans include AI.", 0],
    [
      "clinical trial software",
      "Device manufacturer that outsources clinical trials to a software provider.",
      0,
    ],
    ["hospital software", "No-code software for scheduling in hospitals.", 1],
    ["cloud security", "Cloud security for customers without dedicated security staff.", 1],
    ["digital health", "Digital health services for people without insurance.", 1],
    ["fraud detection", "Product detects card fraud in real time.", 1],
    ["credit risk scoring", "Commercial credit scoring to identify risk.", 1],
    ["insurer claims automation", "We automate the settlement of insurance claims.", 1],
    ["robotic surgery", "Medical robotics for surgery.", 1],
    ["supply chain visibility", "Provides supply chain tracking and visibility.", 1],
    [
      "supply chain visibility",
      "Worker recruiting for the supply chain sector. Clients gain visibility into hiring plans.",
      0,
    ],
    ["warehouse robots", "Warehouse management software. Robots are not included.", 0],
    ["warehouse robots", "Manufactures industrial robot arms for warehouses.", 1],
  ];

  assert.equal(probes.length, 30);
  for (const [query, desc, supported] of probes) {
    const rows = [{ ...corpus[0], desc, synopsis: null }];
    const { matches } = discover(rows, rows, query, false, 2);
    assert.equal(matches.length, supported, query + " — " + desc);
    if (supported) assert.ok(validQuote(rows[0], matches[0].source));
  }
});
