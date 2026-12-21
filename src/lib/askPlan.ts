import { type Filters, type Meta } from "./types";
import { AskError, askPeriod } from "./askPeriod";
import { seriesTerm } from "./roundSeries";
import { normalize, shortName } from "./askSearch";
import { software, themes } from "./classification";
import type { Lens } from "./surface";

type Kind = "market" | "drivers" | "industries" | "rounds" | "companies" | "investors" | "pricing" | "flags";
export type SelectedRounds = {
  release: string;
  ids: string[];
  priorIds: string[];
  limit: number;
  by?: "rounds" | "companies";
};
export type Plan = {
  people?: import("./leadership").PeopleFilter;
  // A requested rank is an operation. Its result is an explicit set of
  // immutable deal IDs, separate from the number of rows currently visible.
  requestTop?: number;
  selected?: SelectedRounds;
  removed?: Pick<SelectedRounds, "release" | "ids" | "priorIds">;
  selectionKind?: "rounds" | "companies";
  entity?: string;
  entityRole?: "issuer" | "investor";
  ratio?: "global" | "ranking";
  series?: string;
  field?: "customer" | "use";
  excludeCode?: string;
  investorView?: "repeat" | "comparison" | "companies";
  f: Filters;
  lens: Lens;
  theme: string | null;
  segment: string | null;
  kind: Kind;
  leads: boolean;
  repeat: boolean;
  share: "all" | "gainers" | "losers" | "divergent";
  strictMin?: boolean;
  byLead?: boolean;
  topic: string;
  similar: boolean;
  age?: [number, number];
  take: number;
  drop: number;
  min: number;
};
export function startingPlan(
  f: Filters,
  lens: Lens,
  theme: string | null = null,
  segment: string | null = null,
): Plan {
  return {
    f,
    lens,
    theme,
    segment,
    kind: "market",
    leads: false,
    repeat: false,
    share: "all",
    topic: "",
    similar: false,
    take: 5,
    drop: 0,
    min: 0,
  };
}
const quantity = (word: string) =>
  (
    ({
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
      eight: 8,
      nine: 9,
      ten: 10,
      fifteen: 15,
      twenty: 20,
    }) as Record<string, number>
  )[word] ?? Number(word);
const words = new Set(
  (
    "a an back invest fund account accounted calculate totalled went goes select selected matched matching matches results return restore them those these that their it list filter narrowed narrow keep just rank ranked ranking make much single still instead same excluding overall basis remaining entire remove include contributed growth showing explain explore give changed did ever ytd first individually individual quarter until ending ended can break breakdown per picture drive drives due the did is are have was were who what which how when where why any has that those these show me find give list tell total totals difference changed moved caused change changes more less only all in on for by from during since between across with within to through and or of up down it same again now about this as at please there does do would if look like happened occurred affect impact results first most recent last latest over months month years year period end prior previous past time new reset question full history ever compared compare against vs versus q1 q2 q3 q4 ttm ltm ytd trailing rolling yoy mom qoq twelve six three since ago " +
    "vc venture capital dollars activity invested investment investments investing deployed raised raise raising value growth grow trend trends funding funded deal deals round rounds volume amount size count number many much market markets financing financings money increase increased decrease decreased decline drop jump spike grew contributed contributors contribution driver drivers behind drove driving explain attribution top largest biggest names company companies firms repeat multiple twice several startup startups building based industries industry sector sectors gained gain gaining share lost losing fewer while shrinking falling declining active investor investors participants led lead leads leading backed backers post median valuation valuations price pricing flags mismatch mismatches gap discrepancies include exclude excluding without remove take out above least globally global worldwide regions geographies sizes stages themes"
  ).split(" "),
);
// Explicit geographies must be supported cube cuts. Otherwise a product
// search for e.g. “companies in Argentina” could match mere text mentions.
let countryNames: RegExp | undefined;
function unsupportedCountry(q: string) {
  if (!countryNames) {
    const names = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
    const list = new Set<string>();
    for (let i = 0; i < 26 * 26; i++) {
      const code = String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26));
      const name = names.of(code);
      if (name && code !== "US" && code !== "ZZ" && name.length >= 4) list.add(normalize(name));
    }
    countryNames = new RegExp("\\b(?:" + [...list].join("|") + ")\\b");
  }
  return countryNames.test(q);
}

