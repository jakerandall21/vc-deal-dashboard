import test from "node:test";
import assert from "node:assert/strict";
import { answer } from "../work/atlas-test/ask.js";
import { startingPlan } from "../work/atlas-test/askPlan.js";
import {
  auditAnswer,
  inspectIssuer,
  validQuote,
  sourceCells,
  exportEvidence,
} from "../work/atlas-test/askEvidence.js";

function evidenceFixture() {
  const months = Array.from({ length: 13 }, (_, i) => new Date(Date.UTC(2024, i)).toISOString().slice(0, 7));
  const meta = {
    months,
    dataEnd: "2025-01",
    preliminaryFrom: "2025-01",
    dealFloor: 100,
    runId: "SYNTHETIC",
    geos: [{ id: "us", name: "United States" }],
    bands: [
      { id: "ge100", name: "$100M+" },
      { id: "low", name: "Under $100M" },
    ],
    stages: [{ id: "seed", name: "Seed" }],
    branches: [{ id: "tech", name: "Technology" }],
    leaves: [{ id: "sw", name: "Business & productivity software", branch: "tech" }],
  };
  const cells = [],
    deals = [];
  for (const m of [0, 12]) {
    for (const [i, company] of ["Arbor", "Birch", "Cedar"].entries()) {
      const cap = [m ? 250 : 200, 125, 100][i];
      const common = { m, leaf: 0, stage: 0, geo: 0 };
      cells.push({ ...common, band: 0, n: 1, cap });
      deals.push({
        ...common,
        id: m + "-" + i,
        date: months[m] + "-09",
        company,
        companyId: "company" + i,
        leads: i < 2 ? "Oak" : "Pine",
        size: cap,
        pre: 100,
        post: [800, 400, null][i],
        desc: i === 0 ? "Insurance software for insurers" : "Retail payments.",
      });
    }
    cells.push({ m, stage: 0, geo: 0, leaf: 0, band: 1, cap: 40, n: 2 });
  }
  const cubes = {};
  for (const [key, dims] of Object.entries({
    it: ["leaf", "stage"],
    ig: ["leaf", "geo"],
    is: ["leaf", "band"],
    tgs: ["stage", "geo", "band"],
  })) {
    cubes[key] = {
      dims,
      ...Object.fromEntries(["m", "n", "cap", ...dims].map((k) => [k, cells.map((c) => c[k])])),
    };
  }
  const f = {
    from: 12,
    to: 12,
    compareFrom: 0,
    gran: "month",
    measure: "cap",
    geo: null,
    stage: null,
    band: null,
    leaf: null,
    branch: null,
  };
  return { data: { meta, cubes, deals }, f };
}
const { data, f } = evidenceFixture();
const ask = (q, prev) => answer(data, [], startingPlan(f, "all"), q, prev?.plan);
const valid = (a) => assert.equal(auditAnswer(data, a).valid, true);
const invalid = (a) => {
  assert.equal(auditAnswer(data, a).valid, false);
  assert.throws(() => exportEvidence(data, a, "results"));
};

test("Evidence separates gross source cells from eligible IDs, excluded rounds, and the aggregate remainder", () => {
  const initial = ask("What drove the change in funding?");
  valid(initial);
  const drop = ask("Exclude the largest 2 rounds", initial);
  const audit = auditAnswer(data, drop);
  assert.ok(audit.valid);
  assert.deepEqual(audit.book.current.selectedTotal, { cap: 100, n: 1 });
  assert.deepEqual(audit.book.current.outside, { cap: 40, n: 2 });
  assert.deepEqual(audit.book.current.excluded, { cap: 375, n: 2 });
  assert.deepEqual(audit.book.current.global, { cap: 515, n: 5 });
  assert.deepEqual(audit.book.previous.global, { cap: 465, n: 5 });
  assert.equal(sourceCells(data, f).length, 4);
  assert.equal(exportEvidence(data, drop, "cells").length, 9);
  valid(ask("What drove the change in January 2024?"));
  valid(ask("What was funding in January 2025?"));
});

test("Industry share uses the leaf cube for every branch and ties both denominators to market", () => {
  const a = ask("Show industry share");
  assert.equal(a.plan.kind, "industries");
  const audit = auditAnswer(data, a);
  assert.ok(audit.valid);
  assert.equal(audit.book.current.industries[0].net.cap, 515);
  assert.equal(audit.book.previous.industries[0].net.cap, 465);
  assert.equal(exportEvidence(data, a, "cells")[1][1], "IT");
  assert.equal(a.lines[0].value, 0);
  a.lines[0].value = 0.01;
  invalid(a);
});

test("Selected financing IDs and full matching IDs stay distinct across follow-ups and exports", () => {
  const top = ask("Show the top 2 rounds");
  const leads = ask("Who led these rounds?", top);
  valid(top);
  valid(leads);
  assert.equal(exportEvidence(data, leads, "selection").length, 5);
  assert.equal(exportEvidence(data, leads, "matches").length, 7);
  assert.equal(leads.lines[0].name, "Oak");
  const changed = structuredClone(leads);
  changed.lines[0].name = "Pine";
  invalid(changed);
  const old = structuredClone(leads);
  old.selection.release = "obsolete";
  invalid(old);
  const misleading = structuredClone(leads);
  misleading.coverage = "All Sizes";
  invalid(misleading);
  const wrong = structuredClone(leads);
  wrong.selection.ids[0] = wrong.selection.priorIds[0];
  invalid(wrong);
  const missing = structuredClone(top);
  missing.lines.pop();
  invalid(missing);
});

test("Post-money calculations expose both central observations and reject changed values", () => {
  const a = ask("What is the median post-money valuation?");
  valid(a);
  assert.equal(a.valuation.median, 600);
  assert.equal(a.valuation.missing, 1);
  assert.deepEqual(a.valuation.middleIds, ["12-1", "12-0"]);
  const bad = structuredClone(a);
  bad.valuation.median = 601;
  invalid(bad);
  const flags = ask("Show valuation discrepancies");
  valid(flags);
  flags.lines[0].value++;
  invalid(flags);
});

test("Product claims require literal evidence from the named release record", () => {
  const a = ask("Find insurance software companies");
  valid(a);
  const line = a.lines[0],
    d = data.deals.find((d) => d.id === line.source.id);
  assert.ok(validQuote(d, line.source));
  assert.ok(!validQuote(d, { ...line.source, end: 0 }));
  assert.ok(!validQuote(d, { ...line.source, field: "id", quote: d.id, start: 0, end: d.id.length }));
  const changed = structuredClone(a);
  changed.lines[0].name = "Birch";
  invalid(changed);
  const altered = structuredClone(a);
  altered.lines[0].evidence += " — Unsubstantiated settlement claim";
  invalid(altered);
  line.source.quote = "Unsubstantiated settlement claim";
  invalid(a);
});

test("Issuer announcements preserve separate amounts, components, valuation bases and currencies", () => {
  const d = { size: 200, pre: 500, post: 700 };
  const source = { amount: 220, valuation: 705, basis: "post", qualifier: "" };
  assert.deepEqual(inspectIssuer(d, source), { status: "different", delta: 20, valuationDelta: 5 });
  assert.equal(inspectIssuer(d, { ...source, amount: 200 }).status, "same");
  for (const fields of [{ component: true }, { qualifier: "~" }, { currency: "EUR" }]) {
    const result = inspectIssuer(d, { ...source, ...fields });
    assert.equal(result.status, "separate");
    assert.equal(result.delta, null);
  }
  assert.equal(inspectIssuer(d, { ...source, currency: "EUR" }).valuationDelta, null);
  assert.equal(d.size, 200);
});
