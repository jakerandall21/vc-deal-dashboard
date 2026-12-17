import { AskError } from "./askPeriod";
import { type Plan, marketTerms } from "./askPlan";
import { normalize } from "./askSearch";
import { seriesTerm } from "./roundSeries";

export type Scope = "dashboard" | "follow" | "repeat";
type Context = { scope: Scope; question: string; prior?: Plan };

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