const months =
  /^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/;
export function interpret(
  meta: Meta,
  question: string,
  base: Plan,
  previous?: Plan,
  entity?: (phrase: string) => string | undefined,
): Plan {
  const raw = question
    .trim()
    .toLowerCase()
    .replace(/\bu\.s\.(?:a\.)?|\bu\.s\b/g, "us")
    .replace(/\byear[- ]to[- ]date\b/g, "ytd")
    .replace(/\bhow many funding rounds\b/g, "how many rounds")
    .replace(/\b(?:unique|distinct) (?=companies|investors|startups|firms)\b/g, "")
    .replace(/\b(deals|rounds|financings) (?:were )?(?:closed|completed|done)\b/g, "$1")
    .replace(/\b(?:went|flowed) into\b/g, "in")
    .replace(/^(?:just|only) (?=show|tell|give|find|list|rank|how|what|who)/, "")
    .replace(/\b(?:raises)\b(?= (?:in|of|last|this|during|from|for|by)\b|[?.!]*$)/g, "rounds")
    .replace(
      /\b(?:show|give|tell) me (?:the )?(?=(?:total|how much|how many|number of|deal count|funding|capital|vc funding|vc investment|q[1-4]\b))/g,
      "",
    )
    .replace(/\bquarter-over-quarter\b/g, "quarter over quarter")
    .replace(/\bq([1-4])['’ ]?((?:19|20)\d{2})\b/g, "q$1 $2")
    .replace(
      /\b(?:top|largest|biggest)\s+(one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty)\b/g,
      (s, number: string) => s.replace(number, String(quantity(number))),
    )
    .replace(
      /['’]s\b(?= (?:last |latest |most recent |funding |series [a-z] )?(?:rounds?|deals?|financings?|valuations?|investors?|funding|capital|backers?)\b)/g,
      "",
    )
    .replace(
      /\b(?:two or more|2 or more|at least two|at least 2|more than once|more than one|more than 1)\b/g,
      "multiple",
    )
    .replace(/\b(?:selling|sell|sells|catering|caters|serving|serve|serves) (?:to )?/g, "")
    .replace(
      /\b(one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty) (?=largest|biggest)/g,
      (word) => quantity(word.trim()) + " ",
    )
    .replace(/\b(\d{1,2}) (largest|biggest)\b/g, "$2 $1")
    .replace(/\bbetween\s+([\w -]+?)\s+and\s+(?=\w+)/g, "from $1 through ")
    .replace(/\b(?:previous|last)\s+calendar\s+year\b/g, "last year")
    .replace(/year-over-year/g, "year over year")
    .replace(/month-over-month/g, "month over month")
    .replace(/\bwhat about\b/g, "about")
    .replace(/\bhow about\b/g, "about");
  if (!raw || raw.length > 360) throw new AskError("Ask one question in up to 360 characters.");
  if (
    /\b(forecast|predict|revenue|irr|cash flow|ebitda|roi|market cap|valuation multiple|annual recurring|dry powder|aum|fund returns?|stock price|exits?|ipo returns?|arr|check sizes?|daily|weekly|today|yesterday|pre[- ]money|average|quartile|percentile)\b/.test(
      raw,
    )
  )
    throw new AskError(
      "This release covers monthly VC activity, reported financings and selected valuations. Try a financing or market question.",
    );
  if (/\b(?:latest|most recent|last) (?:funding |financing )?(?:round|deal|financing)\b/.test(raw))
    throw new AskError(
      "Choose a month or quarter to identify the round. This ranking orders rounds by size.",
    );
  if (/\binvestors?\b.*\bby (?:total )?(?:capital|dollars|amount|investment|value|funding)\b/.test(raw))
    throw new AskError("Investors can be ranked by reported round count. Individual checks are unavailable.");
  if (/\bmedian\b/.test(raw) && !raw.includes("valuation"))
    throw new AskError("Median is available for reported post-money valuations on $100M+ rounds.");
  if (/\b(?:by (?:month|quarter|year|stage|region|geography)|monthly|quarterly|annually|yearly)\b/.test(raw))
    throw new AskError("Choose one period or compare two periods. Use Explore to see the full breakdown.");
  const ref = raw.match(
    /\b(?:similar to|peers of|like)\s+(.+?)(?=\s+(?:that|who|since|in|with|from|last raised)\b|[?]|$)/,
  );
  if (
    /\b(?:raised|raising|had|with) (?:at least )?(?:three|four|five|[3-9]|\d{2}) (?:or more )?(?:rounds|financings)\b/.test(
      raw,
    )
  )
    throw new AskError(
      "The repeat screen covers two or more matching financings. Try “Which companies raised multiple rounds?”",
    );
  if (
    /\b(?:more than|fewer than|less than|exactly|at least|at most|over|under|above)\s+\w+ (?:qualifying )?(?:rounds?|deals?|financings?)\b|\b(?:\d+|three|four|five) (?:or more )?(?:rounds|financings) (?:each|per company)\b/.test(
      raw,
    )
  )
    throw new AskError(
      "The repeat screen supports at least two matching financings. Choose “multiple rounds” or remove the count condition.",
    );
  const age = raw.match(/(\d+)\s*(?:–|—|-|to)\s*(\d+)\s*months? ago/);
  const dollars = /\$\s*(\d+(?:\.\d+)?)\s*(million|billion|mm|mn|bn|m|b)\b/i;
  const cleaned = normalize(
    raw
      .replace(ref?.[0] ?? "", "")
      .replace(age?.[0] ?? "", "")
      .replace(dollars, ""),
  );
  // Keep the issuer intact in constructions such as “Who led a round in Lumen?”
  // before evaluating words that might otherwise be mistaken for geography.
  const nameQuery = cleaned
    .replace(/^(who (?:led|funded|backed)) the (.+?) (?:round|financing|deal)\b/, "$1 $2")
    .replace(
      /^(who (?:led|funded|backed)) (?:a |the )?(?:rounds?|financings?|deals?) (?:in|for|at|by) /,
      "$1 ",
    );
  const identified = entity && !ref ? entity(nameQuery) : undefined;
  let withSeries = cleaned;
  if (identified) {
    const padded = " " + cleaned + " ";
    const full = " " + normalize(identified) + " ";
    const key = padded.includes(full) ? full : " " + normalize(shortName(identified)) + " ";
    withSeries = padded.replace(key, " ").trim();
  }
  const requested = seriesTerm(raw);
  if (!requested)
    throw new AskError(
      "Choose one exact Series label, such as Series A or Series A1. The labels are separate.",
    );
  const q = requested.label !== undefined ? seriesTerm(withSeries)?.rest : withSeries;
  if (q === undefined) throw new AskError("Choose a single reported series.");
  const drop = q.match(
    /\b(?:exclude|excluding|without|remove|strip out|take out) (?:the )?(?:(?:largest|biggest|top) )?(one|two|three|four|five|ten|\d+)\b/,
  );
  const take = drop ? null : q.match(/\b(?:top|largest|biggest) (\d{1,3})\b/);
  if (/\b(?:outside|except|non|excluding all|excluding the us|other than|not|no|neither|minus)\b/.test(q))
    throw new AskError(
      "A negative filter would change the market. Choose one included region, stage or industry instead.",
    );
  if (
    /\b(?:headquartered|headquarters|hq|located in|based in|by country|by city|by state|by province)\b/.test(
      q,
    )
  )
    throw new AskError("Choose a published region. Country and city filters are unavailable.");
  if (
    unsupportedCountry(q) ||
    /\b(?:canadian|uk|britain|german|england|korea|chinese|french|new york|california|london|san francisco|san diego|bay area|silicon valley|boston|berlin|paris|tokyo|chicago|north america|latin america|africa|middle east|asia pacific|emea|apac)\b/.test(
      q,
    )
  )
    throw new AskError(
      "Choose a supported geography from Filters. Location words cannot be treated as product evidence.",
    );
  // A fully specified new ranking must not silently inherit a previous
  // series or a previous Seed query. Explicit refinements keep their parent.
  const freshRanking =
    take &&
    (requested.label || previous?.series) &&
    /\b(?:rounds|financings|deals|companies)\b/.test(q) &&
    /\b(?:last year|this year|20\d\d|ytd|ltm|ttm)\b/.test(q) &&
    !/\b(?:same|these|those|them|within|of these|matching)\b/.test(q);
  const prev = freshRanking || /\b(?:new question|reset|start over)\b/.test(q) ? undefined : previous;
  const plan = { ...(prev ?? base) };
  if (requested.label === null) delete plan.series;
  else if (requested.label) plan.series = requested.label;
  if (!prev && /\b(?:these|those|them)\b/.test(q) && !plan.selected && !plan.topic)
    throw new AskError("Select a set of rounds or companies first so the follow-up has a clear scope.");
  delete plan.requestTop;
  delete plan.ratio;
  const allMatches =
    /\b(?:all|every) (?:matching )?(?:matches|results|deals|rounds|financings)\b|\b(?:clear|remove|reset) (?:the )?(?:rank|top \d+|selection|limit)\b/.test(
      q,
    );
  if (allMatches || take) delete plan.selected;
  if (
    prev &&
    requested.label !== undefined &&
    requested.label !== prev.series &&
    plan.selected &&
    prev.series
  ) {
    if (/\b(?:these|those|them|within|only)\b/.test(q))
      throw new AskError(
        "These rounds already have a different series. Use Adjust Filters to rank a new series.",
      );
    plan.requestTop = plan.take = plan.selected.limit;
    plan.selectionKind = plan.selected.by;
    delete plan.selected;
  }
  if (drop || /\ball (?:rounds|sizes)\b/.test(q)) delete plan.removed;
  if (plan.selected && plan.selected.release !== meta.runId)
    throw new AskError("This selection belongs to another release. Start a new search.");
  const f = askPeriod(meta, raw.replace(age?.[0] ?? "", ""), plan.f);
  if (
    (plan.selected || plan.removed) &&
    (f.from !== plan.f.from || f.to !== plan.f.to || f.compareFrom !== plan.f.compareFrom)
  )
    throw new AskError(
      "These round IDs belong to a different period. Start a new search to change the comparison.",
    );
  plan.f = f;
  if (/\b(?:worldwide|global|globally|all geographies|all regions)\b/.test(q)) f.geo = null;
  if (/\ball stages\b/.test(q)) f.stage = null;
  if (/\ball (?:industries|sectors)\b/.test(q)) {
    f.leaf = f.branch = null;
    plan.segment = null;
  }
  if (/\ball themes\b/.test(q)) plan.theme = null;
  if (/\ball companies\b/.test(q)) {
    plan.topic = "";
    plan.similar = false;
    delete plan.entity;
    delete plan.entityRole;
    delete plan.byLead;
    delete plan.selected;
    delete plan.age;
    plan.repeat = false;
  }
  if (/\ball (?:rounds|sizes)\b/.test(q)) {
    f.band = null;
    plan.min = 0;
    plan.strictMin = false;
    plan.drop = 0;
    delete plan.removed;
    plan.lens = "all";
    delete f.omit;
  }
  let remainder = q
    .replace(/\b(?:clear|remove|reset) (?:the )?(?:rank|top \d+|selection|limit)\b/, "")
    .replace(
      /\b(?:start over|strip out|last full quarter|most recent quarter|year to date|year on year|month on month)\b/g,
      "",
    );
  const market = marketTerms(remainder);
  if (market.region) {
    const matches = meta.geos.flatMap((label, i) =>
      market.region!.label.test(normalize(label.name)) || (market.region!.id === "us" && label.id === "us")
        ? [i]
        : [],
    );
    if (matches.length !== 1)
      throw new AskError("That region has no unique match. Choose a published region in Filters.");
    f.geo = matches[0];
  }
  if (market.stage) {
    const matches = meta.stages.flatMap((s, i) => (market.stage!.label.test(normalize(s.name)) ? [i] : []));
    if (matches.length !== 1)
      throw new AskError("That stage has no unique standalone match. Choose a published stage in Filters.");
    f.stage = matches[0];
  }
  remainder = market.remainder;
  // Product intent takes precedence over overlapping theme vocabulary. A
  // description can support “builds network security” without a theme tag.
  const product =
    /\b(?:build(?:s|ing)?|making|offer(?:s|ing)?|develop(?:s|ing)?|provid(?:e|es|ing)|selling|sell|sells|serving|serve|serves|similar to|peers of|like|helping)\b/.test(
      question.toLowerCase(),
    );
  const compute =
    !product && /\b(?:ai infrastructure|ai compute|gpu infrastructure|ml infrastructure)\b/.test(q);
  const tags = compute || product ? [] : themes.filter((t) => t.test.test(q));
  if (tags.length > 1) throw new AskError("Choose one theme at a time. The tags can overlap.");
  if (tags.length) {
    plan.theme = tags[0].id;
    remainder = remainder.replace(tags[0].test, "");
  }
  if (compute && !plan.topic) plan.theme = null;
  const selections = [...meta.leaves, ...meta.branches].sort((a, b) => b.name.length - a.name.length);
  const normalized = " " + remainder.replace(/\band\b/g, "").replace(/ +/g, " ") + " ";
  const industry = product
    ? undefined
    : selections.find((s) => normalized.includes(" " + normalize(s.name).replace(/ and /g, " ") + " "));
  if (industry) {
    f.branch = "branch" in industry ? String(industry.branch) : industry.id;
    f.leaf = "branch" in industry ? industry.id : null;
    if (!software(meta, f.leaf)) plan.segment = null;
    remainder = normalized.replace(" " + normalize(industry.name).replace(/ and /g, " ") + " ", " ");
  }
  if (/\b(?:without|exclude|excluding|remove)\b/.test(q) && !drop && !allMatches)
    throw new AskError(
      "Specify a number of rounds to exclude, for example “Exclude the three largest rounds”.",
    );
  if (drop) {
    plan.drop = quantity(drop[1]);
    if (!plan.drop || plan.drop > 25 || plan.lens !== "all")
      throw new AskError("Start with all rounds and exclude 1–25 largest rounds per period.");
    remainder = remainder.replace(drop[0], "");
  }
  if (take && (+take[1] < 1 || +take[1] > 25))
    throw new AskError("Choose a top list of 1 to 25 and open all matches for the complete ranking.");
  if (take) plan.take = Number(take[1]);
  if (/\b(?:exclude|excluding|without|remove)\b/.test(q) && drop && !/\b(?:biggest|top|largest)\b/.test(q))
    throw new AskError("Specify which rounds to remove, such as “Exclude the three largest rounds”.");
  if (age) {
    plan.age = [Number(age[1]), Number(age[2])];
    if (/\b(?:since|from|ytd|ttm|ltm|20\d\d)\b/.test(q))
      throw new AskError(
        "Time since last financing uses all available history. Remove the separate date range.",
      );
    if (plan.age[0] > plan.age[1]) throw new AskError("Give the shorter interval first.");
    f.from = 0;
    f.to = meta.months.length - 1;
    delete f.compareFrom;
  }
  const dollarsMatch = raw.match(dollars);
  if (dollarsMatch) {
    const threshold = Number(dollarsMatch[1]) * (dollarsMatch[2].toLowerCase().startsWith("b") ? 1000 : 1);
    if (
      threshold < 100 ||
      /\b(below|under|less than|smaller than|at most)\b/.test(q) ||
      (raw.match(/\$/g)?.length ?? 0) > 1
    )
      throw new AskError(
        "Individual financings start at $100M. For smaller rounds use a published size band in Market. Exact sub-$100M rows cannot be retrieved.",
      );
    plan.strictMin = /\b(?:over|more than|greater than|above|exceeding)\s*\$/.test(raw);
    remainder = remainder.replace(/\b(?:more than|greater than|exceeding)\b/, "");
    if (!plan.strictMin && !/(?:\+|\bat least\b|\bor more\b|\band above\b)/.test(raw))
      throw new AskError("Use an inclusive threshold, such as $100M+ or $1B+.");
    plan.min = threshold;
  } else if (/\$|\b\d+\s*(?:m|b|million|billion)\b/.test(raw))
    throw new AskError("Write a minimum round size as $100M+ or $1B+.");
  const investors =
    /\b(?:investors?|led|leads?|backers?|participants?|who invested|who backed|who funded)\b/.test(q);
  const companies = /\b(?:companies|company|firms?|multiple|repeat|twice|several|startups?)\b/.test(q);
  const drivers =
    /\b(?:drivers?|drove|driving|why|attribution|contribut\w*|explain|behind|spike|what happened|what changed|what moved|what caused)\b/.test(
      q,
    );
  if (/\b(?:this quarter|next quarter|next month|next year|last week)\b/.test(q))
    throw new AskError("Specify a completed quarter or month, such as Q2 2025.");
  const sectors =
    !product &&
    /\b(?:industries|sectors|industry|sector)\b/.test(q) &&
    (!industry || /\b(?:by|which|share|across)\b/.test(q));
  const rounds =
    /\b(?:biggest|largest|top|list|show me|what deals|which deals|what rounds|which rounds|what financings|which financings)\b/.test(
      q,
    ) ||
    (/\b(?:show|find|give)\b/.test(q) &&
      /\b(?:rounds|deals|financings)\b/.test(q) &&
      !/\b(?:how many|number of|count|volume|total|capital)\b/.test(q));
  const financial =
    /\b(?:investment|deals?|financings?|capital|vc|total|how much|how many|funding|volume|raised|growth|amount|market|trend|activity)\b/.test(
      q,
    );
  const rankedDeals =
    /\b(?:biggest|largest|top) (?:\d+ )?(?:\w+ )?(?:deals|financings|rounds)\b/.test(q) &&
    !/\b(?:who|which investors)\b/.test(q);
  const investorRequest =
    /\b(?:led by|backed by|funded by)\b/.test(q) ||
    /\b(?:companies|rounds|deals|financings) did (?:lead|back|fund|invest)\b/.test(q);
  if (
    !identified &&
    (/\b(?:led by|backed by|funded by)\b/.test(q) ||
      /\b(?:companies|rounds|deals|financings) did .+ (?:lead|back|fund|invest in)\b/.test(q)) &&
    !/\b(?:led by|backed by|funded by) (?:these|those)\b/.test(q)
  )
    throw new AskError("I couldn’t verify that investor name. Choose a reported name in Investors.");
  const byInvestor = !!identified && investorRequest;
  if (
    !identified &&
    /\b(?:who|investors) (?:backed|led|funded|invested in) \w/.test(q) &&
    !/\b(?:rounds?|deals?|financings?|companies|startups|them|these|those|it|most|largest|top|biggest)\b/.test(
      q,
    )
  )
    throw new AskError("I couldn’t verify that company name. Use its listed name or select a round first.");
  if (take && /\b(?:valuation|valuations|discrepancies|flags)\b/.test(q) && /\b(?:deals|rounds)\b/.test(q))
    throw new AskError("Choose a ranked financing list first, then ask for the valuation in those rounds.");
  const aggregate =
    /\b(?:how much|how many|number of|deal count|deal volume|total (?:vc |venture )?(?:capital|funding|amount|invested|investment|deals|rounds))\b/.test(
      q,
    );
  const explicit = /\b(?:gap|flags?|mismatch|mismatches|discrepanc\w*)\b/.test(q)
    ? "flags"
    : /\b(?:valuations?|pricing)\b/.test(q)
      ? "pricing"
      : sectors
        ? "industries"
        : aggregate && !companies && !drivers && !drop && (!investors || byInvestor) && !rankedDeals
          ? "market"
          : (rankedDeals || (byInvestor && !companies)) && !drop
            ? "rounds"
            : investors && !byInvestor
              ? "investors"
              : drivers
                ? "drivers"
                : companies || ref || age || (identified && !rounds && !financial)
                  ? "companies"
                  : rounds && !drop
                    ? "rounds"
                    : financial && !drop
                      ? "market"
                      : undefined;
  if (explicit) plan.kind = explicit;
  else if (requested.label && !prev) plan.kind = "rounds";
  const rankRounds =
    /\b(?:top|biggest|largest) \d+(?: \w+){0,4} (?:deals|rounds|financings)\b/.test(q) &&
    !/\b(?:top|biggest|largest) \d+(?: \w+){0,2} (?:investors|leads|companies)\b/.test(q);
  if (
    take &&
    (plan.kind === "rounds" || plan.kind === "companies" || (rankRounds && plan.kind === "investors"))
  ) {
    plan.requestTop = plan.take;
    plan.selectionKind = plan.kind === "companies" && !rankRounds ? "companies" : "rounds";
  } else if (
    !drop &&
    (plan.kind === "rounds" || plan.kind === "investors") &&
    !/\b(?:investors?|leads?) by deal count\b/.test(q) &&
    /\b(?:largest|biggest|top) (?:[a-z]+ ){0,4}(?:round|financing|deal)\b/.test(q)
  ) {
    plan.requestTop = 1;
    if (plan.kind === "rounds") plan.take = 1;
    plan.selectionKind = "rounds";
    delete plan.selected;
  }
  if (plan.selected && plan.kind === "industries")
    throw new AskError(
      "Share calculations use a full market. Choose all matches before comparing industries.",
    );
  if (sectors) {
    if (
      /\b(fewer|less|declining|falling|losing|shrinking) (?:deal|deals|rounds|volume|financings)\b/.test(q)
    ) {
      if (!/\b(gain|gained|gaining)\b/.test(q))
        throw new AskError("For a volume screen, try “Which industries gained share with fewer deals?”");
      plan.share = "divergent";
    } else if (/\b(lost|losing|declining|falling|shrinking|down)\b/.test(q)) plan.share = "losers";
    else if (/\b(gain|gained|gaining)\b/.test(q)) plan.share = "gainers";
    else plan.share = "all";
  }
  if (identified) plan.byLead = byInvestor && /\b(?:led by|did lead)\b/.test(q);
  if (investors) plan.leads = /\b(?:led|leads?|leading|lead)\b/.test(q);
  if (companies && /\b(?:repeat|multiple|twice|several)\b/.test(q)) plan.repeat = true;
  if (/\b(?:clear all|reset all|remove all) filters\b/.test(q))
    throw new AskError("Start a new chat and use Filters to clear the dashboard selection.");
  if (
    /\b(?:(?:how many|number of)(?: \w+){0,8} (?:deals|rounds|financings)|deal count|deal volume)\b/.test(
      q,
    ) &&
    !sectors
  )
    f.measure = "n";
  else if (/\b(?:capital|dollars|amount|how much|funding)\b/.test(q)) f.measure = "cap";
  if (/\b(?:quarter|last|latest)\b/.test(q) && /\b(?:first|second|third|fourth) quarter\b/.test(q))
    throw new AskError("Write the quarter as Q1, Q2, Q3 or Q4 and a year.");
  const keywords = remainder
    .split(" ")
    .filter(
      (k) =>
        !words.has(k) &&
        !months.test(k) &&
        !/^\d+$/.test(k) &&
        !(
          product && /^(?:builds?|making|offers?|offering|develops?|developing|provides?|providing)$/.test(k)
        ),
    )
    .join(" ")
    .trim();
  // A place name in a locative phrase is a possible hard constraint. Do
  // not silently downgrade it to a company-description keyword.
  if (!identified && keywords) {
    for (const match of question.matchAll(/\b(?:in|from|across)\s+(?:the )?([A-Z][a-z]{2,})\b/g)) {
      const candidate = normalize(match[1]);
      if (
        keywords.split(" ").includes(candidate) &&
        !/^(?:enterprise|fintech|insurance|biotech|robotics|software|health|healthcare|payments|technology|security|construction|banking|education|cloud|energy|food|data)$/.test(
          candidate,
        )
      )
        throw new AskError(
          "I couldn’t tell if “" +
            match[1] +
            "” is a location or product. Choose a region or describe what the company builds.",
        );
    }
  }
  if (identified) {
    if (keywords)
      throw new AskError(
        "I couldn’t apply “" +
          keywords.slice(0, 55) +
          "” to this name. Ask about one company or investor at a time.",
      );
    plan.topic = identified;
    plan.entity = identified;
    if (byInvestor) plan.entityRole = "investor";
    else if (
      /\b(?:(?:who|investors) (?:led|backed|funded|invested in)|was invested in|(?:has|did) (?:raise|raised)|raised by|(?:investors|funding|rounds|valuation) (?:at|for|in|of))\b/.test(
        q,
      )
    )
      plan.entityRole = "issuer";
    else delete plan.entityRole;
    plan.similar = false;
  } else if (compute) {
    if (prev?.topic && prev.topic !== "AI Infrastructure" && /\b(?:only|within|these|those)\b/.test(q))
      throw new AskError(
        "Choose one product screen. An infrastructure search would replace the current product filter.",
      );
    plan.topic = "AI Infrastructure";
    delete plan.entity;
    delete plan.entityRole;
    delete plan.byLead;
    plan.similar = false;
  } else if (ref) {
    plan.topic = ref[1].trim();
    delete plan.entity;
    delete plan.entityRole;
    delete plan.byLead;
    plan.similar = true;
  } else if (keywords) {
    if (["industries", "market", "drivers", "pricing", "flags"].includes(plan.kind) && (explicit || prev))
      throw new AskError(
        "I couldn’t map “" +
          keywords.slice(0, 55) +
          "” to a market filter. Try a question about companies matching those words.",
      );
    if (prev?.topic && /\b(?:only|within|these|those)\b/.test(q) && normalize(prev.topic) !== keywords)
      throw new AskError(
        "This would replace the current product search. Start a new search or add a supported filter.",
      );
    plan.topic = keywords;
    delete plan.entity;
    delete plan.entityRole;
    delete plan.byLead;
    plan.similar = false;
    if (!explicit) plan.kind = "companies";
  }
  if (
    !explicit &&
    !keywords &&
    !drop &&
    !identified &&
    requested.label === undefined &&
    !prev &&
    !tags.length &&
    !industry &&
    !/\d|\b(?:ytd|ttm|ltm)\b/.test(q)
  )
    throw new AskError("Ask about funding, rounds, companies, industries, investors or valuations.");
  if ((f.leaf || f.branch) && plan.min && (f.stage !== null || f.geo !== null))
    throw new AskError("Industry can be combined with only one of geography, stage or size.");
  if (
    plan.kind === "industries" &&
    (plan.theme || plan.segment || plan.series || plan.topic || plan.min || plan.repeat || plan.age)
  )
    throw new AskError(
      "Industry share uses complete market totals. Clear series, theme and record searches first.",
    );
  if (plan.kind !== "investors" || investors) delete plan.investorView;
  if (prev?.field && (prev.topic !== plan.topic || plan.entity || plan.similar)) delete plan.field;
  return plan;
}

// Compound phrases must be consumed first. An exact source label, never
// its position or a substring, determines which bucket is selected.
export const seedLabel = /^seed(?: round| stage| vc)?$/;
const stages = [
  {
    id: "pre_seed_angel",
    phrase: /\b(?:pre ?seed (?:and )?angel|angel (?:and )?pre ?seed)\b/,
    label: /^(?:pre ?seed (?:and )?angel|angel (?:and )?pre ?seed)$/,
  },
  { id: "pre_seed", phrase: /\bpre ?seed(?: stage)?\b/, label: /^pre ?seed(?: round| stage| vc)?$/ },
  { id: "angel", phrase: /\bangel\b/, label: /^angel(?: individual)?$/ },
  { id: "seed", phrase: /\bseed(?: stage)?\b/, label: seedLabel },
  { id: "early", phrase: /\bearly stage\b/, label: /^early(?: stage)?(?: vc)?$/ },
  { id: "late", phrase: /\blate(?:r)? stage\b/, label: /^late(?:r)?(?: stage)?(?: vc)?$/ },
  { id: "growth", phrase: /\bventure growth\b/, label: /^(?:venture |vc )?growth(?: stage| vc)?$/ },
] as const;
const regions = [
  {
    id: "us",
    phrase: /\b(?:us|usa|united states|american)\b/,
    label: /^(?:us|u s|usa|united states(?: of america)?)$/,
  },
  { id: "europe", phrase: /\beurope(?:an)?\b/, label: /^europe$/ },
  { id: "asia", phrase: /\basia(?:n)?\b/, label: /^asia$/ },
  { id: "rest", phrase: /\brest of (?:the )?world\b/, label: /^rest of (?:the )?world$/ },
] as const;
export function marketTerms(remainder: string) {
  let stage: (typeof stages)[number] | undefined;
  for (const candidate of stages) {
    if (!candidate.phrase.test(remainder)) continue;
    if (stage) throw new AskError("Choose one stage or open Compare Markets.");
    stage = candidate;
    remainder = remainder.replace(candidate.phrase, " ");
  }
  const hits = regions.filter((r) => r.phrase.test(remainder));
  if (hits.length > 1) throw new AskError("Choose one region or open Compare Markets.");
  const region = hits.at(0);
  if (region) remainder = remainder.replace(region.phrase, " ");
  if (
    (stage && /\ball stages\b/.test(remainder)) ||
    (region && /\b(?:worldwide|global|globally|all geographies|all regions)\b/.test(remainder))
  )
    throw new AskError("Choose the full market or a single filter for each dimension.");
  return { stage, region, remainder };
}
