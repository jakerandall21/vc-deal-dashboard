import { AskError, askPeriod } from "./askPeriod";
import type { Plan } from "./askPlan";
import { keyOf, networks, type Cohort, type LeadershipBook, type PeopleFilter } from "./leadership";
import type { Deal, Meta } from "./types";

// Read only a *complete* date clause. Years and months in a company or
// organization name must never be passed to the market parser on their own.
const month =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const date = "(?:(?:" + month + "|q[1-4]) )?20\\d{2}";
const period = new RegExp(
  "^(?:all (?:years|time|periods)|full history|(?:last|this|latest) month|(?:last|latest) (?:full )?quarter|(?:last|this|past) year|(?:last|trailing|past) (?:\\d+|three|six|twelve) months|(?:ytd|ttm|ltm)(?: (?:ending )?" +
    month +
    " 20\\d{2})?|(?:since |from )?" +
    date +
    "(?: (?:to|through) " +
    date +
    ")?)$",
);
const group =
  / (?:in|for|of|among|across|within) (?:the )?(?:(tracked|all time|period|selected period) )?(top 250|cohort)(?: companies| deals)?$/;
const noMatch = () =>
  new AskError(
    "No unique match in the sourced leadership records. Try an exact person or organization name in Companies → Leadership.",
  );
function unique(labels: string[], term: string) {
  const key = keyOf(term);
  const hits = new Set(labels.filter((x) => keyOf(x) === key));
  // Preserve source spelling in the record, but allow case-only display
  // variants. Distinct punctuation or diacritics still require review.
  if (!key || new Set([...hits].map((x) => x.toLowerCase())).size !== 1) throw noMatch();
  return [...hits].sort()[0];
}

function companyId(rows: Deal[], label: string): string {
  const key = keyOf(label);
  // A short name shared across issuers is not a stable identity. Resolve
  // against the whole release, including companies with no sourced profile.
  const ids = new Set(
    rows
      .filter((d) => keyOf(d.company) === key || keyOf(d.company.split(" (")[0]) === key)
      .map((d) => d.companyId),
  );

  const [id] = ids;
  if (!key || !id || ids.size !== 1)
    throw new AskError("Choose one exact company from Companies → Leadership, including any name qualifier.");
  return id;
}

export function founderName(book: LeadershipBook, term: string) {
  const key = keyOf(term);
  const matches = book.companies.flatMap((c) =>
    c.people.filter((p) => p.role.includes("Founder") && keyOf(p.name) === key),
  );
  const first = matches[0];
  // Shared spellings are not evidence of a shared identity. Cross-company
  // joins require a reviewed, stable person ID on every matched role.
  if (
    !key ||
    !first ||
    (matches.length > 1 && (!first.personId || matches.some((p) => p.personId !== first.personId)))
  )
    throw noMatch();
  return first.name;
}

// Snapshot and execution must reject the same unsupported combinations.
// In particular, a tampered relation must never become a broader search.
export function validPeopleFilter(p: PeopleFilter) {
  return (
    !!p &&
    ["founder", "ceo", "all"].includes(p.role) &&
    (p.cohort === undefined || p.cohort === "period" || p.cohort === "tracked") &&
    (p.network === undefined ||
      (p.network === true && !!p.employer && Object.hasOwn(networks, p.employer))) &&
    (p.relation === undefined ||
      (["Worked", "Founded", "Internship"].includes(p.relation) &&
        (!!p.employer || p.relation === "Founded"))) &&
    (!p.name || (p.role === "founder" && !p.employer && !p.relation)) &&
    (p.role !== "all" || (!p.employer && !p.relation))
  );
}

export function peopleTitle(p: PeopleFilter) {
  const role = p.role === "ceo" ? "Reported CEOs" : p.role === "founder" ? "Founders" : "Leadership";
  if (!p.employer)
    return p.relation === "Founded" ? "Repeat Founders" : role + (p.name ? " · " + p.name : "");
  const label =
    p.relation === "Worked"
      ? "Worked at"
      : p.relation === "Internship"
        ? "Interned at"
        : p.relation === "Founded"
          ? "Founded"
          : "Earlier Affiliation ·";
  return role + " · " + label + " " + p.employer + (p.network ? " Network" : "");
}

