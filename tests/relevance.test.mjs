import test from "node:test";
import assert from "node:assert/strict";
import { discover, entityName, excerpt, retrieve } from "../work/atlas-test/askSearch.js";
import { attachScores } from "../work/atlas-test/dense.js";

const round = (id, desc, extra = {}) => ({
  id: String(id),
  company: "Company " + id,
  companyId: "c" + id,
  date: "2025-01-14",
  m: 0,
  size: 185,
  desc,
  ...extra,
});

test("Claims processing is evidence for discovery but cannot establish settlement", () => {
  const rows = [
    round(1, "Insurance software that automates claims processing for insurance carriers."),
    round(2, "Insurance software that settles claims for carriers."),
    round(3, "Insurance provider.", {
      synopsis: "New investor develops a claims settlement product for carriers.",
    }),
    round(4, "No claims settlement product available.", { keywords: "claims settlement" }),
    round(5, "Freight carrier billing."),
  ];
  const { matches, related } = discover(rows, rows, "helping carriers settle policyholder losses");
  assert.deepEqual(
    matches.map((x) => x.deal.id),
    ["2"],
  );
  assert.ok(related.find((x) => x.deal.id === "1" && x.missing.includes("settlement")));
  assert.ok(!related.some((x) => x.deal.id === "4"));
  for (const hit of matches.concat(related)) {
    const { field, start, end, quote } = hit.source;
    assert.equal(quote, hit.deal[field].slice(start, end));
    assert.ok(excerpt(hit).includes(quote));
  }
  assert.equal(retrieve(rows, rows, "automate claims processing for insurers").length, 1);
});

test("Only one affirmative, in-scope product field can support the declared match", () => {
  const rows = [
    round(1, "Software for retail lenders.", { keywords: "insurance" }),
    round(2, "Insurance analytics without software.", { verticals: "Insurance software" }),
    round(3, null, { company: "Insurance Software", synopsis: "Partners invested in insurance software." }),
    round(4, "Insurance software built for carriers.", { m: 3, date: "2025-04-17" }),
    round(5, "Logiciel Européen. Software for insurers."),
    round(6, "Insurance software built for carriers."),
  ];
  const { matches } = discover(rows, rows.slice(0, -1), "insurance software", false, 2);
  assert.deepEqual(
    matches.map((x) => x.deal.id),
    ["5"],
  );
  assert.equal(matches[0].source.field, "desc");
  assert.equal(excerpt({ ...matches[0], deal: { ...matches[0].deal, desc: "Updated" } }), "");
  assert.throws(() => discover(rows, rows, "insurance without software"), /exclusions/i);
});

test("A dense-only result cannot enter a financial selection, even with a high cosine", () => {
  const rows = Array.from({ length: 11 }, (_, i) => round(i, "Risk modeling and underwriting for insurers."));
  const q = "ransomware protection";
  attachScores(rows, q, new Map(rows.map((d, i) => [d.id, 0.99 - i / 100])));
  const { related, matches } = discover(rows, rows, q);
  assert.equal(matches.length, 0);
  assert.equal(related.length, 5);
  assert.ok(related.every((hit) => /Unconfirmed/.test(hit.reason) && hit.source.field === "desc"));
  assert.equal(discover(rows, rows, "hospital billing").related.length, 0);
  assert.equal(discover([...rows], rows, q).related.length, 0);
});

test("An earlier similarity anchor cannot see a later pivot, itself or a same-name company", () => {
  const rows = [
    round(1, "Warehouse robotics for order fulfillment.", { company: "Willow" }),
    round(2, "Enterprise sales software.", { company: "Willow", companyId: "c1", m: 1, date: "2025-02-14" }),
    round(3, "Robots for warehouses."),
    round(4, "Cloud software for sales teams."),
  ];
  const result = retrieve(rows, rows, "Willow", true, 0);
  assert.deepEqual(
    result.map((x) => x.deal.id),
    ["3"],
  );
  assert.throws(
    () => retrieve([...rows, round(5, "Warehouses.", { company: "Willow" })], rows, "Willow", true),
    /unambiguous/,
  );
});

