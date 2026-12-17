import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// Synthetic CI checks UI mechanics. This gate independently rebuilds actual
// company sets, cash and pinned routes inside the protected preview build.
export async function verifyTalent(data, lib, gaps, base) {
  const { deals, leadership: book, meta } = data;
  const { leadershipCohort, screen, pinnedRows, keyOf } = require(lib + "/leadership.js");
  const { leadershipQuestion } = require(lib + "/askLeadership.js");
  const { normalize } = require(lib + "/askSearch.js");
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
  const audit = (a, control, cohort = "period") => {
    const q = new URL(a.href, "https://atlas.local").searchParams;
    check(q.get("cohort") === cohort && a.plan.people.cohort === cohort);
    const pool = pinnedRows(deals, q.get("pool").split(","));
    check(pool && same(pool, control) && equal(a.now, totalRows(control)) && auditAnswer(data, a).valid);
    if (a.plan.kind === "rounds") {
      const rows = screen(leadershipCohort(book, deals, pool, cohort, true).rows, q.get("find"));
      check(
        same(
          rows.map((r) => r.d),
          control,
        ),
      );
      check(rows.every((r, i) => JSON.stringify(r.people) === JSON.stringify(a.lines[i].people)));
    }
  };
  const trailing = largest(deals.filter((d) => d.m >= meta.months.length - 12));
  const tracked = largest(deals.filter((d) => global.has(d.companyId) && d.m >= meta.months.length - 12));
  const covered = (list, role) =>
    list.filter((d) => profiles.get(d.companyId)?.some((p) => p.role.includes(role)));
  audit(await execute("Show founders in the tracked top 250 LTM"), covered(tracked, "Founder"), "tracked");
  audit(await execute("Show founders in the period top 250 LTM"), covered(trailing, "Founder"));
  const tested = new Set();
  let employers = 0,
    phrases = 0,
    ambiguous = 0;
  const relations = new Map([
    ["Worked", "previously worked at"],
    ["Founded", "previously founded"],
    ["Internship", "interned at"],
    ["Any", "from"],
  ]);
  const aliases = new Map();
  for (const d of deals)
    for (const label of [d.company, d.company.split(" (")[0]]) {
      const key = keyOf(label);
      if (!aliases.has(key)) aliases.set(key, new Set());
      aliases.get(key).add(d.companyId);
    }
  // Exercise the full answer, dollar proof and directory route once per
  // company. Exercise alternate names through the same parser without
  // recomputing thousands of identical market ledgers during deployment.
  for (const [list, suffix] of [
    [ranked, ""],
    [trailing, " LTM"],
  ]) {
    for (const role of ["CEO", "Founder"]) {
      const byEmployer = new Map();
      for (const d of list)
        for (const p of profiles.get(d.companyId) ?? []) {
          if (!p.role.includes(role)) continue;
          for (const prev of p.previous) {
            const company = prev.employer.toLowerCase();
            if (!byEmployer.has(company)) byEmployer.set(company, new Map());
            const groups = byEmployer.get(company);
            for (const key of ["Any", prev.kind].filter(Boolean)) {
              if (!groups.has(key)) groups.set(key, new Set());
              groups.get(key).add(d);
            }
          }
        }
      for (const [label, groups] of byEmployer) {
        for (const [kind, members] of groups) {
          const a = await execute("Which " + role + "s " + relations.get(kind) + " " + label + suffix + "?");
          check((a.plan.people.relation ?? "Any") === kind && a.plan.people.employer.toLowerCase() === label);
          audit(a, [...members]);
          // A second affiliation at a different firm cannot prove the role.
          for (const line of a.lines) {
            const id = deals.find((d) => d.id === line.ids[0]).companyId;
            const people = profiles
              .get(id)
              .filter(
                (p) =>
                  p.role.includes(role) &&
                  p.previous.some(
                    (e) => e.employer.toLowerCase() === label && (kind === "Any" || e.kind === kind),
                  ),
              );
            check(JSON.stringify(line.people) === JSON.stringify(people));
          }
          employers++;
        }
      }
    }
    const repeat = list.filter((d) =>
      profiles
        .get(d.companyId)
        ?.some((p) => p.role.includes("Founder") && p.previous.some((x) => x.kind === "Founded")),
    );
    if (repeat.length) audit(await execute("Show repeat founders" + suffix), repeat);
    for (const d of covered(list, "Founder")) {
      if (tested.has(d.companyId)) continue;
      tested.add(d.companyId);
      for (const name of new Set([d.company, d.company.split(" (")[0]])) {
        if (aliases.get(keyOf(name)).size !== 1) {
          let rejected = false;
          try {
            leadershipQuestion(normalize("Who founded " + name + "?"), book, deals, base, meta);
          } catch (e) {
            rejected = e instanceof Error && e.message.includes("exact company");
          }
          check(rejected);
          ambiguous++;
          continue;
        }
        if (name === d.company) audit(await execute("Who founded " + name + suffix + "?"), [d]);
        for (const question of [
          "Who founded " + name + "?",
          "Who are " + name + "'s co-founders?",
          "Who are the co-founders of " + name + "?",
          "Who are " + name + "'s founders?",
          name + " founders",
        ]) {
          const plan = leadershipQuestion(normalize(question), book, deals, base, meta);
          check(plan?.people?.companyId === d.companyId && plan.people.role === "founder");
          phrases++;
        }
      }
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
  const lead = await execute("Which founders from OpenAI? then Who led those rounds?");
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
      companies: tested.size,
      ambiguous,
      threads: 2,
      founderHistories: book.companies.filter((c) =>
        c.people.some((p) => p.role.includes("Founder") && p.previous.length),
      ).length,
    }),
  );
}
