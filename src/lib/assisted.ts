import type { Data } from "./ledger";
import type { Meta } from "./types";
import { AskError, askPeriod } from "./askPeriod";
import { interpret, marketTerms, type Plan } from "./askPlan";
import { entityName, normalize } from "./askSearch";
import { executePlan } from "./answerWithSearch";
import { source, type Gaps } from "./intelligence";
import { seriesTerm } from "./roundSeries";
import { isIntent, type QuestionIntent } from "./questionIntent";

export type Planner = "rules" | "assisted" | "fallback" | "controls";
const numerals =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );
const vocabulary = new Set(
  (
    "a an the in on for of by from during across around within worldwide globally global all stages geographies regions " +
    "what was were which who how where did do are have has much many most money total number count dollars invested deployed raised " +
    "can could you please give show list tell get find me rank ranked take top largest biggest leading led active " +
    "capital size amount venture vc funding deals deal financings financing rounds round companies startups firms investors participants leads " +
    "why drove drivers change changed industries sectors share valuation valuations median post pricing discrepancies flags " +
    "to last this year quarter month ltm ttm ytd since ever " +
    "raises attracted attract pulled pull brought bring took take landed land secured secure cash home closed come came out " +
    "leaderboard scored score bagged saw see flowed went into tally up closed wrap wrapped clocked in raked rake haul hauled down"
  ).split(" "),
);
const dateWords =
  /\b(?:20\d\d|q[1-4]|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|ltm|ttm|ytd|ever|(?:last|this) (?:year|month|quarter))\b/g;

