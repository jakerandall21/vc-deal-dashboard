// Reordering standalone questions must never change an answer. Exercise the
// same runTurn boundary as both composers, including persisted IDs and refusals.
// Log counts and scenario positions only, never workbook values or questions.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
const require = createRequire(import.meta.url);
export async function evaluateConversation(data, dir, gaps, baseline = false) {
  const load = (name) => require(resolve(dir, name + ".js"));
  const { runTurn } = load("atlasConversation");
  const { startingPlan } = load("askPlan");
  const { auditAnswer } = load("askEvidence");
  const { meta, deals } = data;
  gaps ??= load("ledger").auditCoverage(data).gaps;
  const year = Number(meta.dataEnd.slice(0, 4)),
    last = year - 1;
  const base = startingPlan(
    {
      from: meta.months.length - 12,
      to: meta.months.length - 1,
      gran: "month",
      measure: "cap",
      stage: null,
      geo: null,
      band: null,
      branch: null,
      leaf: null,
    },
    "all",
  );
  const ask = async (q, previous = [], dashboard = base) =>
    (await runTurn(data, gaps, dashboard, previous, q, false)).at(-1);
  const previous = [
    "Top 5 Seed rounds last year",
    "Top 10 Series A rounds last year",
    "Show the largest US deals in Q2 " + last,
    "Top 5 AI rounds in " + year,
    "Top 3 rounds above $150M last year",
    "Most active lead investors in " + last,
    "How many deals in January " + year + "?",
    "What drove the change in funding last year then exclude the two largest rounds",
    "Find companies selling to hospitals in " + last,
    "Top 5 Series A rounds last year then which investors appeared multiple times?",
    "Median post-money valuation in " + last,
    "Top 10 rounds last year then exclude biotech",
  ];
  const independent = [
    "How many deals were there?",
    "What was total VC funding in " + year + "?",
    "Top 10 rounds",
    "What is the median valuation?",
    "Who are the most active investors?",
    "Top 10 AI deals in " + last,
    "Top 3 US deals",
    "What were the top 10 seed deals in " + year + "?",
    "What are the ten largest Series A rounds from last year?",
    "What drove the change in November funding?",
    "How many rounds were over $100M in " + year + "?",
    "Who led the top 5 deals in " + last + "?",
    "Which industries gained share?",
    "Show valuation discrepancies across all history",
    "Find companies selling to hospitals",
    "Show me the largest deals of " + year,
  ];
  const answers = await Promise.all(independent.map((q) => ask(q)));
  const histories = await Promise.all(previous.map((q) => ask(q)));
  const check = (ok, caseId) => {
    if (!ok) throw Error("Conversation check failed at " + caseId);
  };
  for (const [i, t] of [...answers, ...histories].entries())
    check(t.result && auditAnswer(data, t.result).valid, "setup " + i);
  let identical = 0,
    different = 0,
    refused = 0,
    changedTotals = 0;
  for (const [i, h] of histories.entries()) {
    for (const [j, q] of independent.entries()) {
      const t = await ask(q, [h]);
      if (!t.result) refused++;
      else if (!isDeepStrictEqual(t.result, answers[j].result)) {
        different++;
        if (!isDeepStrictEqual(t.result.now, answers[j].result.now)) changedTotals++;
      } else identical++;
      if (!baseline)
        check(!different && !refused && auditAnswer(data, t.result).valid, "transition " + i + "/" + j);
    }
  }
  const counts = {
    histories: histories.length,
    standalone: answers.length,
    identical,
    different,
    changedTotals,
    refused,
  };
  if (baseline) return counts;
  const rank = (a, b) => b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id);
  const ordered = (period, filter, k) =>
    deals
      .filter((d) => d.date.startsWith(period + "-") && filter(d))
      .sort(rank)
      .slice(0, k)
      .map((d) => d.id);
  const pinned = histories[1];
  const series = (d) => d.series === "Series A";
  const us = meta.geos.findIndex((g) => g.id === "us");
  check(us >= 0, "US region");
  let contextual = 0;
  for (const [q, ids, kind] of [
    ["Who led those rounds?", ordered(last, series, 10), "investors"],
    [
      "Only US",
      ordered(last, series, 10).filter((id) => deals.find((d) => d.id === id).geo === us),
      "rounds",
    ],
    ["What about the US?", ordered(last, (d) => series(d) && d.geo === us, 10), "rounds"],
    ["Same for " + year, ordered(year, series, 10), "rounds"],
    ["And in " + (last - 1) + "?", ordered(last - 1, series, 10), "rounds"],
    [
      "How many of those rounds were in the US?",
      ordered(last, series, 10).filter((id) => deals.find((d) => d.id === id).geo === us),
      "market",
    ],
    ["Which investors appeared multiple times?", ordered(last, series, 10), "investors"],
  ]) {
    const t = await ask(q, [pinned]);
    check(
      t.result?.plan.kind === kind &&
        isDeepStrictEqual(t.result.selection.ids, ids) &&
        auditAnswer(data, t.result).valid,
      "follow " + contextual,
    );
    contextual++;
  }
  // Dashboard choices are intentional. Even a failed intervening request
  // must not turn the last ranked list into the dashboard's market.
  const usBase = startingPlan({ ...base.f, geo: us }, "all");
  const blocked = await ask("Show individual rounds under $50M", [pinned], usBase);
  check(blocked.error && !blocked.result, "refusal");
  const follow = await ask("Who led these rounds?", [pinned, blocked]);
  check(isDeepStrictEqual(follow.result?.selection.ids, pinned.result.selection.ids), "refusal follow-up");
  const fresh = await ask(independent[0], [pinned, blocked], usBase);
  const rows = data.cubes.tgs;
  let n = 0;
  for (const [i, m] of rows.m.entries()) if (m >= base.f.from && rows.geo[i] === us) n += rows.n[i];
  check(
    fresh.result?.now.n === n && fresh.result.plan.f.geo === us && !fresh.result.selection.recordOnly,
    "dashboard",
  );
  return { ...counts, contextual, afterRefusal: 2 };
}
