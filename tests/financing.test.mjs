import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import {
  pricing,
  financingContext,
  filingLinks,
  archiveUrl,
  validateFilings,
} from "../work/atlas-test/financing.js";
import { issuerLinks } from "../work/atlas-test/evidence.js";

const deal = {
  id: "one",
  company: "Elm Labs",
  companyId: "elm",
  country: "United States",
  city: "Denver",
  date: "2024-03-01",
  size: 250,
  pre: 500,
  post: 700,
};
const record = {
  name: "Elm Labs, Inc.",
  city: "DENVER",
  sale: "2024-02-27",
  filed: "2024-04-01",
  kind: ["Equity"],
  offered: 240,
  sold: 200,
  number: "021-123",
  cik: "123",
  accession: "0000000123-24-000011",
  first: "0000000123-24-000002",
  amendment: true,
  versions: 2,
};

test("public archive matches receipt, has unique latest observations and no contact fields", () => {
  const raw = readFileSync("research/form-d.json.gz"),
    manifest = JSON.parse(readFileSync("research/form-d-manifest.json"));
  assert.equal(createHash("sha256").update(raw).digest("hex"), manifest.sha256);
  const { filings, through } = validateFilings(JSON.parse(gunzipSync(raw)));
  assert.equal(through, manifest.through);
  assert.equal(filings.length, manifest.offerings);
  assert.ok(raw.length < 4_000_000);
  for (const f of filings) {
    assert.deepEqual(Object.keys(f).sort(), Object.keys(record).sort());
    assert.ok(Math.max(f.sold ?? 0, f.offered ?? 0) >= 25);
  }
  assert.throws(() =>
    validateFilings({ through, filings: [record, { ...record, accession: "0000000123-24-000003" }] }),
  );
  assert.throws(() => validateFilings({ through, filings: [{ ...record, cik: "../../" }] }));
  assert.equal(
    archiveUrl(record),
    "https://www.sec.gov/Archives/edgar/data/123/000000012324000011/0000000123-24-000011-index.html",
  );
});

test("first sale and amount gates reject ambiguous issuers, multiple filings, stale and competing rounds", () => {
  const link = (deals, filings) => filingLinks(deals, filings).get("one");
  assert.equal(link([deal], [record]).delta, true);
  assert.equal(link([deal], [record]).sold, false);
  assert.equal(link([deal], [record]).days, -3);
  assert.equal(link([deal], [{ ...record, sale: "2024-01-01" }]), undefined);
  assert.ok(link([deal], [{ ...record, sale: "2024-01-01", offered: 250 }]));
  for (const f of [
    { sale: "2020-08-09" },
    { name: "Elm Labs II" },
    { city: "Boulder", kind: ["Debt"] },
    { city: "Boulder", sold: 240 },
  ]) {
    assert.equal(link([deal], [{ ...record, ...f }]), undefined);
  }
  assert.equal(link([deal], [record, { ...record, number: "021-987" }]), undefined);
  assert.equal(link([deal, { ...deal, id: "two" }], [record]), undefined);
  assert.equal(
    link([deal, { ...deal, id: "two", companyId: "other", date: "2018-01-01" }], [record]),
    undefined,
  );
});

test("amount clues and disclosures leave price groups unchanged", () => {
  const d = { ...deal, synopsis: "Includes $200 million of equity and $50 million in debt." };
  const original = JSON.stringify(d);
  const analysis = financingContext(d, []);
  assert.deepEqual(
    analysis.components.map((c) => c.fits),
    [true, true],
  );
  assert.ok(analysis.bridge);
  assert.equal(analysis.price.group, "short");
  assert.equal(JSON.stringify(d), original);
  assert.ok(
    !financingContext({ ...deal, synopsis: "$50 million of cumulative funding and a debt facility." }, [])
      .bridge,
  );
  assert.ok(!financingContext({ ...deal, synopsis: "C$50 million of debt." }, []).bridge);
  assert.equal(financingContext(deal, [], filingLinks([deal], [record]).get("one")).bridge, true);
  assert.deepEqual(
    [null, 0, 450, 500, 700, 737.5, 750, 762.5, 763].map((post) => pricing({ ...deal, post }).group),
    ["missing", "missing", "nonpositive", "nonpositive", "short", "within", "within", "within", "excess"],
  );
});
test("only a unique unqualified dollar amount disambiguates two nearby rounds", () => {
  const two = { ...deal, id: "two", size: 150 };
  const item = { issuer: deal.company, date: deal.date, amount: 250 };
  assert.equal(issuerLinks([deal, two], [item]).get("one")[0], item);
  for (const detail of [{ currency: "EUR" }, { qualifier: ">" }, { component: true }]) {
    assert.equal(issuerLinks([deal, two], [{ ...item, ...detail }]).size, 0);
  }
});

test("legal-name variants require city, compatible amount, short window and a single identity", () => {
  const d = { ...deal, company: "River Labs" };
  const f = { ...record, name: "River Technologies, Inc." };
  const match = (extra, history = [d]) => filingLinks(history, [{ ...f, ...extra }]).get("one");
  assert.equal(match({}).variant, true);
  for (const fields of [{ city: "Boulder" }, { sold: 235 }, { sale: "2024-01-30" }]) {
    assert.equal(match(fields), undefined);
  }
  assert.equal(match({}, [d, { ...d, id: "xx", company: "River Global", companyId: "other" }]), undefined);
});

test("separate numerical coincidences, component sums and mixed-security filings", () => {
  const read = (synopsis, link) => financingContext({ ...deal, synopsis }, [], link);
  assert.equal(read("").level, "none");
  assert.equal(read("Loan financing.").level, "language");
  assert.equal(read("$50 million in total to date.").level, "numeric");
  assert.equal(read("C$50 million of debt.").level, "language");
  const both = read("US$200 million of primary equity and $50m in debt.");
  assert.equal(both.level, "amount");
  assert.deepEqual(both.split, { equity: 200, other: 50, total: 250 });
  assert.equal(read("$200 million of equity and $50 million in total.").split, null);
  const mixed = filingLinks([deal], [{ ...record, kind: ["Equity", "Debt"] }]).get(deal.id);
  assert.equal(read("", mixed).bridge, false);
  assert.equal(read("", mixed).level, "language");
});
