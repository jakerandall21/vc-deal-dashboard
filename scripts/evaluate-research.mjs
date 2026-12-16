// Use raw dates, PitchBook labels, IDs and integer cents for the oracle.
// No prompts, text, IDs, amounts, user data or exception payloads in CI logs.
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(import.meta.url);
const cents = (v) => Math.round(v * 1e8);
const rank = (a, b) => b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id);
function sum(raw, indices) {
  let n = 0,
    cap = 0;
  for (let i = 0; i < raw.m.length; i++)
    if (indices.has(raw.m[i])) {
      n += raw.n[i];
      cap += cents(raw.cap[i]);
    }
  return { n, cap };
}
export async function evaluateResearch(data, dir, gaps) {
  const { meta, deals, cubes } = data;
  const load = (name) => require(resolve(dir, name + ".js"));
  const { startingPlan } = load("askPlan");
  const { researchQuestion } = load("researchQuestion");
  const { AskError } = load("askPeriod");
  const { auditCoverage } = load("ledger");
  const { auditAnswer } = load("askEvidence");
  gaps ??= auditCoverage(data).gaps;
  const base = startingPlan(
    {
      from: 0,
      to: meta.months.length - 1,
      measure: "cap",
      gran: "month",
      stage: null,
      geo: null,
      band: null,
      branch: null,
      leaf: null,
    },
    "all",
  );
  const years = [...new Set(meta.months.map((m) => m.slice(0, 4)))];
  const us = meta.geos.findIndex((g) => g.id === "us" || /^(united states|u\.?s\.?)$/i.test(g.name));
  const durations = [];
  const prompts = new Set();
  let denied = 0,
    exact = 0,
    proofs = 0;
  let stage = "inputs";
  const check = (ok) => {
    if (!ok) throw Error("Research check failed at " + stage);
  };
  try {
    check(us >= 0 && years.length);
    for (const year of years) {
      for (const [label, lo, hi] of [
        ["", 1, 12],
        ["January ", 1, 1],
        ["Q1 ", 1, 3],
        ["Q2 ", 4, 6],
        ["Q3 ", 7, 9],
      ]) {
        const period = label + year;
        const months = meta.months.filter(
          (m) => m.startsWith(year) && +m.slice(5) >= lo && +m.slice(5) <= hi,
        );
        if (!months.length || (label && months.length !== hi - lo + 1)) continue;
        const indices = new Set(months.map((m) => meta.months.indexOf(m)));
        const rows = deals.filter((d) => months.includes(d.date.slice(0, 7))).sort(rank);
        const global = sum(cubes.tgs, indices);
        for (const cube of Object.values(cubes)) {
          const other = sum(cube, indices);
          check(global.n === other.n && global.cap === other.cap);
        }
        for (const [name, query, filter, limit, kind] of [
          ["market", "How much VC capital was invested", null, 0, "market"],
          ["volume", "How many VC deals", null, 0, "market"],
          ["largest", "Largest 5 financings", () => true, 5],
          ["seed", "What were the top 10 seed deals", (r) => r.type === "Seed Round", 10],
          ["series", "What were the ten largest Series A rounds", (r) => r.series === "Series A", 10],
          ["region", "Top 3 US deals", (r) => r.geo === us, 3],
          ["combined", "Top 5 US Series A rounds", (r) => r.geo === us && r.series === "Series A", 5],
          ["threshold", "Largest 3 rounds above $150M", (r) => r.size > 150, 3],
          ["pricing", "Median post money valuation", () => true, 0, "pricing"],
          ["participants", "Most active investors", () => true, 0, "investors"],
        ]) {
          stage = name + "-" + label.trim() + "-" + year;
          const q = query + " in " + period + "?";
          check(!prompts.has(q));
          prompts.add(q);
          const start = performance.now();
          const [{ result: a }] = await researchQuestion(data, gaps, base, q);
          durations.push(performance.now() - start);
          check(a.plan.kind === (kind ?? "rounds") && a.plan.f.measure === (name === "volume" ? "n" : "cap"));
          check(meta.months[a.plan.f.from] === months[0] && meta.months[a.plan.f.to] === months.at(-1));
          check(!a.plan.topic && (a.plan.f.geo === us) === ["region", "combined"].includes(name));
          if (name === "seed") check(/^seed(?: round| stage| vc)?$/i.test(meta.stages[a.plan.f.stage]?.name));
          if (["combined", "series"].includes(name)) check(a.plan.series === "Series A");
          if (!filter) {
            check(!a.selection.recordOnly && a.now.n === global.n && cents(a.now.cap) === global.cap);
          } else {
            const full = rows.filter(filter),
              selected = limit ? full.slice(0, limit) : full;
            check(a.selection.recordOnly && a.selection.matchedIds.length === full.length);
            const ids = new Set(a.selection.matchedIds);
            check(full.every((d) => ids.has(d.id)));
            check(
              a.now.n === selected.length &&
                cents(a.now.cap) === selected.reduce((n, d) => n + cents(d.size), 0),
            );
            if (limit)
              check(
                a.plan.selected.limit === limit &&
                  selected.every(
                    (d, i) =>
                      a.selection.ids[i] === d.id &&
                      a.lines[i].value === d.size &&
                      a.lines[i].ids[0] === d.id,
                  ),
              );
            if (name === "pricing") {
              const priced = rows
                .map((d) => d.post)
                .filter((n) => n > 0)
                .sort((a, b) => a - b);
              const mid = Math.floor(priced.length / 2);
              const median = priced.length ? (priced[mid] + priced[priced.length - 1 - mid]) / 2 : null;
              check(a.valuation.median === median && a.valuation.pricedIds.length === priced.length);
            }
            if (name === "participants")
              check(
                !a.plan.leads &&
                  a.lines.every(
                    (line) => line.ids.length === new Set(line.ids).size && line.value === line.ids.length,
                  ),
              );
          }
          exact++;
          check(auditAnswer(data, a).valid);
          proofs++;
        }
      }
      for (const prefix of [
        "Show individual rounds below $50M",
        "Top 5 Series A or Series B deals",
        "Show investor check sizes",
        "Top 3 seed rounds in Germany",
        "What was average revenue",
      ]) {
        stage = "refusal-" + year + "-" + denied;
        const q = prefix + " in " + year;
        check(!prompts.has(q));
        prompts.add(q);
        let refused = false;
        try {
          await researchQuestion(data, gaps, base, q);
        } catch (e) {
          refused = e instanceof AskError;
        }
        check(refused);
        denied++;
      }
    }
    durations.sort((a, b) => a - b);
    const p = (x) => Math.round(durations[Math.ceil(x * durations.length) - 1]);
    return { prompts: prompts.size, exact, proofs, denied, medianMs: p(0.5), p95Ms: p(0.95) };
  } catch (err) {
    if (meta.runId === "fixture-v2") throw new Error(stage, { cause: err });
    throw Error("Preview withheld. Financial control failed at " + stage);
  }
}
