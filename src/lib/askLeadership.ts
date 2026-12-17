import { AskError } from "./askPeriod";
import type { Plan } from "./askPlan";
import { keyOf, directory, networks, type LeadershipBook, type PeopleFilter } from "./leadership";
import type { Deal } from "./types";

// Match a complete question. Unknown clauses must never disappear into a count.
export function leadershipQuestion(
  q: string,
  book: LeadershipBook | undefined,
  rows: Deal[],
  base: Plan,
  calendarLength: number,
  history?: Plan,
): Plan | undefined {
  if (/\bfounders fund\b/.test(q)) return;
  q = q.replace(/\bco founded\b/g, "founded").replace(/\bco ?(founders?)\b/g, "$1");
  const refinement =
    /^(?:which|who) (?:of )?(?:them|those|these)(?: people| founders| ceos)? (?:previously )?worked (?:at|for) (.+)$/.exec(
      q,
    );
  if (refinement && history?.people) {
    if (history.people.employer || history.people.role === "all")
      throw new AskError("Choose a single founder or CEO group before filtering by earlier affiliation.");
    q = (history.people.role === "ceo" ? "ceos" : "founders") + " from " + refinement[1];
  }
  const allYears = / (?:across|for|in) all years$/.test(q);
  if (allYears) q = q.replace(/ (?:across|for|in) all years$/, "");
  if (
    !/\b(?:founders?|cofounders?|ceos?|chief executive|founded by|who founded|founder dna|leadership)\b/.test(
      q,
    )
  )
    return;
  if (!book) throw new AskError("Leadership sources are unavailable for this release.");
  const list = directory(book, rows);
  const filter: PeopleFilter = {
    role: /\bceos?\b|chief executive/.test(q) ? "ceo" : /found/.test(q) ? "founder" : "all",
  };
  const text = q
    .replace(/^(?:who is |who s |who are )?(.+?) s (founders?|ceo)$/, "$2 of $1")
    .replace(/^who (?:co )?founded (?:the company )?(.+)$/, "founders of $1")
    .replace(/^(?:show me|list|find|show|which|what) (?:the )?/, "")
    .replace(/^who are (?:the )?(founders|ceos) (?:of|at) /, "$1 of ")
    .replace(/^(.+?) (founders?|ceo)$/, (s, label, role) =>
      /^(?:former|ex) /.test(label) ? s : role + " of " + label,
    )
    .replace(/^companies (?:started|built) by /, "companies founded by ");
  const alumni =
    /^(?:founders?|ceos?|companies|startups) (?:who |that )?(?:(?:previously |formerly |have |once )?worked (?:at|for)|from|with (?:founders|ceos) (?:from|who worked at)|(?:were )?founded by (?:former|ex)) (.+?)(?: employees?| alumni| founders?)?$/.exec(
      text,
    );
  const company =
    /^(?:who (?:co )?founded|(?:who (?:is|are|s) )?(?:the )?(?:founders?|ceos?|chief executive|leadership|founder dna) (?:at|of|for)) (.+)$/.exec(
      text,
    );
  const name = /^(?:companies |startups )?(?:were )?founded by (.+)$/.exec(text);
  const people = list.flatMap((r) => r.people);
  const match = (labels: string[], term: string) => {
    const hits = [...new Set(labels.filter((x) => keyOf(x) === keyOf(term)))];
    if (hits.length !== 1)
      throw new AskError(
        "No unique match in the sourced leadership records. Try an exact person or organization name in Companies → Leadership.",
      );
    return hits[0];
  };
  if (alumni) {
    const network = /^(.+) (?:network|family|ecosystem)$/.exec(alumni[1]);
    if (network) {
      filter.employer = match(Object.keys(networks), network[1]);
      filter.network = true;
    } else
      filter.employer = match(
        people.flatMap((p) => p.previous.map((x) => x.employer)),
        alumni[1],
      );
    if (refinement && history?.people) Object.assign(filter, history.people);
    if (filter.role === "all") filter.role = "founder";
  } else if (company) {
    const label = company[1];
    if (/^(these|those) (companies|startups)$/.test(label)) {
      if (!history?.selected) throw new AskError("Start with a ranked set of rounds or specify a company.");
    } else {
      const hits = list.filter(({ d }) =>
        [d.company, d.company.split(" (")[0]].some((x) => keyOf(x) === keyOf(label)),
      );
      if (hits.length !== 1)
        throw new AskError(
          "Choose one exact company from Companies → Leadership. Coverage is limited to the top 250.",
        );
      filter.companyId = hits[0].d.companyId;
    }
  } else if (name)
    filter.name = match(
      people.map((x) => x.name),
      name[1],
    );
  else if (
    !/^(?:founders|ceos|leadership|founder dna)(?: (?:in|for|of|across) (?:the )?top 250(?: companies| deals)?)?$/.test(
      text,
    )
  )
    throw new AskError(
      "Try “Who founded Stripe?” or “Which founders worked at OpenAI?” Use dashboard filters for the market.",
    );
  const source = history ?? base;
  if (
    source.topic ||
    source.age ||
    source.drop ||
    source.repeat ||
    source.investorView ||
    (source.people && !refinement)
  )
    throw new AskError("Ask a new leadership question or start from a simple round ranking.");
  if (allYears && history) throw new AskError("Ask a new leadership question across all years.");
  const f = allYears ? { ...source.f, from: 0, to: calendarLength - 1, compareFrom: undefined } : source.f;
  return { ...source, f, kind: "rounds", leads: false, people: filter, take: 10 };
}
