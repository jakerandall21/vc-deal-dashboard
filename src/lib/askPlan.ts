import { type Filters, type Meta } from "./types";
import { AskError, askPeriod } from "./askPeriod";
import { normalize } from "./askSearch";
import { software, themes } from "./classification";
import type { Lens } from "./surface";

type Kind = "market" | "drivers" | "industries" | "rounds" | "companies" | "investors" | "pricing" | "flags";
export type Plan = {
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
const words = new Set(
  (
    "a an individually individual quarter until ending ended can break breakdown per picture drive drives due the did is are have was were who what which how when where why any has that those these show me find give list tell total totals difference changed moved caused change changes more less only all in on for by from during since between across with within to through and or of up down it same again now about this as at please there does do would if look like happened occurred affect impact results first most recent last latest over months month years year period end prior previous past time new reset question full history ever compared compare against vs versus q1 q2 q3 q4 ttm ltm ytd trailing rolling yoy mom twelve six three since ago " +
    "vc venture capital dollars activity invested investment investments investing deployed raised raise raising value growth grow trend trends funding funded deal deals round rounds volume amount size count number many much market markets financing financings money increase increased decrease decreased decline drop jump spike grew contributed contributors contribution driver drivers behind drove driving explain attribution top largest biggest names company companies firms repeat multiple twice several startup startups building based industries industry sector sectors gained gain gaining share lost losing fewer while shrinking falling declining active investor investors participants led lead leads leading backed backers post median valuation valuations price pricing flags mismatch mismatches gap discrepancies include exclude excluding without remove take out above least globally global worldwide regions geographies sizes stages themes"
  ).split(" "),
);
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
    .replace(/u\.s\.?/g, "us")
    .replace(/['’]s\b/g, "")
    .replace(/\b(?:two or more|2 or more|at least two|at least 2|more than once)\b/g, "multiple")
    .replace(/\b(?:selling|sell|sells|catering|caters|serving|serve|serves) (?:to )?/g, "")
    .replace(
      /\b(one|two|three|four|five|ten) (?=largest|biggest)/g,
      (word) =>
        (({ one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 }) as Record<string, number>)[word.trim()] +
        " ",
    )
    .replace(/\b(\d{1,2}) (largest|biggest)\b/g, "$2 $1")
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
  if (/\bmedian\b/.test(raw) && !raw.includes("valuation"))
    throw new AskError("Median is available for reported post-money valuations on $100M+ rounds.");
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
  const age = raw.match(/(\d+)\s*(?:–|—|-|to)\s*(\d+)\s*months? ago/);
  const dollars = /\$\s*(\d+(?:\.\d+)?)\s*(million|billion|mm|mn|bn|m|b)\b/i;
  const cleaned = normalize(
    raw
      .replace(ref?.[0] ?? "", "")
      .replace(age?.[0] ?? "", "")
      .replace(dollars, ""),
  );
  const identified = entity && !ref ? entity(cleaned) : undefined;
  const q = identified
    ? (" " + cleaned + " ").replace(" " + normalize(identified) + " ", " ").trim()
    : cleaned;
  const drop = q.match(
    /\b(?:exclude|excluding|without|remove|strip out|take out) (?:the )?(?:(?:largest|biggest|top) )?(one|two|three|four|five|ten|\d+)\b/,
  );
  const take = drop ? null : q.match(/\b(?:top|largest|biggest) (\d{1,2})\b/);
  const prev = /\b(?:new question|reset|start over)\b/.test(q) ? undefined : previous;
  const plan = { ...(prev ?? base) };
  const f = askPeriod(meta, raw.replace(age?.[0] ?? "", ""), plan.f);
  plan.f = f;
  if (/\b(?:worldwide|global|globally|all geographies|all regions)\b/.test(q)) f.geo = null;
  if (/\ball stages\b/.test(q)) f.stage = null;
  if (/\ball (?:industries|sectors)\b/.test(q)) {
    f.leaf = f.branch = null;
    plan.segment = null;
  }
  if (/\ball (?:themes|companies)\b/.test(q)) plan.theme = null;
  if (/\ball (?:rounds|sizes)\b/.test(q)) {
    f.band = null;
    plan.min = 0;
    plan.strictMin = false;
    plan.drop = 0;
    plan.lens = "all";
    delete f.omit;
  }
  const regionRules = [
    [/\b(?:us|usa|united states|american)\b/, "united states"],
    [/\beurope(?:an)?\b/, "europe"],
    [/\basia(?:n)?\b/, "asia"],
    [/\brest of world\b/, "rest of world"],
  ] as const;
  const stageRules = [
    [/\bseed\b/, "seed"],
    [/\bearly stage\b/, "early"],
    [/\blate(?:r)? stage\b/, "late"],
    [/\bventure growth\b/, "growth"],
  ] as const;
  let remainder = q.replace(
    /\b(?:start over|strip out|last full quarter|most recent quarter|year to date|year on year|month on month)\b/g,
    "",
  );
  for (const [dim, rules] of [
    ["geo", regionRules],
    ["stage", stageRules],
  ] as const) {
    const options = dim === "geo" ? meta.geos : meta.stages;
    const hits = rules.filter(([re]) => re.test(q));
    if (hits.length > 1)
      throw new AskError("Choose one " + (dim === "geo" ? "region" : "stage") + " or open Compare Markets.");
    if (hits.length) {
      const [re, word] = hits[0];
      const idx = options.findIndex(
        (l) => normalize(l.name).includes(word) || (word === "united states" && l.id === "us"),
      );
      if (idx < 0) throw new AskError("That filter is unavailable in this release.");
      f[dim] = idx;
      remainder = remainder.replace(re, "");
    }
  }
  const compute = /\b(?:ai infrastructure|ai compute|gpu infrastructure|ml infrastructure)\b/.test(q);
  const tags = compute ? [] : themes.filter((t) => t.test.test(q));
  if (tags.length > 1) throw new AskError("Choose one theme at a time. The tags can overlap.");
  if (tags.length) {
    plan.theme = tags[0].id;
    remainder = remainder.replace(tags[0].test, "");
  }
  if (compute) plan.theme = null;
  const selections = [...meta.leaves, ...meta.branches].sort((a, b) => b.name.length - a.name.length);
  const normalized = " " + remainder.replace(/\band\b/g, "").replace(/ +/g, " ") + " ";
  const industry = selections.find((s) =>
    normalized.includes(" " + normalize(s.name).replace(/ and /g, " ") + " "),
  );
  if (industry) {
    f.branch = "branch" in industry ? String(industry.branch) : industry.id;
    f.leaf = "branch" in industry ? industry.id : null;
    if (!software(meta, f.leaf)) plan.segment = null;
    remainder = normalized.replace(" " + normalize(industry.name).replace(/ and /g, " ") + " ", " ");
  }
  if (/\b(?:without|exclude|excluding|remove)\b/.test(q) && !drop)
    throw new AskError(
      "Specify a number of rounds to exclude, for example “Exclude the three largest rounds”.",
    );
  if (drop) {
    plan.drop = Number(
      ({ one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 } as Record<string, number>)[drop[1]] ?? drop[1],
    );
    if (!plan.drop || plan.drop > 25 || plan.lens !== "all")
      throw new AskError("Start with all rounds and exclude 1–25 largest rounds per period.");
    remainder = remainder.replace(drop[0], "");
  }
  if (take) plan.take = Math.max(1, Math.min(25, Number(take[1])));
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
    /\b(?:industries|sectors|industry|sector)\b/.test(q) &&
    (!industry || /\b(?:by|which|share|across)\b/.test(q));
  const rounds = /\b(?:biggest|largest|top|list|show me|what deals|which deals|what rounds)\b/.test(q);
  const financial =
    /\b(?:investment|deals?|financings?|capital|vc|total|how much|how many|funding|volume|raised|growth|amount|market|trend|activity)\b/.test(
      q,
    );
  const rankedDeals =
    /\b(?:biggest|largest|top) (?:\d+ )?(?:\w+ )?(?:deals|financings|rounds)\b/.test(q) &&
    !/\b(?:who|which investors)\b/.test(q);
  const byInvestor = !!identified && /\b(?:led by|backed by)\b/.test(q);
  const explicit = /\b(?:gap|flags?|mismatch|mismatches|discrepanc\w*)\b/.test(q)
    ? "flags"
    : /\b(?:valuations?|pricing)\b/.test(q)
      ? "pricing"
      : sectors
        ? "industries"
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
  if (identified) plan.byLead = byInvestor && /\bled by\b/.test(q);
  if (investors) plan.leads = /\b(?:led|leads?|leading|lead)\b/.test(q);
  if (companies && !/\bthese companies\b/.test(q))
    plan.repeat = /\b(?:repeat|multiple|twice|several)\b/.test(q);
  if (
    /\b(?:how many deals|deal count|number of deals|deal volume|how many rounds|how many financings)\b/.test(
      q,
    ) &&
    !sectors
  )
    f.measure = "n";
  if (/\b(?:capital|dollars|amount|how much|funding)\b/.test(q)) f.measure = "cap";
  if (/\b(?:quarter|last|latest)\b/.test(q) && /\b(?:first|second|third|fourth) quarter\b/.test(q))
    throw new AskError("Write the quarter as Q1, Q2, Q3 or Q4 and a year.");
  const keywords = remainder
    .split(" ")
    .filter((k) => !words.has(k) && !months.test(k) && !/^\d+$/.test(k))
    .join(" ")
    .trim();
  if (identified) {
    if (keywords)
      throw new AskError(
        "I couldn’t apply “" +
          keywords.slice(0, 55) +
          "” to this name. Ask about one company or investor at a time.",
      );
    plan.topic = identified;
    plan.similar = false;
  } else if (compute) {
    plan.topic = "AI Infrastructure";
    plan.similar = false;
  } else if (ref) {
    plan.topic = ref[1].trim();
    plan.similar = true;
  } else if (keywords) {
    if (["industries", "market", "drivers", "pricing", "flags"].includes(plan.kind) && (explicit || prev))
      throw new AskError(
        "I couldn’t map “" +
          keywords.slice(0, 55) +
          "” to a market filter. Try a question about companies matching those words.",
      );
    plan.topic = keywords;
    plan.similar = false;
    if (!explicit) plan.kind = "companies";
  } else if ((tags.length || industry) && !prev?.similar) {
    plan.topic = "";
    plan.similar = false;
  }
  if (
    !explicit &&
    !keywords &&
    !drop &&
    !identified &&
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
    (plan.theme || plan.segment || plan.topic || plan.min || plan.repeat || plan.age)
  )
    throw new AskError("Industry share uses complete market totals. Clear theme and record searches first.");
  return plan;
}
