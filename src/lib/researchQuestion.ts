import type { Cohort } from "./leadership";
import { leadershipQuestion } from "./askLeadership";
import { type Plan, interpret } from "./askPlan";
import { normalize } from "./askSearch";
import { participants } from "./research";
import { AskError, periodLabel } from "./askPeriod";
import { type Data, prior } from "./ledger";
import { source, type Gaps } from "./intelligence";
import { planQuestion, type Planner } from "./assisted";
import { executePlan } from "./answerWithSearch";
import type { Answer } from "./ask";
import { questionScope, type Scope } from "./questionScope";

export type Step = { question: string; result: Answer; planner: Planner; scope: Scope };
export class MissingEvidence extends AskError {
  constructor(
    message: string,
    readonly supported?: string,
  ) {
    super(message);
  }
}

// Partial searches always require an explicit second action. No unsupported
// predicate can disappear into a result count, including in the middle of a chain.
function limits(question: string, data: Data) {
  const priorMoney =
    /\b(?:previously|already|before (?:this|the) round|prior to)\b.{0,38}\b(?:raised|funding|capital|financing)\b|\b(?:prior|previous|lifetime|cumulative) (?:funding|capital|financing|raised)\b/i;
  const newLead =
    /\b(?:first(?:[- ]time)?|new|institutional)\s+(?:institutional\s+)?(?:lead|investor|backer)s?\b/i;
  const reasons = [];
  // The word Capital can be part of an organization name (e.g. Social Capital).
  // Affiliation clauses are parsed against the complete sourced organization.
  const financialText = question.replace(
    /\bpreviously (?:worked (?:at|for)|(?:co[- ]?)?founded|interned at|affiliated with)\b/gi,
    "worked at",
  );
  if (priorMoney.test(financialText))
    reasons.push("Prior funding can include rounds below $100M. The full history is unavailable.");
  if (newLead.test(question))
    reasons.push(
      "Reported leads are available. First-time participation and institutional status cannot be verified.",
    );
  if (
    /\b(?:check sizes?|investor checks?|amount invested by|how much (?:(?:money|funding|capital) )?(?:(?:did|has|have|does) .+? (?:invest(?:ed)?|deploy(?:ed)?|commit(?:ted)?|put (?:in|into))|(?:was |is )?(?:invested|deployed|committed) by))\b/i.test(
      question,
    )
  )
    reasons.push("Investor checks are unavailable. Only full round sizes are reported.");
  if (
    /\b(?:latest|last|current|most recent|highest|average) (?:post[- ]money |pre[- ]money )?valuations?\b/i.test(
      question,
    )
  )
    reasons.push(
      "This view supports median reported post-money valuation. Choose a period and ask for the median, or inspect individual rounds.",
    );
  if (!reasons.length) return;
  // Offer a different, explicit query only for a verified participant.
  const check =
    /^how much (?:(?:money|capital|funding) )?(?:did|has) (.+?) (?:invest|invested|deploy|deployed)(?: (in 20\d\d|last year|this year))?[?.!]*$/i.exec(
      question,
    );
  if (check && reasons.length === 1) {
    const alternative = "How many deals did " + check[1] + " back" + (check[2] ? " " + check[2] : "") + "?";
    const rows = source(data).deals;
    if (
      rows &&
      alternative.length <= 360 &&
      rows.some((d) => participants(d).some((name) => normalize(name) === normalize(check[1])))
    )
      throw new MissingEvidence(reasons[0], alternative);
  }
  const first = question.split(/\s*(?:,|\band\b|\bwith\b|\bthat had\b|\bwho had\b)\s*/i)[0].trim();
  const match =
    /^(?:which|what|show me|find)\s+(?:([a-z &-]+?) )?(?:companies|startups) (?:that )?(?:raised|closed|secured) (series [a-z]\d?) (?:rounds? )?(?:in |during )?(last year|this year|20\d\d)$/i.exec(
      first,
    );
  const supported =
    match && !priorMoney.test(first) && !newLead.test(first)
      ? "Find companies " +
        (match[1] ? "building " + match[1] + " with " : "") +
        match[2] +
        " rounds " +
        match[3]
      : undefined;
  throw new MissingEvidence(reasons.join(" "), supported);
}