// One affiliation must satisfy both organization and relationship. The
// underlying directory applies the same predicate on click-through and replay.
function affiliation(clause: string, book: LeadershipBook, filter: PeopleFilter) {
  const match =
    /^(?:who |that )?(?:have |had )?(?:previously |formerly |once )?(worked (?:at|for)|(?:were )?employed (?:at|by)|(?:were )?employees of|interned (?:at|with|for)|(?:were )?interns at|founded|started|from|(?:were )?affiliated with|(?:with )?(?:earlier|prior|previous) affiliations? (?:at|with)) (.+)$/.exec(
      clause,
    );
  if (
    filter.role === "founder" &&
    /^(?:(?:were|are) (?:repeat|serial) founders|(?:had|have) (?:prior|previous) ventures)$/.test(clause)
  ) {
    filter.relation = "Founded";
    return true;
  }
  if (!match) return false;
  const [, action, target] = match;
  if (/intern/.test(action)) filter.relation = "Internship";
  else if (/founded|started/.test(action)) filter.relation = "Founded";
  else if (/worked|employ/.test(action)) filter.relation = "Worked";
  const employers = book.companies.flatMap((c) => c.people.flatMap((p) => p.previous.map((x) => x.employer)));
  const network = /^(.+) (?:network|family|ecosystem)$/.exec(target);
  // Prefer a literal organization to an opt-in research grouping.
  if (network && !employers.some((label) => keyOf(label) === keyOf(target))) {
    filter.employer = unique(Object.keys(networks), network[1]);
    filter.network = true;
  } else filter.employer = unique(employers, target);
  return true;
}

