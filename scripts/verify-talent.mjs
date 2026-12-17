import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// Synthetic CI checks UI mechanics. This gate independently rebuilds actual
// company sets, cash and pinned routes inside the protected preview build.
export async function verifyTalent(data, lib, gaps, base) {
  const { deals, leadership: book, meta } = data;
  const { leadershipCohort, screen, pinnedRows } = require(lib + "/leadership.js");
  const { researchQuestion } = require(lib + "/researchQuestion.js");
  const { totalRows, equal } = require(lib + "/ledger.js");
  const { auditAnswer } = require(lib + "/askEvidence.js");
  const check = (ok) => {
    if (!ok) throw Error("Leadership control failed. Withhold this preview.");
  };
  const order = (a, b) => b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id);
  const largest = (list) => {
    const best = new Map();
    for (const d of list)
      if (d.companyId && (!best.has(d.companyId) || order(d, best.get(d.companyId)) < 0))
        best.set(d.companyId, d);
    return [...best.values()].sort(order).slice(0, 250);
  };
  const ranked = largest(deals);
  const global = new Set(ranked.map((d) => d.companyId));
  const same = (a, b) =>
    a.length === b.length && a.every((d, i) => d.id === b[i].id) && equal(totalRows(a), totalRows(b));
  const periods = [...meta.months, ...new Set(meta.months.map((m) => m.slice(0, 4))), ""];
  for (const key of periods) {
    const slice = deals.filter((d) => d.date.startsWith(key));
    for (const mode of ["tracked", "period"]) {
      const control = largest(mode === "tracked" ? slice.filter((d) => global.has(d.companyId)) : slice);
      const expectedIds = new Set(control.map((d) => d.companyId));
      const { rows, activity } = leadershipCohort(book, deals, slice, mode);
      check(
        same(
          rows.map((x) => x.d),
          control,
        ) &&
          same(
            activity,
            slice.filter((d) => expectedIds.has(d.companyId)),
          ),
      );
    }
  }
  const profiles = new Map(book.companies.map((c) => [c.companyId, c.people]));
  const execute = async (question) => (await researchQuestion(data, gaps, base, question)).at(-1).result;
  const audit = (a, control) => {
    const q = new URL(a.href, "https://atlas.local").searchParams;
    const pool = pinnedRows(deals, q.get("pool").split(","));
    check(pool && same(pool, control) && equal(a.now, totalRows(control)) && auditAnswer(data, a).valid);
    if (a.plan.kind === "rounds") {
      const rows = screen(leadershipCohort(book, deals, pool, "tracked", true).rows, q.get("find"));
      check(
        same(
          rows.map((r) => r.d),
          control,
        ),
      );
      check(rows.every((r, i) => JSON.stringify(r.people) === JSON.stringify(a.lines[i].people)));
    }
  };
  let employers = 0,
    phrases = 0;
  for (const role of ["CEO", "Founder"]) {
    const byEmployer = new Map();
    for (const d of ranked)
      for (const p of profiles.get(d.companyId) ?? []) {
        if (!p.role.includes(role)) continue;
        for (const prev of p.previous) {
          if (!byEmployer.has(prev.employer)) byEmployer.set(prev.employer, new Set());
          byEmployer.get(prev.employer).add(d);
        }
      }
    for (const [label, members] of byEmployer) {
      const a = await execute("Which " + role + "s previously worked at " + label + "?");
      audit(a, [...members]);
      employers++;
    }
  }
  for (const d of ranked) {
    if (!profiles.get(d.companyId)?.some((p) => p.role.includes("Founder"))) continue;
    const name = d.company.split(" (")[0];
    for (const question of [
      "Who founded " + name + "?",
      "Who are " + name + "'s co-founders?",
      "Who are the co-founders of " + name + "?",
      "Who are " + name + "'s founders?",
    ]) {
      audit(await execute(question), [d]);
      phrases++;
    }
  }
  const year = Number(meta.dataEnd.slice(0, 4)) - 1;
  const first = deals
    .filter((d) => d.date.startsWith(year + "-"))
    .sort(order)
    .slice(0, 3);
  const answer = await execute(
    "What are the top 3 largest rounds in " + year + "? then Who founded those companies?",
  );
  const control = largest(first).filter((d) =>
    profiles.get(d.companyId)?.some((p) => p.role.includes("Founder")),
  );
  check(control.length === 3);
  audit(answer, control);
  const lead = await execute("Which founders worked at OpenAI? then Who led those rounds?");
  audit(
    lead,
    ranked.filter((d) =>
      profiles
        .get(d.companyId)
        ?.some((p) => p.role.includes("Founder") && p.previous.some((x) => x.employer === "OpenAI")),
    ),
  );
  console.log(
    "Atlas talent controls verified",
    JSON.stringify({
      periods: periods.length * 2,
      employers,
      phrases,
      threads: 2,
      founderHistories: book.companies.filter((c) =>
        c.people.some((p) => p.role.includes("Founder") && p.previous.length),
      ).length,
    }),
  );
}