// Only first-turn finance questions with independently identifiable constraints
// leave Atlas. Unknown tokens, names, subgroups and history stay on the rules path.
function frame(question: string) {
  if (!question.trim() || question.length > 360 || /[^\w\s?.!',’&-]/.test(question)) return;
  const series = seriesTerm(question);
  if (!series || series.label === null) return;
  const q = normalize(
    series.rest
      .toLowerCase()
      .replace(/\bu\.s\.(?:a\.)?|\bu\.s\b/g, "us")
      .replace(/['’]s\b/g, ""),
  );
  if (
    /\b(?:this quarter|last quarter|year to date|from|since|last|this)\b/.test(
      q.replace(/\b(?:from )?(?:this year|last year|this month|last month|last quarter)\b/g, ""),
    )
  )
    return;
  const { stage, region, remainder } = marketTerms(q);
  const dates = remainder.match(dateWords) ?? [];
  const quantities: number[] = [];
  const rest = remainder.replace(dateWords, " ");
  for (const word of rest.split(/\s+/).filter(Boolean)) {
    if (vocabulary.has(word)) continue;
    const n = /^\d{1,2}$/.test(word) ? Number(word) : numerals.indexOf(word);
    if (n < 1 || n > 25) return;
    quantities.push(n);
  }
  if (
    quantities.length > 1 ||
    !/\b(deals?|rounds?|financings?|raises|money|funding|cash|capital|companies|startups|investors|industries|valuations?)\b/.test(
      q,
    )
  )
    return;
  return {
    q,
    dates: dates.join(" "),
    series: series.label ?? null,
    limit: quantities[0] ?? null,
    stage: stage?.id ?? (/\ball stages\b/.test(q) ? "all" : null),
    region:
      region?.id ?? (/\b(?:worldwide|global|globally|all geographies|all regions)\b/.test(q) ? "all" : null),
    filters: [stage?.phrase.exec(q)?.[0], region?.phrase.exec(q)?.[0]].filter(Boolean).join(" "),
  };
}

const ambiguous = () =>
  new AskError(
    "I couldn’t verify the requested ranking and filters. Try “Top 10 Seed rounds in 2026” or specify one market total.",
  );
const wording: Record<Exclude<QuestionIntent["operation"], "unsupported">, string> = {
  rank_rounds: "deals",
  rank_companies: "companies",
  investors: "investors",
  leads: "lead investors",
  deal_count: "how many deals",
  total_capital: "how much capital",
  median_post: "median post money valuation",
  drivers: "what drove funding",
  industries: "which industries",
  flags: "valuation discrepancies",
};
function matchesOperation(q: string, op: QuestionIntent["operation"]) {
  if (/\b(?:how many|number of|count|tally)\b/.test(q))
    return op === "deal_count" && /\b(?:rounds?|deals?|financings?|raises)\b/.test(q);
  if (/\b(?:how much|total)\b/.test(q)) return op === "total_capital";
  if (/\b(?:valuation|valuations|pricing|flags|discrepancies)\b/.test(q))
    return /\b(?:flags|discrepancies)\b/.test(q) ? op === "flags" : op === "median_post";
  if (/\b(?:leads|led|leading)\b/.test(q)) return op === "leads";
  if (/\b(?:investors|participants)\b/.test(q)) return op === "investors";
  if (/\b(?:industries|sectors)\b/.test(q)) return op === "industries";
  if (/\b(?:why|drove|drivers|changed)\b/.test(q)) return op === "drivers";
  if (/\b(?:companies|startups|firms)\b/.test(q)) return op === "rank_companies";
  if (/\b(?:top|largest|biggest|most|leaderboard|rank|ranked|which)\b/.test(q)) return op === "rank_rounds";
  return op === "total_capital" || op === "rank_rounds";
}

export function compileIntent(meta: Meta, question: string, base: Plan, intent: QuestionIntent): Plan {
  const facts = frame(question);
  if (
    !facts ||
    !isIntent(intent) ||
    intent.operation === "unsupported" ||
    intent.stage !== facts.stage ||
    intent.series !== facts.series ||
    intent.region !== facts.region ||
    intent.limit !== facts.limit ||
    normalize(intent.period ?? "") !== facts.dates ||
    !matchesOperation(facts.q, intent.operation)
  )
    throw ambiguous();
  // Keep calendar semantics, including the comparison, independent of the model.
  const f = askPeriod(meta, question.toLowerCase(), base.f);
  const ranked = intent.operation === "rank_rounds" || intent.operation === "rank_companies";
  if (intent.limit && !ranked && !["investors", "leads"].includes(intent.operation)) throw ambiguous();
  const rank = intent.limit ? "top " + intent.limit : ranked ? "show" : "";
  const explicit = [
    intent.stage === "all" ? "all stages" : "",
    intent.region === "all" ? "worldwide" : "",
    facts.filters,
    facts.series,
  ].join(" ");
  const plan = interpret(meta, [rank, wording[intent.operation], explicit, facts.dates].join(" "), base);
  if (
    (plan.series ?? null) !== (facts.series ?? base.series ?? null) ||
    plan.f.from !== f.from ||
    plan.f.to !== f.to ||
    plan.f.compareFrom !== f.compareFrom ||
    (ranked && intent.limit && plan.requestTop !== intent.limit) ||
    plan.topic
  )
    throw ambiguous();
  return plan;
}

async function requestIntent(release: string, question: string) {
  const response = await fetch("/api/plan", {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ release, question }),
    signal: AbortSignal.timeout(8500),
  });
  if (!response.ok) throw ambiguous();
  const payload = await response.json();
  if (payload?.release !== release || !isIntent(payload.intent)) throw ambiguous();
  return payload.intent as QuestionIntent;
}

export async function planQuestion(
  data: Data,
  base: Plan,
  question: string,
  history?: Plan,
  enabled = false,
) {
  const { meta } = data,
    rows = source(data).deals;
  if (!rows) throw new AskError(data.rowError ?? "Records are still loading. Try again in a moment.");
  const local = () => interpret(meta, question, base, history, (q) => entityName(rows, q));
  if (history || base.selected || base.removed || meta.runId === "SYNTHETIC" || entityName(rows, question))
    return { plan: local(), planner: "rules" as const };
  const facts = frame(question);
  if (!facts) return { plan: local(), planner: "rules" as const };
  // Never degrade a financial paraphrase into a product keyword search.
  let exact: Plan | undefined;
  try {
    const p = local();
    if (
      !p.topic &&
      (!facts.limit || p.requestTop === facts.limit || (p.kind === "investors" && p.take === facts.limit)) &&
      !/\b(?:leaderboard|raises|cash|tally|closed)\b/.test(facts.q)
    )
      exact = p;
  } catch (error) {
    if (!(error instanceof AskError) || !/couldn’t map/.test(error.message)) throw error;
  }
  if (enabled) {
    try {
      const proposal = compileIntent(meta, question, base, await requestIntent(meta.runId, question));
      if (
        exact &&
        (proposal.kind !== exact.kind ||
          proposal.requestTop !== exact.requestTop ||
          proposal.leads !== exact.leads ||
          proposal.f.stage !== exact.f.stage ||
          proposal.series !== exact.series ||
          proposal.f.geo !== exact.f.geo ||
          proposal.f.measure !== exact.f.measure)
      )
        throw ambiguous();
      return { plan: exact ?? proposal, planner: "assisted" as const };
    } catch {
      if (!exact) throw ambiguous();
    }
  }
  if (!exact) throw ambiguous();
  return { plan: exact, planner: enabled ? ("fallback" as const) : ("rules" as const) };
}

export async function askAssisted(
  data: Data,
  gaps: Gaps,
  base: Plan,
  question: string,
  history?: Plan,
  enabled = false,
) {
  const { plan, planner } = await planQuestion(data, base, question, history, enabled);
  return { result: await executePlan(data, gaps, plan), planner };
}
