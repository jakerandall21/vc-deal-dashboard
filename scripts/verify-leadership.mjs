import { verifyTalent } from "./verify-talent.mjs";
import { attachCareers } from "./career-sources.mjs";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { retrieve, seal, withFounderEvidence } from "./leadership-store.mjs";

const require = createRequire(import.meta.url);
export async function verifyLeadership(input, lib, read) {
  const { topCompanies, validBook, directory } = require(lib + "/leadership.js");
  const { equal, sum, totalRows, ledger } = require(lib + "/ledger.js");
  const { startingPlan } = require(lib + "/askPlan.js");
  const { researchQuestion } = require(lib + "/researchQuestion.js");
  const { auditCoverage } = require(lib + "/ledger.js");
  const { meta, deals } = input;
  const ranked = topCompanies(deals);
  // Workbook controls bind every eligible financing, including non-winners.
  const sorted = [...deals].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const allRows = createHash("sha256")
    .update(JSON.stringify(sorted.map((d) => [d.companyId, d.id, d.date, Math.round(d.size * 1e8), !!d.est])))
    .digest("hex");
  if (allRows !== process.env.ATLAS_FINANCINGS_SHA256) throw Error("Financing workbook mismatch");
  console.log(
    "Atlas workbook verified",
    JSON.stringify({ rounds: sorted.length, companies: new Set(sorted.map((d) => d.companyId)).size }),
  );
  const receipt = createHash("sha256")
    .update(JSON.stringify(ranked.map((d) => [d.companyId, d.id, d.date, Math.round(d.size * 1e8), !!d.est])))
    .digest("hex");
  if (receipt !== process.env.ATLAS_LEADERSHIP_SHA256 || ranked.length !== 250)
    throw Error("Top 250 workbook mismatch");
  const decorate = (seed) => ({ ...seed, release: meta.runId, ids: ranked.map((d) => d.id) });
  function validate(seed) {
    if (seed.receipt !== receipt || !validBook(decorate(seed), meta.runId, ranked, deals))
      throw Error("Invalid public references");
  }
  const seed = await retrieve(receipt, ranked, validate);
  const book = decorate(await withFounderEvidence(attachCareers(seed), deals, validate));
  const period = topCompanies(deals.filter((d) => d.m >= meta.months.length - 12));
  const trailing = createHash("sha256")
    .update(JSON.stringify(period.map((d) => [d.companyId, d.id, d.date, Math.round(d.size * 1e8), !!d.est])))
    .digest("hex");
  if (trailing !== process.env.ATLAS_TRAILING_SHA256) throw Error("Trailing workbook mismatch");
  const coverage = (cohort) => {
    const profiles = new Map(book.companies.map((c) => [c.companyId, c.people]));
    const founders = cohort.map((d) =>
      (profiles.get(d.companyId) ?? []).filter((p) => p.role.includes("Founder")),
    );
    const withHistory = founders.filter((pp) => pp.some((p) => p.previous.length)).length;
    const named = founders.filter((pp) => pp.length).length;
    const origins = cohort.filter((d) => book.origins.some((o) => o.companyId === d.companyId)).length;
    const unknown = cohort.length - named - origins;
    if (unknown < 0) throw Error("Overlapping populations");
    return {
      companies: cohort.length,
      withHistory,
      namedOnly: named - withHistory,
      origins,
      unknown,
    };
  };
  console.log(
    "Atlas founder evidence verified",
    JSON.stringify({ edition: book.edition, archive: coverage(ranked), trailing: coverage(period) }),
  );
  validate(book);
  writeFileSync("data-enc/leadership.json.enc", seal(book));
  input.leadership = await read("leadership");
  if (JSON.stringify(input.leadership) !== JSON.stringify(book)) throw Error("Leadership route mismatch");
  const { gaps } = auditCoverage(input);
  const cut = {
    from: 0,
    to: meta.months.length - 1,
    measure: "cap",
    gran: "month",
    stage: null,
    geo: null,
    band: null,
    leaf: null,
    branch: null,
  };
  const report = ledger(input, cut, gaps);
  const ids = new Set(book.ids);
  const others = deals.filter((d) => !ids.has(d.id));
  const total = totalRows(ranked);
  const covered = directory(book, deals, { role: "all" });
  // Rebuild member sets and totals for every single-month slice. A later, smaller
  // round must never displace the global winner after period filtering.
  for (let m = 0; m < meta.months.length; m++) {
    const rows = deals.filter((d) => d.m === m);
    const actual = directory(book, rows).map((x) => x.d);
    const control = ranked.filter((d) => d.m === m);
    if (!equal(totalRows(actual), totalRows(control)) || actual.some((d, i) => d.id !== control[i].id))
      throw Error("Leadership month mismatch");
  }
  const p = covered.flatMap((c) => c.people);
  // Bind the reviewed set, including the company, exact name, alias and final URL.
  // Review the resolved subjects before publishing the receipt. Reject any
  // changed mapping, including link swaps that preserve the aggregate counts.
  const profiles = book.companies.flatMap((c) =>
    c.people.flatMap((p) =>
      p.wikipedia ? [[c.companyId, p.name, p.wikipedia.listedAs ?? null, p.wikipedia.url]] : [],
    ),
  );
  const bioReceipt = createHash("sha256").update(JSON.stringify(profiles)).digest("hex");
  if (!profiles.length || bioReceipt !== process.env.ATLAS_BIOGRAPHIES_SHA256)
    throw Error("Personal biography review required");
  console.log(
    "Atlas biographies verified",
    JSON.stringify({
      roles: profiles.length,
      articles: new Set(profiles.map((x) => x[3])).size,
      companies: new Set(profiles.map((x) => x[0])).size,
    }),
  );
  if (
    !equal(sum([total, totalRows(others)]), report.recorded) ||
    !equal(sum([total, totalRows(others), report.low]), report.cur.total)
  )
    throw Error("Leadership ledger mismatch");
  const base = startingPlan(cut, "all");
  await verifyTalent(input, lib, gaps, base);
  let checks = 0;
  for (const [q, filter] of [
    ["Show founders in the top 250", { role: "founder" }],
    ["Which founders from OpenAI?", { role: "founder", employer: "OpenAI" }],
    [
      "Who is the CEO of Stripe?",
      { role: "ceo", companyId: ranked.find((d) => d.company === "Stripe")?.companyId },
    ],
  ]) {
    const expected = directory(book, deals, filter).map((row) => row.d);
    const [step] = await researchQuestion(input, gaps, base, q);
    if (
      !expected.length ||
      !equal(step.result.now, totalRows(expected)) ||
      !expected.every((d) => step.result.selection.ids.includes(d.id))
    )
      throw Error("Leadership Q&A failed");
    checks++;
  }
  console.log(
    "Atlas leadership verified",
    JSON.stringify({
      count: ids.size,
      months: meta.months.length,
      companies: covered.length,
      roles: p.length,
      backgrounds: covered.filter((c) => c.people.some((p) => p.previous.length)).length,
      founders: p.filter((x) => x.role.includes("Founder")).length,
      affiliations: p.flatMap((x) => x.previous).length,
      links: p.filter((x) => x.linkedin).length,
      checks,
    }),
  );
}