test("Compositional aliases preserve buyer and product requirements", () => {
  const rows = [
    round(1, "EV charging stations for apartment buildings."),
    round(2, "EV charging stations for hospitals."),
    round(3, "Medical documentation for hospitals."),
    round(4, "Discovery of new drugs for oncology."),
    round(5, "Physician references and billing."),
  ];
  for (const [query, expected] of [
    ["electric vehicle chargers for hospitals", "2"],
    ["cancer drug discovery", "4"],
  ]) {
    const hits = retrieve(rows, rows, query);
    assert.deepEqual(
      hits.map((x) => x.deal.id),
      [expected],
    );
  }
});

test("Name resolution preserves significant words and investor roles", () => {
  const rows = [round(1, null, { company: "Cedar", investors: "Lake Partners; Oak Capital" })];
  for (const [question, name] of [
    ["Which companies did Lake Partners lead?", "Lake Partners"],
    ["Which companies did Oak Capital back?", "Oak Capital"],
    ["Show companies led by Oak Capital", "Oak Capital"],
    ["Find companies backed by Oak Capital in 2025", "Oak Capital"],
    ["What was the post money valuation of Cedar?", "Cedar"],
    ["How many rounds did Cedar raise?", "Cedar"],
  ])
    assert.equal(entityName(rows, question), name);
});

test("Require one affirmative product statement, preserving Unicode source offsets", () => {
  const rows = [
    round(1, "Retail software for merchants. Our analysts advise insurers."),
    round(2, "Formerly built insurance software. Now delivers meals."),
    round(3, "They offer training for users of insurance software."),
    round(4, "Insurance software is no longer offered.", { keywords: "insurance software" }),
    round(5, "The venture fund invests in software for insurance companies."),
    round(6, "The firm will soon launch insurance software."),
    round(7, "Équipe ☀️.\n  Software for U.S. insurers. Learn more."),
    round(8, "Software for retail banks; an insurance policy is included."),
  ];
  const { matches } = discover(rows, rows, "insurance software");
  assert.deepEqual(
    matches.map((x) => x.deal.id),
    ["7"],
  );
  const { source, deal } = matches[0];
  assert.equal(source.quote, "Software for U.S. insurers.");
  assert.equal(deal.desc.slice(source.start, source.end), source.quote);
});

test("Negative language about customers or coding does not deny an available feature", () => {
  const rows = [
    round(1, "No-code workflow software for medical practices."),
    round(2, "Cloud security for customers without dedicated security staff."),
    round(3, "The company does not provide cloud security."),
    round(4, "Provides software with source code for developers."),
  ];
  assert.deepEqual(
    retrieve(rows, rows, "no-code software").map((x) => x.deal.id),
    ["1"],
  );
  assert.deepEqual(
    retrieve(rows, rows, "cloud security").map((x) => x.deal.id),
    ["2"],
  );
  assert.deepEqual(retrieve(rows, rows, "security staffing"), []);
});

test("Customers, investors and subcontractors do not establish the company's offering", () => {
  const rows = [
    round(1, "Equipment purchased by insurance software developers."),
    round(2, "Outsources all insurance claims to its software provider."),
    round(3, "Exited insurance software and now develops other products."),
    round(4, "Developer of insurance software designed for retired workers."),
    round(5, "Insurance software has been retired."),
  ];
  assert.deepEqual(
    retrieve(rows, rows, "insurance software").map((hit) => hit.deal.id),
    ["4"],
  );
});

test("Claims reporting alone is not evidence of processing claims", () => {
  const rows = [
    round(1, "A dashboard for claims processing statistics."),
    round(2, "Tracks claims and workflow metrics."),
    round(3, "The company handles claims for policyholders."),
    round(4, "Provider of claims processing software."),
  ];
  const { matches, related } = discover(rows, rows, "claims processing");
  assert.deepEqual(matches.map((hit) => hit.deal.id).sort(), ["3", "4"]);
  assert.ok(related.find((hit) => hit.deal.id === "2" && hit.missing.includes("claims processing")));
});
