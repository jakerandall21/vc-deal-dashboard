import test from "node:test";
import assert from "node:assert/strict";
import {
  topCompanies,
  validBook,
  directory,
  biography,
  leadershipSources,
} from "../work/atlas-test/leadership.js";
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

test("A shared company article can support several roles without becoming anyone's biography", () => {
  const url = "https://en.wikipedia.org/wiki/Arbor";
  const p = { name: "Alex Wells", role: "Founder", url, previous: [{ employer: "Cedar", url }] };
  const personal = "https://en.wikipedia.org/wiki/Alex_Wells_(entrepreneur)";
  const alex = { ...p, wikipedia: { url: personal } };
  const casey = { ...p, name: "Casey Smith", previous: [] };
  const citations = leadershipSources([alex, casey]);
  assert.equal(citations.length, 1);
  assert.equal(citations[0].label, "Arbor · Wikipedia");
  assert.equal(citations[0].claims.length, 3);
  assert.equal(biography(alex), personal);
  assert.equal(biography(casey), null);
  assert.equal(biography({ ...casey, url: "https://example.com/team" }), null);
  const company = { companyId: "co", id: "round", company: "Arbor" };
  const valid = (person) =>
    validBook(
      {
        checked: "2026-12-17",
        release: "TEST",
        ids: ["round"],
        receipt: "a".repeat(64),
        companies: [{ companyId: "co", people: [person, casey] }],
      },
      "TEST",
      [company],
    );
  assert.equal(valid(alex), true);
  assert.equal(valid({ ...p, wikipedia: { url, listedAs: "Arbor" } }), false);
  for (const link of [
    url,
    "https://example.com/wiki/Alex_Wells",
    "https://en.wikipedia.org.evil.example/wiki/Alex_Wells",
    "https://en.wikipedia.org/wiki/Alex_Wells_(disambiguation)",
    "https://en.wikipedia.org/wiki/Casey_Smith",
    personal + "#Arbor",
    personal + "?next=https://example.com",
    "https://en.wikipedia.org/wiki/%zz",
  ]) {
    const bad = { ...p, wikipedia: { url: link } };
    assert.equal(biography(bad), null);
    assert.equal(valid(bad), false);
  }
});

test("Company membership survives a later winner. Activity, period ranking and pinned IDs remain distinct", async () => {
  const { leadershipCohort, pinnedRows, screen } = await import("../work/atlas-test/leadership.js");
  const round = (id, companyId, size) => ({ id, companyId, size, date: "2025-01-01", company: companyId });
  const early = [round("first", "a", 130), round("second", "a", 220), round("another", "b", 190)];
  const latest = round("later", "a", 1000);
  const person = {
    name: "Alex",
    role: "Founder & CEO",
    previous: [{ employer: "Google Brain" }, { employer: "Google" }],
  };
  const book = { ids: ["later"], companies: [{ companyId: "a", people: [person] }] };
  const all = [latest, ...early];
  const tracked = leadershipCohort(book, all, early, "tracked");
  assert.deepEqual(
    tracked.rows.map((r) => r.d.id),
    ["second"],
  );
  assert.deepEqual(
    tracked.activity.map((r) => r.id),
    ["first", "second"],
  );
  assert.deepEqual(
    leadershipCohort(book, all, early, "period").rows.map((r) => r.d.id),
    ["second", "another"],
  );
  assert.deepEqual(screen(tracked.rows, "Network: Google")[0].people, [person]);
  assert.deepEqual(screen(tracked.rows, "CEO From: Google Brain")[0].people, [person]);
  assert.equal(screen(tracked.rows, "From: DeepMind").length, 0);
  assert.equal(pinnedRows(early, ["later"]), null);
  assert.equal(pinnedRows(all, ["first", "first"]), null);
  assert.deepEqual(pinnedRows(early, ["another", "first"]), [early[2], early[0]]);
});

test("Public career additions require a reviewed biography and an unambiguous subject", async () => {
  const { attachCareers } = await import("../scripts/career-sources.mjs");
  const person = {
    name: "Alex Wells",
    wikipedia: { url: "https://en.wikipedia.org/wiki/Alex_Wells" },
    previous: [],
  };
  const src = { companies: [{ people: [person] }] };
  const claims = {
    Alex_Wells: { subject: "Alex Wells", Founded: ["Arbor"], Worked: ["Birch"], Internship: ["Elm"] },
  };
  const result = attachCareers(src, claims);
  assert.deepEqual(
    result.companies[0].people[0].previous.map((x) => x.kind),
    ["Founded", "Worked", "Internship"],
  );
  assert.equal(person.previous.length, 0);
  assert.throws(() => attachCareers(result, claims), /Repeated/);
  assert.throws(() => attachCareers(src, { Wrong: claims.Alex_Wells }), /subject/);
  assert.throws(
    () => attachCareers({ companies: [...src.companies, ...src.companies] }, claims),
    /ambiguous/,
  );
});
