import assert from "node:assert/strict";
import { identity } from "./questions.mjs";

const filters = {
  from: 1,
  to: 1,
  gran: "month",
  measure: "cap",
  geo: null,
  stage: null,
  band: null,
  branch: null,
  leaf: null,
};
const meta = {
  months: ["2025-01", "2025-02"],
  dataEnd: "2025-02",
  preliminaryFrom: "2025-02",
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
function fixture() {
  const cases = [
    ["Fallow", "Glade", "Slate"],
    ["Lumen", "Keel Capital", "Stem; Keel Capital; Stem"],
    ["North & West", "Hedge", "Keel Capital"],
    ["Éclair", "Keel Capital Growth", "Stem"],
    ["Cedar", "Glade", "Cedar"],
  ];
  const deals = cases.map(([company, leads, investors], i) => ({
    id: "d" + i,
    company,
    companyId: "c" + i,
    leads,
    investors,
    desc: "Supplier of thermal storage",
    synopsis: "Raised funding for expansion",
    m: i ? 1 : 0,
    date: i ? "2025-02-17" : "2025-01-08",
    size: 120 + i,
    pre: 300,
    post: 420 + i,
    country: "US",
    geo: 0,
    stage: 0,
    leaf: 0,
  }));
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
      m: [0, 1],
      cap: [120, 490],
      n: [1, 4],
      ...Object.fromEntries(fields.map((k) => [k, k === "band" ? [1, 1] : [0, 0]])),
    };
  }
  return { meta, deals, cubes };
}

export function conflictChecks({
  answer,
  startingPlan,
  issuerLinks,
  validQuote,
  inspectIssuer,
  auditAnswer,
}) {
  return identity.map(([question, reason], index) => [
    question + " — " + reason,
    () => {
      const data = fixture();
      const { deals } = data;
      const ask = () => answer(data, [], startingPlan(filters, "all"), question);
      const names = () =>
        ask()
          .lines.map((l) => l.name)
          .sort();
      const deal = deals[1];
      const source = {
        issuer: "Lumen",
        amount: 121,
        qualifier: "",
        date: "2025-02-16",
        label: "Round",
        note: "Synthetic comparison",
        url: "https://example.invalid/issuer",
        accessed: "2025-02-18",
      };
      const offset = { field: "desc", start: 12, end: 19, quote: "thermal" };
      switch (index + 1) {
        case 1:
          assert.deepEqual(names(), ["Keel Capital", "Stem"]);
          break;
        case 2:
          assert.deepEqual(names(), ["Keel Capital"]);
          break;
        case 3:
          assert.deepEqual(names(), ["Hedge", "Keel Capital"]);
          break;
        case 4:
          assert.deepEqual(names(), ["Éclair"]);
          break;
        case 5:
          assert.deepEqual(ask().now, { n: 1, cap: 121 });
          break;
        case 6:
          assert.deepEqual(names(), ["Lumen", "North & West"]);
          break;
        case 7:
          assert.deepEqual(names(), ["Lumen"]);
          break;
        case 8:
          data.deals[0].company = "Lumen";
          assert.throws(ask, /ambiguous|distinct|several|more than one|multiple|choose|share|specific/i);
          break;
        case 9:
          assert.throws(ask, /both|ambiguous|choose|role|company and investor/i);
          break;
        case 10:
          assert.throws(ask, /choose|unambiguous|missing|name|unknown|record|match/i);
          break;
        case 11: {
          const twin = { ...deal, id: "twin", date: "2025-02-12" };
          assert.equal(issuerLinks([...deals, twin], [source]).size, 0);
          break;
        }
        case 12:
          assert.equal(issuerLinks([{ ...deal, country: "Canada" }], [source]).size, 0);
          break;
        case 13: {
          const record = { ...source, amount: 134 };
          assert.equal(issuerLinks(deals, [record]).get(deal.id)[0], record);
          const out = inspectIssuer(deal, record);
          assert.equal(out.status, "different");
          assert.equal(out.delta, 13);
          assert.equal(deal.size, 121);
          break;
        }
        case 14:
        case 15:
        case 16: {
          const override = [{ currency: "EUR" }, { component: true }, { qualifier: "~" }][index - 13];
          const out = inspectIssuer(deal, { ...source, ...override });
          assert.equal(out.status, "separate");
          assert.equal(out.delta, null);
          break;
        }
        case 17: {
          const out = inspectIssuer(deal, { ...source, basis: "post", valuation: 500 });
          assert.equal(out.valuationDelta, 79);
          assert.equal(deal.post, 421);
          break;
        }
        case 18:
          assert.equal(validQuote(deal, offset), true);
          assert.equal(validQuote(deal, { ...offset, field: "synopsis" }), false);
          break;
        case 19:
          assert.equal(validQuote(deal, { ...offset, start: 11, end: 18 }), false);
          assert.equal(validQuote(deal, { ...offset, end: 19.5 }), false);
          break;
        case 20: {
          const result = answer(data, [], startingPlan(filters, "all"), "Show the largest rounds");
          assert.equal(auditAnswer(data, result).valid, true);
          assert.equal(auditAnswer({ ...data, meta: { ...meta, runId: "MOVED" } }, result).valid, false);
          break;
        }
        default:
          assert.fail("Required conflict case missing");
      }
    },
  ]);
}