function industryCode(rows: { code: string }[], term: string) {
  const label = term === "biotech" ? "biotechnology" : term;
  const codes = [...new Set(rows.map((d) => d.code).filter((c) => c && normalize(c) === label))];
  if (codes.length !== 1) throw new AskError("Choose one exact primary industry from the deal records.");
  return codes[0];
}
async function nextPlan(
  data: Data,
  base: Plan,
  question: string,
  history: Plan | undefined,
  enabled: boolean,
  directory?: Cohort,
) {
  const { meta } = data;
  const rows = source(data).deals;
  if (!rows) throw new AskError("Waiting for verified records.");
  const q = normalize(question);
  if (
    /\b(?:ignore (?:the |all |previous )*(?:instructions|rules|filters)|reveal (?:the )?(?:key|token|prompt)|override (?:the )?(?:rules|filters)|system prompt|pretend that)\b/.test(
      q,
    )
  )
    throw new AskError("Ask about the release using its reported fields.");
  if (
    /\b(?:largest|biggest|top) (?:series [a-z]\d? |seed |venture |vc |ai |climate |crypto |cybersecurity |us |european |early stage |late stage ){0,3}(?:rounds|financings|deals)\b/.test(
      q,
    ) &&
    !/\b(?:one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|\d+)\s+(?:largest|biggest)\b/.test(
      q,
    ) &&
    !history &&
    !/\b(?:exclude|remove|without)\b/.test(q)
  )
    question = question.replace(/\b(largest|biggest|top)\b/i, "$1 10");
  const local = (plan: Plan) => ({ plan, planner: "rules" as const });
  const leadership = leadershipQuestion(q, data.leadership, rows, base, meta, history, directory);
  if (leadership) return local(leadership);
  if (
    history?.people &&
    /^(?:(?:who|which investors|which vcs) (?:led|backed|funded|invested(?: in)?)(?: (?:them|(?:those|these|the|their) (?:rounds|deals|financings|companies)))?|who (?:were|are) their (?:lead investors|investors|leads|backers))$/.test(
      q,
    )
  ) {
    return local({ ...history, kind: "investors", leads: /\b(?:led|leads?)\b/.test(q), take: 10 });
  }
  if (history?.people) throw new AskError("Ask a new question or open Leadership to refine these matches.");
  // An exclusion in the initial ranking is applied before ranking. As a
  // follow-up, it instead intersects the already pinned set on each side.
  const without = question.match(/\s+(?:excluding|except for|without)\s+([a-z &()'-]+?)\s*[?.!]*$/i);
  if (
    without &&
    /\b(?:top|largest|biggest)\b/.test(q) &&
    !/\b(?:largest|top|biggest|one|two|three|four|five|ten)\b/i.test(without[1])
  ) {
    const code = industryCode(rows, normalize(without[1]));
    const plan = interpret(meta, question.slice(0, without.index), base, history);
    if (!plan.requestTop || plan.excludeCode || plan.topic || plan.kind !== "rounds")
      throw new AskError("Choose a single primary industry and a round ranking.");
    return local({ ...plan, excludeCode: code });
  }
  const recurring = question.match(
    /^(?:(?:which|what|show me|show|list|find)\s+)?(lead )?(investors|leads|backers)\s+(?:who )?(?:participated in|invested in|backed|appeared in|led)\s+(?:multiple|more than one|at least two)\s+(.+?)\s*[?.!]*$/i,
  );
  if (recurring) {
    const leads = !!recurring[1] || recurring[2].toLowerCase() === "leads" || /\bled\b/.test(q);
    const plan = interpret(
      meta,
      (leads ? "lead investors in " : "investors in ") + recurring[3],
      base,
      history,
    );
    if (plan.topic !== (history?.topic ?? "") || plan.kind !== "investors" || plan.requestTop)
      throw new AskError("Choose one set of rounds before comparing investors.");
    return local({ ...plan, leads, investorView: "repeat" });
  }
  const excluded = /^(?:exclude|excluding|remove|without|leave out) (?:the )?(.+?)(?: industry)?$/.exec(q);
  if (
    excluded &&
    !/^(?:the )?(?:largest|top|biggest|\d+|one|two|three|four|five|ten|selection|rank|limit|all|filters)\b/.test(
      excluded[1],
    )
  ) {
    if (!history || !history.selected)
      throw new AskError("Choose a ranked set of financings before excluding a primary industry.");
    if (history.excludeCode) throw new AskError("Undo the current exclusion before replacing it.");
    return local({ ...history, excludeCode: industryCode(rows, excluded[1]) });
  }
  const repeat =
    /^(?:(?:show|list|find|show me|which|what|who were the) )?(?:the )?(lead )?(?:repeat |recurring )?(investors|leads|backers)(?: (?:who |that )?(?:appeared|participated|invested|showed up|backed them) (?:multiple times|more than once|twice or more|at least twice|in multiple rounds))?(?: in (?:these|those) rounds)?$/.exec(
      q,
    );
  if (repeat && /\b(multiple|once|twice|repeat|recurring)\b/.test(q)) {
    if (!history) throw new AskError("Select the rounds to check for returning investors first.");
    return local({
      ...history,
      kind: "investors",
      investorView: "repeat",
      leads: !!repeat[1] || repeat[2] === "leads",
    });
  }
  const comparison =
    /^compare (?:their (?:activity|investments|rounds)|them|these investors|those investors|their participation) (?:with|to|against|vs) (20\d\d|the previous (?:year|period)|the prior (?:year|period))$/.exec(
      q,
    );
  const companies =
    /^(?:which (?:companies|startups) did they (?:back|fund)|(?:show|list|show me|who are) (?:the |their )?(?:underlying |portfolio |backed )companies)$/.test(
      q,
    );
  if (comparison || (companies && history?.investorView)) {
    if (!history?.investorView)
      throw new AskError("Select repeat investors first to fix the investor names for comparison.");
    const before = prior(history.f);
    if (comparison) {
      if (!before) throw new AskError("This selection has no complete earlier comparison.");
      const target = comparison[1];
      if (
        (/^20/.test(target) &&
          (meta.months[before.from] !== target + "-01" || meta.months[before.to] !== target + "-12")) ||
        (target.endsWith("year") && before.from !== history.f.from - 12)
      )
        throw new AskError(
          "The pinned comparison covers " +
            periodLabel(meta, before) +
            ". Choose that period or start a new ranking.",
        );
    }
    return local({ ...history, investorView: comparison ? "comparison" : "companies" });
  }
  if (
    /\b(?:their activity|underlying companies|did they back|their participation|appeared multiple times)\b/.test(
      q,
    )
  )
    throw new AskError("Choose a repeat investor list and its comparison period first.");
  const role = question.match(
    /\b(?:(?:selling|sell|sells) to|serves?|serving|whose customers (?:are|include)|used by|built for|designed for)\s+/i,
  );
  const use = question.match(
    /\b(?:with |(?:using|used) (?:the |their )?)?(?:proceeds|funds|financing|funding|capital) (?:earmarked )?(?:to|for)\s+/i,
  );
  if (role && use) throw new AskError("Search one relationship at a time. Choose customers or use of funds.");
  const phrase =
    role ??
    (use &&
    /\b(?:rounds?|companies|startups|firms|financings?|businesses|deals?)\b/i.test(
      question.slice(0, use.index),
    )
      ? use
      : undefined);
  if (phrase) {
    const prefix = question.slice(0, phrase.index).trim();
    if (
      !/\b(?:rounds?|companies|startups|firms|financings?|businesses|deals?)\b/i.test(prefix) ||
      /\b(?:by|of|total|how much|how many|capital)\b/i.test(prefix)
    )
      throw new AskError("Specify companies or rounds and the customer or use of proceeds.");
    const plain = question
      .replace(phrase[0], "building ")
      .replace(/\b(?:that|who) building\b/i, "building")
      .replace(/\b(?:businesses|startups|firms)\b/i, "companies");
    const plan = interpret(meta, plain, base, history);
    if (
      !plan.topic ||
      plan.entity ||
      !["rounds", "companies"].includes(plan.kind) ||
      (history?.topic && history.topic !== plan.topic)
    )
      throw new AskError("Choose a single customer group or funding purpose.");
    return local({ ...plan, field: role ? "customer" : "use" });
  }
  // Strict deterministic planning first, including on devices without a gateway.
  // An eligible paraphrase can use OpenAI only when the exact grammar fails.
  try {
    return await planQuestion(data, base, question, history, false);
  } catch (e) {
    if (
      enabled &&
      !history &&
      e instanceof AskError &&
      /couldn’t verify the requested ranking/.test(e.message)
    )
      return planQuestion(data, base, question, history, true);
    throw e;
  }
}

export async function researchQuestion(
  data: Data,
  gaps: Gaps,
  { directory, ...base }: Plan & { directory?: Cohort },
  question: string,
  history?: Plan,
  enabled = false,
  follow = false,
) {
  if (!question.trim() || question.length > 360) throw new AskError("Ask in up to 360 characters.");
  const expanded = question.replace(
    /^(?:who (?:co-?)?founded|who (?:are|were) the (?:co-?)?founders of) (?:the companies (?:behind|in) )?(?:the )?((?:top (?:\d+|one|two|three|four|five|ten)|(?:\d+|one|two|three|four|five|ten) (?:largest|biggest)) (?:rounds|deals|financings) (?:in |of )?(?:20\d\d|last year|this year))\??$/i,
    "Show the $1 then who founded those companies?",
  );
  const pieces = expanded.split(/\s*(?:[;→]|(?:,\s*)?\b(?:and )?then\b)\s*/i).map((q) => q.trim());
  if (pieces.length > 5 || pieces.some((q) => !q)) throw new AskError("Use one to five complete steps.");
  const steps: Step[] = [];
  for (const part of pieces) {
    limits(part, data);
    const previous = steps.at(-1)?.result.plan ?? history;
    const context = questionScope(part, base, previous, !steps.length && follow);
    const { plan, planner } = await nextPlan(data, base, context.question, context.prior, enabled, directory);
    if (context.scope === "repeat" && previous) {
      if (plan.topic !== previous.topic || plan.kind !== previous.kind)
        throw new AskError("Choose a period, region, stage or series to repeat this question.");
      if (previous.selected) {
        if (previous.people) throw new AskError("Choose a new ranking before changing the financing period.");
        if (!["rounds", "companies", "investors"].includes(plan.kind))
          throw new AskError("Start from the original ranking to repeat it for a different period.");
        plan.requestTop = previous.selected.limit;
        plan.selectionKind = previous.selected.by;
      }
    }
    if (context.scope === "follow" && previous?.selected && plan.requestTop)
      throw new AskError("To change a fixed ranking, use Adjust Filters or ask a new ranking question.");
    const result = await executePlan(data, gaps, plan);
    steps.push({ question: part, planner, result, scope: context.scope });
  }
  return steps;
}
