import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { verifyContext } from "../scripts/verify-context.mjs";
import {
  registryIndex,
  coverage,
  market,
  enrich,
  monthly,
  sources,
  secEnd,
} from "../work/atlas-test/coverage.js";

const first = ["1234", "Cloud House, Inc.", "Austin", "2021-05-05", "0000001234-21-000001"];
const alt = ["4567", "Cloud House", "Austin", "2023-09-01", "0000004567-23-000021"];
const setup = (records = [first]) =>
  registryIndex(
    {
      version: 1,
      through: sources.through,
      records,
      registrations: { 1234: ["2023-01-01", "S-1", "0000001234-23-000333"] },
    },
    false,
  );
const deal = {
  id: "aa",
  companyId: "a",
  company: "Cloud House",
  city: "Austin",
  date: "2020-01-02",
  size: 101.12,
  website: "https://www.cloud.example/path",
  pre: 500,
  post: 600,
  leads: "Unknown",
  investors: "Alpha",
  spaces: "unknown",
};

test("Public archive receipts, counts, reference cutoffs and keys agree", () => {
  verifyContext();
  const raw = readFileSync("research/issuers.json.gz");
  assert.ok(raw.length < 4300000);
  const input = JSON.parse(gunzipSync(raw));
  const map = registryIndex(input);
  assert.ok(map.size > 0);
  assert.throws(() => registryIndex({ ...input, records: input.records.slice(0, 4) }));
  for (const [month, row] of Object.entries(sources.series)) {
    assert.equal(month, row.day.slice(0, 7));
    if (month < "2019-01") continue;
    const point = market(month);
    assert.ok(point.rates.date.slice(0, 7) < month);
    assert.equal(point.funds !== null, month <= secEnd);
    assert.equal(point.registrations !== null, month <= secEnd);
  }
});
test("Candidates require bidirectional unique keys even outside the filtered period", () => {
  const other = { ...deal, companyId: "b", id: "bb", date: "2023-02-01" };
  const matched = enrich([deal], setup()).get("aa");
  assert.equal(matched.candidate.cik, "1234");
  assert.equal(matched.flags.registration, true);
  assert.equal(matched.candidate.registration[1], "S-1");
  assert.equal(matched.host, "cloud.example");
  assert.equal(matched.flags.tags, false);
  assert.equal(matched.flags.lead, false);
  const collision = enrich([deal, other], setup());
  assert.equal(collision.get("aa").issuer, "Ambiguous");
  assert.equal(collision.get("aa").flags.domain, false);
  assert.equal(enrich([deal], setup([first, alt])).get("aa").issuer, "Ambiguous");
  const alias = { ...other, companyId: "a", company: "Bright Moss" };
  assert.equal(
    enrich([deal, alias], setup([first, [alt[0], "Bright Moss", ...alt.slice(2)]])).get("aa").candidate,
    null,
  );
  assert.equal(enrich([{ ...deal, city: "Boston" }], setup()).get("aa").issuer, "No Match");
  assert.equal(enrich([{ ...deal, companyId: "" }], setup()).get("aa").candidate, null);
  assert.throws(() => setup([first, first]));
});
test("Each rule partitions dollars and counts, distinguishes unloaded sources and handles ties", () => {
  const rows = [
    deal,
    { ...deal, id: "bb" },
    {
      ...deal,
      id: "cc",
      date: "2020-02-02",
      size: 125,
      pre: 0,
      leads: Array.from({ length: 12 }, (_, i) => "Firm " + i).join("; "),
    },
  ];
  const index = enrich(rows);
  const book = coverage({ rows, recorded: { n: 3, cap: 327.24 } }, index);
  assert.ok(book.valid);
  assert.equal(book.stats.find((s) => s.field === "issuer").unavailable.n, 3);
  assert.deepEqual(book.stats.find((s) => s.field === "valuation").missing, { n: 1, cap: 125 });
  assert.equal(index.get("bb").previous, null);
  assert.equal(index.get("cc").previous, deal.date);
  assert.equal(index.get("cc").flags.roster, false);
  assert.equal(coverage({ rows, recorded: { n: 3, cap: 327.25 } }, index).valid, false);
  assert.throws(() => coverage({ rows }, new Map()));
});
test("Market context never carries public observations across missing months", () => {
  const point = market("2019-01");
  assert.deepEqual(point.rates, { date: "2018-12-31", two: 2.48, ten: 2.69, spread: 21 });
  assert.equal(market("2099-01").rates, null);
  assert.equal(market("2099-01").funds, null);
  const projected = monthly(
    { cur: { byKey: new Map([[1, { cap: 155, n: 1 }]]) } },
    ["2018-12", "2019-01", "2019-02"],
    1,
    2,
  );
  assert.deepEqual(
    projected.map((x) => x.vc.n),
    [1, 0],
  );
  assert.equal(projected[0].funds, point.funds);
});
