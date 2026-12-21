import { AskError } from "./askPeriod";
import { type Plan, marketTerms } from "./askPlan";
import { normalize } from "./askSearch";
import { seriesTerm } from "./roundSeries";

export type Scope = "dashboard" | "follow" | "repeat";
type Context = { scope: Scope; question: string; prior?: Plan; ratio?: Plan["ratio"] };

// A complete question starts from the dashboard even inside a long chat.
// Only a reference, a short refinement or an explicit UI action may read history.
const reference =
  /\b(?:these|those|them|of that (?:list|group|set)|that (?:selection|result|market|round|deal|company|list)|the (?:above|previous) (?:answer|results|selection)|their (?:activity|investments|participation|rounds|investors|lead investors|leads|backers|companies|valuations))\b/;
const refinement =
  /^(?:(?:now|and|please) )?(?:(?:show|give) (?:me )?)?(?:only|just|filter (?:to|by)|narrow (?:to|it to)|limit (?:to|it to)|exclude|remove|strip out|take out|leave out|include all rounds|clear (?:the )?(?:rank|limit|selection)|all (?:matches|results|stages|regions|industries|themes|sizes|series)$)\b/;
const shortFollow =
  /^(?:who (?:led|invested|participated|backed|were the leads)|which (?:investors|leads|backers) (?:participated|appeared|invested|showed up)(?: multiple times| more than once| twice or more| at least twice| in multiple rounds)?|(?:show (?:me )?|list )?(?:the )?(?:underlying companies|repeat investors|repeat leads)|how (?:many|much)|how much (?:in total|altogether)|what (?:was|is) (?:the |their )?total|what (?:changed|drove it)|who led it|how many were there)$/;
const replacement =
  /^(?:(?:and|now) )?(?:(?:(?:show|do|run) (?:me )?)?(?:the )?same (?:thing )?(?:for|in|but (?:for|in))|what about|how about|and (?:in|for)|now (?:in|for))\s+/i;
const explicitReset = /^(?:new (?:question|search)|reset|start over)\b[\s,:.-]*/i;

