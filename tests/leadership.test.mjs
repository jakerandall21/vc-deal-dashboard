import test from "node:test";
import assert from "node:assert/strict";
import { topCompanies, validBook, directory } from "../work/atlas-test/leadership.js";
import { checkProfiles } from "../scripts/monid-free.mjs";

test("Filter after company deduplication, stable even at ties and with missing names", () => {
  const rows = Array.from({ length: 251 }, (_, i) => ({
    id: String(i).padStart(3, "0"),
    companyId: "c" + i,
    size: 800,
    date: "2025-02-01",
    company: "Homonym",
  }));
  const ranked = topCompanies([
    ...rows.reverse(),
    { ...rows.at(-1), date: "2026-01-01", id: "winner" },
    { ...rows[0], id: "missing", companyId: "", size: 999 },
  ]);
  assert.equal(ranked.length, 250);
  assert.equal(ranked[0].id, "winner");
  assert.equal(ranked.at(-1).id, "249");
  const role = { name: "Person One", role: "Founder", url: "https://example.org/team", previous: [] };
  const book = {
    checked: "2026-12-17",
    release: "TEST",
    ids: ranked.map((x) => x.id),
    receipt: "a".repeat(64),
    companies: [{ companyId: "c0", people: [role] }],
  };
  assert.equal(validBook(book, "TEST", ranked), true);
  assert.equal(validBook(book, "OLD", ranked), false);
  assert.equal(validBook({ ...book, ids: [...book.ids].reverse() }, "TEST", ranked), false);
  assert.equal(directory(book, rows, { role: "founder" }).length, 0);
  assert.equal(directory(book, rows)[0].rank, 2);
  assert.equal(directory(book, ranked, { role: "founder" })[0].people[0].name, "Person One");
  role.url = "javascript:fake";
  assert.equal(validBook(book, "TEST", ranked), false);
});
const target = { companyId: "test", company: "Arbor", person: { name: "Kim Row", role: "Founder" } };
const person = {
  name: "Kim Row",
  company: "Arbor",
  title: "Co-founder",
  linkedinUrl: "https://www.linkedin.com/in/test",
};
function mock({ price = 0, type = "PER_CALL", profiles = [person], profile = person, cost = 0 } = {}) {
  const calls = [];
  const http = async (url, options) => {
    assert.equal(options.redirect, "error");
    const body = JSON.parse(options.body);
    assert.equal(body.provider, "sft");
    assert.match(body.endpoint, /^\/free\/linkedin\/(search|enrich)$/);
    if (url.endsWith("/inspect"))
      return Response.json({
        ...body,
        price: { type, amount: { currency: "USD", value: price } },
        tags: ["free"],
        input: { bodyType: "json", body: { properties: { company: {}, url: {} } } },
      });
    assert.equal(body.maxCost, 0);
    calls.push(body);
    return Response.json({
      status: "COMPLETED",
      billing: { reportedCost: { currency: "USD", value: cost } },
      providerResponse: { httpStatus: 200 },
      output: body.endpoint.endsWith("search") ? { people: profiles } : profile,
    });
  };
  return { http, calls };
}
test("Monid fails closed on pricing drift, metered offers, charges and identity conflicts", async () => {
  for (const opts of [{ price: 0.01 }, { type: "METERED" }, { cost: 1 }]) {
    const { http, calls } = mock(opts);
    await assert.rejects(checkProfiles([target], "test", http));
    assert.equal(calls.length, opts.cost ? 1 : 0);
  }
  for (const opts of [
    { profiles: [person, person] },
    { profile: { ...person, company: "Arbor Fund" } },
    { profile: { ...person, title: "Assistant to the Founder" } },
    { profile: { ...person, linkedinUrl: "https://linkedin.com.attacker.test/in/test" } },
  ]) {
    const { http } = mock(opts);
    assert.deepEqual((await checkProfiles([target], "test", http)).links, []);
  }
  const { http, calls } = mock();
  const result = await checkProfiles(Array(250).fill(target), "test", http);
  assert.equal(result.stats.receipts, 48);
  assert.equal(result.stats.confirmed, 24);
  assert.equal(calls.length, 48);
  assert.equal(JSON.stringify(calls).includes("companyId"), false);
});