export function leadershipQuestion(
  q: string,
  book: LeadershipBook | undefined,
  rows: Deal[],
  base: Plan,
  meta: Meta,
  history?: Plan,
  defaultCohort: Cohort = "period",
): Plan | undefined {
  if (history?.people && period.test(q)) {
    if (history.selected) throw new AskError("Choose a new ranking before changing the financing period.");
    return { ...history, f: askPeriod(meta, q, history.f) };
  }
  q = q.replace(/\bco ?founded\b/g, "founded").replace(/\bco ?(founders?)\b/g, "$1");
  const refinement = /^(?:which|who) (?:of )?(them|those|these)(?: (people|founders|ceos))? (.+)$/.exec(q);
  if (
    !(refinement && history?.people) &&
    !/\b(?:founders?(?!s? fund\b)|(?:companies|startups) did .+ (?:co )?found$|ceos?|chief executive|founded by|who founded|leadership)\b/.test(
      q,
    )
  )
    return;
  if (!book) throw new AskError("Leadership sources are unavailable for this release.");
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
  const filter: PeopleFilter = history?.people
    ? { ...history.people }
    : {
        role: "founder",
        cohort: history?.selected ? "period" : defaultCohort,
      };
  let f = source.f;
  // Cohort and financing window are independent. A tracked company still
  // needs a qualifying round inside the requested period.
  let dated = false,
    grouped = false;
  for (let i = 0; i < 2; i++) {
    const cohort = group.exec(q);
    if (cohort && !grouped && !history && (cohort[1] || cohort[2] === "top 250")) {
      filter.cohort = /^(?:tracked|all time)$/.test(cohort[1]) ? "tracked" : "period";
      q = q.slice(0, cohort.index);
      grouped = true;
      continue;
    }
    const suffix = [...q.matchAll(/ (?:in |for |during |across |over )?(?:the )?(?=\S)/g)].find((m) => {
      const rest = q.slice(m.index + m[0].length);
      return period.test(rest) && (m[0] !== " " || !/^(?:20\d\d|q[1-4]|[a-z]+ 20\d\d)$/.test(rest));
    });
    if (!suffix || dated || history) break;
    f = askPeriod(meta, q.slice(suffix.index + suffix[0].length), f);
    q = q.slice(0, suffix.index);
    dated = true;
  }
  const investor =
    /^(?:who|which investors) (backed|funded|invested in|led (?:the )?rounds (?:for|of|in)) (?=companies |startups )/.exec(
      q,
    );
  if (investor) q = q.slice(investor[0].length);
  let text = q
    .replace(/^(?:who is |who s |who are |who were )(.+?) s (founders?|ceo)$/, "$2 of $1")
    .replace(/^who founded (?:the company )?(.+)$/, "founders of $1")
    .replace(/^(?:show me|list|find|show|which|what|who are|who were|who is|who s) (?:the )?/, "")
    .replace(/^companies (?:started|built) by /, "companies founded by ")
    .replace(/^(?:companies|startups) (?:with|whose|have|had) /, "")
    .replace(
      /^(?:companies|startups) (?:were )?founded by (?:a |an )?(?:former|ex) (.+?) employees?$/,
      "founders worked at $1",
    )
    .replace(/^(?:companies|startups) (?:were )?founded by (.+) alumni$/, "founders from $1")
    .replace(/^(founders|ceos) (?:are|were) (?:former|ex) (.+?) employees?$/, "$1 worked at $2");
  if (
    !/^(?:repeat|serial|founders?|ceos?|leadership|founder dna|chief executive|companies|startups|founded)\b/.test(
      text,
    )
  )
    text = text.replace(/^(.+?) (founders?|ceo)$/, (_, label: string, title: string) => {
      const name =
        label.endsWith(" s") && !rows.some((d) => keyOf(d.company) === keyOf(label))
          ? label.slice(0, -2)
          : label;
      return title + " of " + name;
    });
  const company =
    /^(founders?|ceos?|chief executive(?: officer)?|leadership|founder dna) (?:at|of|for) (.+)$/.exec(text);
  const name =
    /^(?:(?:companies|startups) (?:were )?)?founded by (.+)$/.exec(text) ??
    /^(?:companies|startups) did (.+?) (?:co )?found$/.exec(text);
  const role = /^(founders?|ceos?|leadership|founder dna)(?: (.+))?$/.exec(text);
  if (refinement && history?.people) {
    if (
      filter.employer ||
      filter.name ||
      filter.relation ||
      filter.role === "all" ||
      (refinement[2] && refinement[2] !== "people" && refinement[2] !== filter.role + "s") ||
      !affiliation(refinement[3], book, filter)
    )
      throw new AskError("Choose one founder or CEO group and one earlier affiliation.");
  } else if (company) {
    filter.role = /^ceo|^chief/.test(company[1]) ? "ceo" : company[1] === "leadership" ? "all" : "founder";
    if (/^(these|those) (companies|startups)$/.test(company[2])) {
      if (!history?.selected) throw new AskError("Start with a ranked set of rounds or specify a company.");
    } else filter.companyId = companyId(rows, company[2]);
  } else if (name) {
    filter.name = founderName(book, name[1]);
  } else if (
    /^(?:(?:repeat|serial) founders|founders (?:(?:are|were) (?:repeat|serial) founders|(?:with|have) (?:prior|previous|earlier) ventures|(?:who )?(?:have )?(?:previously )?founded (?:other companies|other startups|a company before|another company|another startup)))$/.test(
      text,
    )
  ) {
    filter.relation = "Founded";
  } else if (role) {
    filter.role = role[1].startsWith("ceo") ? "ceo" : role[1] === "leadership" ? "all" : "founder";
    if (role[2] && (filter.role === "all" || !affiliation(role[2], book, filter)))
      throw new AskError("Choose one sourced affiliation, such as “Which founders worked at Google?”");
  } else
    throw new AskError(
      "Try “Who founded Stripe?” or “Which founders worked at OpenAI?” Use dashboard filters for the market.",
    );
  return {
    ...source,
    f,
    kind: investor ? "investors" : "rounds",
    leads: !!investor?.[1].startsWith("led"),
    people: filter,
    take: 10,
  };
}