// For "same for 2025", repeat the operation with new dates, never carry
// the IDs. "Of those, only US" instead intersects the pinned IDs.
export function questionScope(question: string, base: Plan, prior?: Plan, follow = false): Context {
  const fresh = (text: string): Context => ({ scope: "dashboard", question: text });
  if (explicitReset.test(question)) return fresh(question.replace(explicitReset, ""));
  const q = normalize(question);
  // Resolve conversational grammar before product retrieval. Words like
  // "ones" and "each" are references, never product keywords.
  const inside = (text: string, ratio?: Plan["ratio"]): Context => {
    if (!prior) throw new AskError("Choose a set of rounds or companies before asking about those results.");
    return { scope: "follow", question: text, prior, ratio };
  };
  if (
    /^what (?:share|percentage|percent|proportion) of (?:all |global |total )+(?:global )?(?:vc |venture )?(?:capital|funding|investment|dollars)(?: invested)? (?:is|was|did) (?:that|this|it|they|those)(?: represent| account for)?$/.test(
      q,
    )
  )
    return inside("How much capital?", "global");
  if (
    /^what (?:share|percentage|percent|proportion) (?:is|was) (?:that|this|it)$/.test(q) &&
    prior?.selected?.by === "rounds" &&
    prior.kind === "market" &&
    prior.f.measure === "n"
  )
    return inside("How many deals?", "ranking");
  if (
    /\b(?:percentage|percent|proportion|share)\b/.test(q) &&
    !/\b(?:industries|industry|sector|sectors|gained|lost|gaining|losing|gainers|losers)\b/.test(q) &&
    !/^(?:show )?(?:all )?share$/.test(q)
  )
    throw new AskError(
      "Specify the denominator. After a selection, ask “What share of all VC funding was that?”",
    );
  const countReference =
    /^(?:how many|what number of) (?:unique |distinct )?(companies|startups|firms|rounds|deals|financings|investors|lead investors) (?:was|is|were|are|does|did) (?:that|this|there in (?:those|these)|in (?:those|these))(?: represent| include| cover| in total)?$/.exec(
      q,
    );
  if (countReference) return inside("How many " + countReference[1] + "?");
  if (
    /^(?:which ones|which (?:deals|rounds|companies) (?:were|are) (?:those|these|they)|show (?:me )?(?:those|them|these)(?: (?:rounds|deals|companies))?|list them|which ones (?:were|are) (?:they|those))$/.test(
      q,
    )
  ) {
    if (prior?.kind === "investors" && !/\b(?:companies|deals|rounds)\b/.test(q))
      return inside(prior.leads ? "Show lead investors" : "Show investors");
    return inside(
      /\bcompanies\b/.test(q) || (q === "which ones" && prior?.kind === "companies")
        ? "Show companies"
        : "Show rounds",
    );
  }
  if (
    /^(?:who (?:led|was the lead (?:investor )?(?:on|in))|which investors led) each(?: (?:of (?:these|those|them) )?(?:round|deal|financing)s?| of them)?$/.test(
      q,
    )
  )
    return inside("Show rounds");
  if (
    /^how much (?:did|have|has) (?:they|it|these companies|those companies) (?:raise|raised)(?: in total| altogether| combined)?$/.test(
      q,
    )
  ) {
    if (prior?.kind === "investors" || prior?.entityRole === "investor")
      throw new AskError(
        "Specify a company or ask for the total size of those rounds. Investor checks are unavailable.",
      );
    return inside("How much capital?");
  }
  if (/^(?:what (?:was|is) )?their median (?:post money )?valuation$/.test(q))
    return inside("Median valuation");
  if (/^how many (?:rounds|deals|financings) (?:did|have|has) (?:they|it) (?:raise|raised)$/.test(q)) {
    if (prior?.entityRole !== "issuer")
      throw new AskError("Name the company or choose its financing history first.");
    return inside("How many deals?");
  }
  if (
    /^(?:show|list)(?: me)? the (?:companies|rounds|deals|investors|lead investors)$/.test(q) &&
    prior &&
    !prior.investorView
  )
    return inside(q);
  if (/^(?:show|list|give)(?: me)? (?:the )?(?:other|next|remaining|rest)\b/.test(q))
    throw new AskError(
      "Open Full Answer & Sources to see the remaining results, or request a larger ranking.",
    );
  if (/^how many (?:of (?:these|those|them) )?did .+ (?:lead|back|fund|invest in)$/.test(q)) {
    if (prior?.topic)
      throw new AskError(
        "Start from a round list without a company or investor name to filter by participant.",
      );
    return inside(q.replace(/^how many (?:of (?:these|those|them) )?did /, "how many deals did "));
  }
  if (/^how many were there$/.test(q)) return inside("How many deals?");
  const subset = question.match(
    /^(?:and )?(how many|which)(?: ones)?(?: of (?:them|those|these))? (?:are|were) (.+)$/i,
  );
  if (
    subset &&
    !/\b(?:founders?|ceos?)\b/i.test(subset[2]) &&
    !/^(?:there|(?:the )?(?:top|largest|biggest|most))\b/i.test(subset[2])
  ) {
    const filter = subset[2]
      .replace(/^(?:based |located )?in (?:the )?/i, "")
      .replace(/\s+(?:companies|deals|rounds)\??$/i, "");
    return inside((subset[1].toLowerCase() === "which" ? "Show rounds " : "How many deals ") + filter);
  }
  if (
    /^(?:and )?(?:which ones|who led each|how many were (?!there)|what percentage|how much did they)\b/.test(
      q,
    )
  )
    throw new AskError("Choose a specific filter or ask to list the selected rounds.");
  if (
    /^and (?:q[1-4](?: 20\d\d)?|20\d\d|last year|this year|the us|europe|asia|series [a-z]\d?|seed|ai)$/.test(
      q,
    )
  )
    return questionScope("Same for " + q.slice(4), base, prior, follow);
  const again = question.match(replacement);
  const part = again && question.slice(again[0].length).replace(/^(?:just |only )?(?:the )?/i, "");
  const refers = reference.test(q);
  if (
    part &&
    !refers &&
    !/\b(?:how|who|why|what|which|show|find|list|top|largest|biggest|total|count|median|most active|deals|rounds|companies|investors|capital|funding|valuations?)\b/i.test(
      part,
    )
  ) {
    if (!prior) {
      if (/\bsame\b/.test(q)) throw new AskError("Ask a question before repeating it for another market.");
      return fresh(question);
    }
    if (prior.removed || prior.excludeCode || prior.age || prior.f.omit)
      throw new AskError(
        "This answer has fixed exclusions or dates. Ask a new question with the filters you want.",
      );
    const next = { ...prior, f: { ...prior.f } };
    delete next.selected;
    // Switching stage and reported series are alternatives in a shorthand
    // question. Deliberate dashboard constraints are handled by the caller.
    const label = seriesTerm(part)?.label;
    if (label && !prior.series) next.f.stage = base.f.stage;
    if (marketTerms(normalize(part)).stage && prior.f.stage === null) delete next.series;
    return { scope: "repeat", question: part, prior: next };
  }
  if (again && !refers && !follow) return fresh(part || question);
  if (!prior) {
    if (follow || refers || /^(?:who led|how many|how much|same|who led it)$/.test(q))
      throw new AskError("Choose a set of rounds or companies before asking about those results.");
    return fresh(question);
  }
  if (
    !follow &&
    !refers &&
    !(refinement.test(q) && !/^(?:just|only) (?:show|tell|give|find|list|rank|how|what|who)\b/.test(q)) &&
    !shortFollow.test(q) &&
    !/^(?:us|europe|asia|seed|ai|series [a-z]\d?) only$/.test(q)
  )
    return fresh(question);
  const text = question
    .replace(/^(?:now |and )?(?:filter (?:to|by)|narrow (?:it )?to|limit (?:it )?to) /i, "Only ")
    .replace(/^(?:now |and |please )(?=exclude|remove|only|just)/i, "")
    .replace(/^(?:of|among|within) (?:these|those) (?:results|matches|rounds|deals|companies),?\s+/i, "")
    .replace(/^(?:who|which investors) participated\??$/i, "Who invested in these rounds?")
    .replace(/^who led it\??$/i, "Who led these rounds?")
    .replace(/^how many(?: were there| of (?:them|those|these))?\??$/i, "How many deals?")
    .replace(/^how many of (them|those|these) (?:are|were)\b/i, "how many deals were")
    .replace(/^what (?:was|is) (?:the |their )?total\??$/i, "How much capital?")
    .replace(/^how much altogether\??$/i, "How much capital?");
  return { scope: "follow", prior, question: text };
}
