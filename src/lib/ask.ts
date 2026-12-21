import { founderName, validPeopleFilter, peopleTitle } from "./askLeadership";
import { peopleQuery, peopleOnly, leadershipCandidates, roleDetail, type Person } from "./leadership";
import { describePlan, validResearchFilters } from "./queryCatalog";
import { validSeries } from "./roundSeries";
import type { Deal, Filters, Meta } from "./types";
import { equal, exact, minus, prior, rowScope, sum, totalRows, type Data } from "./ledger";
import { supported, type Agg } from "./query";
import { source, study, type Gaps } from "./intelligence";
import { bySize, exclusionKeys, missingKeys, lensLabels, movement, type Lens } from "./surface";
import { companyChanges } from "./rolling";
import { companies, companyKey, investorIndex, parties, participants } from "./research";
import { pricing } from "./financing";
import { themes, terms, segments, software } from "./classification";
import { fmtCap, fmtDate, fmtN, fmtPct, fmtMeasure, fmtMillions } from "./format";
import { comparisonLabel } from "./periods";
import { periodLabel, AskError } from "./askPeriod";
import { type Plan, interpret } from "./askPlan";
import { entityName, excerpt, normalize, discover, roleMatch, type Match } from "./askSearch";

export type Line = {
  people?: Person[];
  name: string;
  detail: string;
  amount: string;
  value: number;
  link?: string;
  evidence?: string;
  ids?: string[];
  priorIds?: string[];
  source?: { field: keyof Deal; start: number; end: number; quote: string; id: string };
};
type Display = {
  identifiedCompanies?: number;
  headline: string;
  insight: string;
  label: string;
  lines: Line[];
  route: Record<string, string>;
  basis: string;
  limit?: number;
};
type Scope = { total: Agg; rows: Deal[] };
const signed = (n: number, measure: "cap" | "n" = "cap") =>
  n === 0 && measure === "cap" ? "$0" : (n > 0 ? "+" : n < 0 ? "−" : "") + fmtMeasure(Math.abs(n), measure);
function change(now: number, then: number) {
  return then
    ? (now > then ? "+" : now < then ? "−" : "") + fmtPct(Math.abs(now - then) / then, 1)
    : "No Base";
}
const count = (n: number, s: string) => fmtN(n) + " " + s + (n === 1 ? "" : "s");
export function scopeName(meta: Meta, plan: Plan) {
  const { f } = plan;
  const labels = [
    plan.people
      ? (plan.selected
          ? "Selected Companies"
          : plan.people.cohort === "tracked"
            ? "Tracked Top 250"
            : plan.people.companyId
              ? "Company"
              : "Period Top 250") + " · Public Sources"
      : null,
    plan.people && plan.kind === "investors" ? peopleTitle(plan.people) : null,
    f.leaf
      ? meta.leaves.find((x) => x.id === f.leaf)?.name
      : meta.branches.find((x) => x.id === f.branch)?.name,
    f.geo !== null ? meta.geos[f.geo].name : null,
    f.stage !== null ? meta.stages[f.stage].name : null,
    plan.series,
    f.band !== null ? meta.bands[f.band].name : null,
    themes.find((t) => t.id === plan.theme)?.name,
    segments.find((t) => t.id === plan.segment)?.name,
    plan.excludeCode ? "Excluding " + plan.excludeCode : null,
    plan.investorView ? "2+ Rounds per Investor" : null,
    plan.topic
      ? (plan.field === "customer"
          ? "Customers · "
          : plan.field === "use"
            ? "Use of Funds · "
            : plan.similar
              ? "Similar to "
              : "") + plan.topic
      : null,
    plan.min ? (plan.strictMin ? "Above " + fmtCap(plan.min) : fmtCap(plan.min) + "+") : null,
    plan.byLead ? "As Lead" : plan.entityRole === "investor" ? "As Investor" : null,
    plan.repeat ? "Repeat Raises" : null,
    plan.age ? "Last Round " + plan.age.join("–") + " Months Ago" : null,
    plan.lens !== "all" ? lensLabels[plan.lens] : null,
    plan.selected
      ? "Top " +
        plan.selected.limit +
        (plan.selected.by === "companies"
          ? plan.selected.limit === 1
            ? " Company"
            : " Companies"
          : plan.selected.limit === 1
            ? " Round"
            : " Rounds")
      : null,
    plan.drop ? "Excluding Largest " + plan.drop : null,
  ].filter(Boolean);
  return labels.length ? labels.join(" · ") : "Global VC";
}
function path(meta: Meta, plan: Plan, f: Filters, lens: Lens, route: Record<string, string>) {
  const query = new URLSearchParams({
    from: meta.months[f.from],
    to: meta.months[f.to],
    asof: meta.runId,
    ms: f.measure,
  });
  if (f.compareFrom != null && f.compareFrom >= 0) query.set("compare", meta.months[f.compareFrom]);
  if (f.branch) query.set("b", f.branch);
  if (f.leaf) query.set("l", f.leaf);
  if (f.geo !== null) query.set("geo", meta.geos[f.geo].id);
  if (f.stage !== null) query.set("st", meta.stages[f.stage].id);
  if (f.band !== null) query.set("band", meta.bands[f.band].id);
  if (lens !== "all") query.set("ex", lens);
  if (f.omit) query.set("omit", JSON.stringify(f.omit));
  if (route.v === "deals") {
    if (plan.people && route.pool) query.set("cohort", plan.people.cohort ?? "period");
    if (plan.theme) query.set("theme", plan.theme);
    if (plan.segment) query.set("seg", plan.segment);
  }
  for (const [k, v] of Object.entries(route)) query.set(k, v);
  return "/?" + query;
}

// Source links use the original period for each financing, including the
// earlier side of a contribution. Excluded deals need the unadjusted book.
export function dealLink(meta: Meta, plan: Plan, deal: Deal, excludedIds: string[] = []) {
  const earlier = prior(plan.f);
  const f = deal.m < plan.f.from && earlier ? { ...earlier, compareFrom: undefined } : { ...plan.f };
  let lens = plan.lens;
  if (excludedIds.includes(deal.id)) {
    lens = "all";
    delete f.omit;
  } else if (plan.drop && excludedIds.length) {
    lens = "custom";
    f.omit = excludedIds.map((id) => "deal/" + id);
  }
  return path(meta, plan, f, lens, { v: "deals", deal: deal.id });
}
const whole = (x: number, lower: number, upper: number) =>
  Number.isSafeInteger(x) && x >= lower && x <= upper;
const optionalIndex = (value: number | null, labels: unknown[]) =>
  value === null || whole(value, 0, labels.length - 1);
function validate(meta: Meta, corpus: Deal[], plan: Plan) {
  const invalid = () => {
    throw new AskError("The saved selection is invalid for this release. Start a new search.");
  };
  if (!plan?.f) invalid();
  if (
    plan.people !== undefined &&
    (!validPeopleFilter(plan.people) ||
      !["rounds", "investors"].includes(plan.kind) ||
      plan.topic ||
      plan.age ||
      plan.drop ||
      plan.repeat ||
      plan.investorView ||
      plan.requestTop !== undefined ||
      [plan.people.employer, plan.people.name, plan.people.companyId].some(
        (x) => x !== undefined && (typeof x !== "string" || !x.trim() || x.length > 150),
      ))
  )
    invalid();
  const { f, selected } = plan;
  if (
    !whole(f.from, 0, meta.months.length - 1) ||
    !whole(f.to, f.from, meta.months.length - 1) ||
    (f.compareFrom !== undefined && !whole(f.compareFrom, -12, Math.max(-1, f.from - (f.to - f.from + 1)))) ||
    !["cap", "n"].includes(f.measure) ||
    !["month", "quarter", "year"].includes(f.gran) ||
    !optionalIndex(f.stage, meta.stages) ||
    !optionalIndex(f.geo, meta.geos) ||
    !optionalIndex(f.band, meta.bands) ||
    (f.branch !== null && !meta.branches.some((x) => x.id === f.branch)) ||
    (f.leaf !== null && !meta.leaves.some((x) => x.id === f.leaf && (!f.branch || x.branch === f.branch))) ||
    !Object.hasOwn(lensLabels, plan.lens) ||
    (plan.lens === "custom"
      ? !exclusionKeys(f.omit) || missingKeys(corpus, f.omit).length > 0
      : f.omit !== undefined) ||
    !["market", "drivers", "industries", "rounds", "companies", "investors", "pricing", "flags"].includes(
      plan.kind,
    ) ||
    !["all", "gainers", "losers", "divergent"].includes(plan.share) ||
    (plan.theme !== null && !themes.some((x) => x.id === plan.theme)) ||
    (plan.segment !== null && (!software(meta, f.leaf) || !segments.some((x) => x.id === plan.segment))) ||
    (plan.age !== undefined &&
      (!Array.isArray(plan.age) ||
        plan.age.length !== 2 ||
        !whole(plan.age[0], 0, 9999) ||
        !whole(plan.age[1], plan.age[0], 9999))) ||
    ![plan.leads, plan.repeat, plan.similar].every((x) => typeof x === "boolean") ||
    [plan.strictMin, plan.byLead].some((x) => x !== undefined && typeof x !== "boolean") ||
    typeof plan.topic !== "string" ||
    plan.topic.length > 360 ||
    !validResearchFilters(plan) ||
    (plan.excludeCode !== undefined && !corpus.some((d) => d.code === plan.excludeCode)) ||
    (plan.entity !== undefined && plan.entity !== plan.topic) ||
    (plan.series !== undefined && !validSeries(plan.series)) ||
    !whole(plan.take, 1, 25) ||
    !whole(plan.drop, 0, 25) ||
    (plan.drop && plan.lens !== "all") ||
    (plan.min !== 0 &&
      (!Number.isFinite(plan.min) ||
        plan.min < 100 ||
        ((f.leaf || f.branch) && (f.stage !== null || f.geo !== null)))) ||
    (plan.requestTop !== undefined &&
      (!whole(plan.requestTop, 1, 25) || !["rounds", "companies", "investors"].includes(plan.kind))) ||
    (plan.kind === "industries" &&
      (plan.theme ||
        plan.segment ||
        plan.series ||
        plan.topic ||
        plan.min ||
        plan.age ||
        plan.repeat ||
        selected))
  )
    invalid();
  const removed = plan.removed;
  if (removed !== undefined) {
    if (!plan.drop || !removed || removed.release !== meta.runId) invalid();
    const index = new Map(corpus.map((d) => [d.id, d]));
    for (const [ids, cut] of [
      [removed.ids, f],
      [removed.priorIds, prior(f)],
    ] as const) {
      if (!Array.isArray(ids) || ids.length !== (cut ? plan.drop : 0) || new Set(ids).size !== ids.length)
        invalid();
      for (const id of ids) {
        const d = index.get(id);
        if (!cut || !d || d.m < cut.from || d.m > cut.to) return invalid();
      }
    }
  }
  if (selected !== undefined) {
    if (
      !selected ||
      selected.release !== meta.runId ||
      !whole(selected.limit, 1, 25) ||
      (selected.by !== undefined && !["rounds", "companies"].includes(selected.by)) ||
      plan.requestTop
    )
      invalid();
    const index = new Map(corpus.map((d) => [d.id, d]));
    for (const [ids, cut] of [
      [selected.ids, f],
      [selected.priorIds, prior(f)],
    ] as const) {
      if (!Array.isArray(ids) || ids.length > index.size || new Set(ids).size !== ids.length) invalid();
      const keys = new Set<string>();
      for (const id of ids) {
        const d = index.get(id);
        if (!cut || !d || d.m < cut.from || d.m > cut.to) return invalid();
        keys.add(selected.by === "companies" ? companyKey(d) : id);
      }
      if (keys.size > selected.limit) invalid();
    }
  }
}

export function answer(data: Data, gaps: Gaps, base: Plan, question: string, history?: Plan) {
  const corpus = source(data).deals;
  if (!corpus) throw new AskError(data.rowError ?? "Records are still loading. Try again in a moment.");
  const plan = interpret(data.meta, question, base, history, (q) => entityName(corpus, q));
  return answerFromPlan(data, gaps, plan);
}

export function answerFromPlan(data: Data, gaps: Gaps, input: Plan) {
  const { meta } = data;
  const original = source(data);
  const corpus = original.deals;
  if (!corpus) throw new AskError(data.rowError ?? "Records are still loading. Try again in a moment.");
  validate(meta, corpus, input);
  const plan = { ...input };
  if (plan.series && !corpus.some((d) => d.series === plan.series))
    throw new AskError(
      "No recorded $100M+ round carries the exact " +
        plan.series +
        " label in this release. Check the series or choose another label.",
    );
  const { kind, theme, segment, topic, similar, drop, min, age, repeat, leads } = plan;
  const f = { ...plan.f };
  let lens = plan.lens;
  if (!describePlan(plan).valid)
    throw new AskError(
      "Industry can be combined with only one of geography, stage or size. Clear a filter to continue.",
    );
  if (f.compareFrom !== undefined && f.compareFrom < 0) f.compareFrom = -1;
  const previousCut = prior(f);
  const noAnchor =
    similar &&
    (previousCut
      ? !corpus.some((d) => d.m <= previousCut.to && normalize(d.company) === normalize(topic))
      : f.compareFrom === -1);
  if (noAnchor) {
    // Keep the persisted cut identical to the audited calculation.
    f.compareFrom = -1;
    plan.f = { ...plan.f, compareFrom: -1 };
  }
  const before = prior(f);
  const scoped = study(original, f, lens, gaps);
  if (scoped.error || !scoped.current) throw new AskError(scoped.error ?? "This market is unavailable.");
  let current = scoped.current,
    previous = scoped.previous,
    adjusted = scoped.data;
  const { recordOnly } = describePlan(plan);
  if (current.below && recordOnly)
    throw new AskError(
      "Only aggregates exist below $100M. Clear the size filter to look up individual financings.",
    );
  let near: Match[] = [];
  const sources = (match?: Match) => (match?.source ? { ...match.source, id: match.deal.id } : undefined);
  const text = new Map<string, Match>();
  const allDates = new Map<string, number>();
  if (age)
    for (const d of corpus) allDates.set(companyKey(d), Math.max(d.m, allDates.get(companyKey(d)) ?? -1));
  const compute = !plan.field && topic === "AI Infrastructure";
  const tagged = new Map<string, string>();
  const namedCompany =
    plan.entityRole !== "investor" && topic && !plan.field && !similar && !compute
      ? corpus.filter((d) => normalize(d.company) === normalize(topic))
      : [];
  const namedInvestor =
    plan.entityRole !== "issuer" &&
    !!topic &&
    !plan.field &&
    !similar &&
    !compute &&
    corpus.some((d) => participants(d).some((x) => normalize(x) === normalize(topic)));
  if (namedInvestor && kind === "market" && f.measure === "cap" && plan.entityRole !== "investor")
    throw new AskError(
      "Investor checks are unavailable. Ask for the number of rounds backed by this investor.",
    );
  if (namedCompany.length && namedInvestor)
    throw new AskError(
      "This name appears as both a company and investor. Use Search to choose the exact profile.",
    );
  if (new Set(namedCompany.map(companyKey)).size > 1)
    throw new AskError("Several company IDs share that name. Use Search to select a specific company.");
  if (plan.entity && !namedCompany.length && !namedInvestor)
    throw new AskError("This name is unavailable in this release. Search for its current identity.");
  let sourcing = "";
  const byQuery = (items: Deal[], earlier = false) => {
    let rows = rowScope(items, theme, segment).filter((d) => (plan.strictMin ? d.size > min : d.size >= min));
    if (plan.excludeCode) rows = rows.filter((d) => d.code !== plan.excludeCode);
    if (plan.field)
      rows = rows.filter((d) => {
        const hit = roleMatch(d, plan.field!, topic);
        if (hit) text.set(d.id, hit);
        return !!hit;
      });
    if (plan.series) rows = rows.filter((d) => d.series === plan.series);
    if (plan.people) {
      if (!data.leadership) throw new AskError("Leadership sources are unavailable.");
      if (!earlier && plan.people.name) founderName(data.leadership, plan.people.name);
      const ids = earlier ? plan.selected?.priorIds : plan.selected?.ids;
      const candidates = leadershipCandidates(data.leadership, corpus, rows, plan.people, ids);
      const filter = plan.people;
      if (!earlier) {
        const prior = !!(filter.employer || filter.relation);
        const known = peopleOnly(candidates, { role: filter.role }).filter(
          (c) => !prior || c.people.some((p) => p.previous.length),
        );
        sourcing =
          (prior ? "Earlier affiliations" : "Roles") +
          " sourced for " +
          known.length +
          " of " +
          candidates.length +
          (candidates.length === 1 ? " company." : " companies.");
      }
      rows = peopleOnly(candidates, filter).map((x) => x.d);
    }
    if (age)
      rows = rows.filter((d) => {
        const months = meta.months.length - 1 - allDates.get(companyKey(d))!;
        return !!d.companyId && months >= age[0] && months <= age[1];
      });
    if (compute) {
      const rule = segments.find((s) => s.id === "compute")!;
      rows = rows.filter((d) => {
        const hit = terms(d, true).find((t) => rule.test?.test(t.text));
        if (hit) tagged.set(d.id, hit.source + " · " + hit.text.slice(0, 135));
        return !!hit;
      });
    } else if (topic && !plan.field) {
      if (namedCompany.length) rows = rows.filter((d) => companyKey(d) === companyKey(namedCompany[0]));
      else if (namedInvestor)
        rows = rows.filter((d) =>
          (plan.byLead ? parties(d.leads) : participants(d)).some((x) => normalize(x) === normalize(topic)),
        );
      else {
        const { matches, related } = discover(corpus, rows, topic, similar, earlier ? before?.to : f.to);
        if (!earlier) near = related;
        for (const hit of matches) text.set(hit.deal.id, hit);
        rows = matches.map((x) => x.deal);
      }
    }
    if (repeat) {
      const ids = new Set(
        companies(rows)
          .filter((x) => x.rounds.length > 1 && x.latest.companyId)
          .map((x) => x.id),
      );
      rows = rows.filter((d) => ids.has(companyKey(d)));
    }
    return rows;
  };
  const groupRank = (rows: Deal[]) => {
    const groups = companies(rows);
    if (text.size) {
      const best = (rounds: Deal[]) => Math.max(...rounds.map((d) => text.get(d.id)?.score ?? 0));
      groups.sort(
        (a, b) => best(b.rounds) - best(a.rounds) || b.total.cap - a.total.cap || a.id.localeCompare(b.id),
      );
    }
    return groups;
  };
  const choose = (rows: Deal[], limit: number) =>
    plan.selectionKind === "companies"
      ? groupRank(rows)
          .slice(0, limit)
          .flatMap((x) => x.rounds)
      : rows.slice().sort(bySize).slice(0, limit);
  const restrict = (rows: Deal[], ids?: string[]) => {
    if (!ids) return rows;
    const scoped = new Map(rows.map((d) => [d.id, d]));
    return ids.flatMap((id) => scoped.get(id) ?? []);
  };
  let matching = byQuery(current.rows),
    priorMatching = previous ? byQuery(previous.rows, true) : [];
  let nowRows = restrict(matching, plan.selected?.ids),
    oldRows = restrict(priorMatching, plan.selected?.priorIds);
  const gross = recordOnly ? totalRows(nowRows) : current.cur.total;
  const priorGross = previous ? (recordOnly ? totalRows(oldRows) : previous.cur.total) : undefined;
  const excluded: Deal[] = [];
  if (drop) {
    if (repeat || similar)
      throw new AskError("Excluding rounds would redefine this company screen. Try a market or theme first.");
    // Freeze the exclusion once. Replaying a smaller subsequent selection
    // must never remove the next largest records a second time.
    if (!plan.removed) {
      const remove = (list: Deal[]) => {
        if (list.length < drop)
          throw new AskError(
            "Each period needs at least " +
              drop +
              " matching $100M+ rounds to remove that many with confidence.",
          );
        return list
          .slice()
          .sort(bySize)
          .slice(0, drop)
          .map((d) => d.id);
      };
      plan.removed = { release: meta.runId, ids: remove(nowRows), priorIds: previous ? remove(oldRows) : [] };
    }
    const index = new Map(corpus.map((d) => [d.id, d]));
    for (const id of [...plan.removed.ids, ...plan.removed.priorIds]) excluded.push(index.get(id)!);
    f.omit = excluded.map((d) => "deal/" + d.id);
    lens = "custom";
    const checked = study(original, f, lens, gaps);
    if (checked.error || !checked.current)
      throw new AskError(checked.error ?? "The exclusion did not reconcile.");
    current = checked.current;
    previous = checked.previous;
    adjusted = checked.data;
    matching = byQuery(current.rows);
    priorMatching = previous ? byQuery(previous.rows, true) : [];
    nowRows = restrict(matching, plan.selected?.ids);
    oldRows = restrict(priorMatching, plan.selected?.priorIds);
  }
  const idsOf = (rows: Deal[]) => rows.map((d) => d.id);
  if (plan.requestTop) {
    nowRows = choose(nowRows, plan.requestTop);
    oldRows = choose(oldRows, plan.requestTop);
    plan.selected = {
      release: meta.runId,
      limit: plan.requestTop,
      by: plan.selectionKind === "companies" ? "companies" : "rounds",
      ids: idsOf(nowRows),
      priorIds: idsOf(oldRows),
    };
    delete plan.requestTop;
  }
  const now: Scope = { total: recordOnly ? totalRows(nowRows) : current.cur.total, rows: nowRows };
  const then: Scope | null = previous
    ? { total: recordOnly ? totalRows(oldRows) : previous.cur.total, rows: oldRows }
    : null;
  const open = (route: Record<string, string>) => path(meta, plan, f, lens, route);
  const round = (d: Deal) => {
    const cut = d.m < f.from && before ? { ...before, compareFrom: undefined, omit: f.omit } : f;
    if (plan.people && kind === "rounds")
      return path(meta, plan, cut, lens, {
        v: "deals",
        deal: d.id,
        desk: "leadership",
        find: peopleQuery(plan.people),
        pool: idsOf(now.rows).join(","),
      });
    return path(meta, plan, cut, lens, { v: "deals", deal: d.id });
  };
  const related: Line[] = [];
  if (!plan.selected && !repeat) {
    const seen = new Set(nowRows.map(companyKey));
    for (const hit of near) {
      const d = hit.deal;
      if (seen.has(companyKey(d))) continue;
      seen.add(companyKey(d));
      related.push({
        name: d.company,
        amount: "Related",
        value: 0,
        detail: hit.reason ?? "Related product · Exact fit unverified",
        link: round(d),
        evidence: excerpt(hit),
        ids: [d.id],
        source: sources(hit),
      });
      if (related.length === 5) break;
    }
  }
  const detail = (d: Deal) => fmtDate(d.date) + " · " + (d.est ? "Est. " : "") + fmtCap(d.size);
  const proof = (d: Deal) =>
    text.has(d.id)
      ? excerpt(text.get(d.id)!)
      : (tagged.get(d.id) ??
        (theme
          ? terms(d).find((t) => themes.find((x) => x.id === theme)?.test.test(t.text))?.text
          : undefined));
  const m = f.measure,
    measure = m === "n" ? "Deal Count" : "Capital";
  const denominator =
    plan.ratio === "global"
      ? current.rawGlobal.cap
      : plan.ratio === "ranking"
        ? plan.selected!.ids.length
        : undefined;
  if (denominator !== undefined && (!denominator || now.total[m] > denominator + 1e-8))
    throw new AskError("There is no valid comparison base for this percentage.");
  const ratio =
    denominator === undefined
      ? undefined
      : {
          denominator,
          fraction: now.total[m] / denominator,
          label: plan.ratio === "global" ? "Share of Global VC Funding" : "Share of the Original Ranking",
          detail:
            plan.ratio === "global"
              ? fmtCap(now.total.cap) +
                " of " +
                fmtCap(denominator) +
                " in global VC funding across all sizes."
              : fmtN(now.total.n) + " of " + count(denominator, "originally ranked round") + ".",
        };
  const roundsRoute = { v: "deals" };
  let valuation:
    | {
        median: number | null;
        pricedIds: string[];
        middleIds: string[];
        missing: number;
        pairedIds: string[];
        flaggedIds: string[];
      }
    | undefined;
  if (plan.people && !now.rows.length)
    throw new AskError(
      "No sourced role matches the selected rounds. " +
        (plan.people.relation && plan.people.employer
          ? "Try “Which " +
            (plan.people.role === "ceo" ? "CEOs" : "founders") +
            " from " +
            plan.people.employer +
            "?” for all affiliations."
          : "Try adding “across all years” or check coverage in Companies → Leadership."),
    );
  function build(): Display {
    if (plan.people && data.leadership && kind === "rounds") {
      const profiles = new Map(data.leadership.companies.map((c) => [c.companyId, c.people]));
      const matches = peopleOnly(
        now.rows.map((d, i) => ({ d, rank: i + 1, people: profiles.get(d.companyId) ?? [] })),
        plan.people,
      );
      const title = peopleTitle(plan.people);
      return {
        headline: title + (plan.people.companyId ? " · " + matches[0].d.company : ""),
        label: "Company & Selected Round",
        insight:
          count(matches.flatMap((x) => x.people).length, "sourced role") +
          " · " +
          fmtCap(now.total.cap) +
          " in selected rounds. " +
          sourcing,
        lines: matches.map(({ d, people }) => ({
          name: d.company,
          detail: roleDetail(people),
          people,
          amount: fmtCap(d.size),
          value: d.size,
          ids: [d.id],
          link: round(d),
        })),
        route: {
          v: "deals",
          desk: "leadership",
          find: peopleQuery(plan.people),
          pool: idsOf(now.rows).join(","),
        },
        basis: "Public roles and prior affiliations are partially documented.",
      };
    }
    if (kind === "market" || kind === "drivers") {
      const delta = then ? minus(now.total, then.total) : null;
      const growth = delta && then ? change(now.total[m], then.total[m]) : "";
      const headline =
        delta && then
          ? measure +
            " " +
            (delta[m] > 0 ? "Rose" : delta[m] < 0 ? "Fell" : "Was Flat") +
            (delta[m] ? " by " + fmtMeasure(Math.abs(delta[m]), m) : "")
          : measure + " in the Selected Period";
      if (kind === "drivers" && then && delta) {
        const bridge = companyChanges(now, then);
        const ranked = bridge.rows
          .filter((x) => x.delta[m] !== 0)
          .sort((a, b) => Math.abs(b.delta[m]) - Math.abs(a.delta[m]));
        const lines: Line[] = ranked.slice(0, plan.take).map((x) => {
          const deal = x.current[0] ?? x.previous[0];
          return {
            name: x.name,
            detail: fmtMeasure(x.was[m], m) + " → " + fmtMeasure(x.value[m], m),
            value: x.delta[m],
            amount: signed(x.delta[m], m),
            link: round(deal),
            ids: [...x.current, ...x.previous].map((r) => r.id),
          };
        });
        const rest = sum(ranked.slice(plan.take).map((x) => x.delta));
        if (ranked.length > plan.take)
          lines.push({
            name: "Other Recorded Companies",
            ids: ranked.slice(plan.take).flatMap((x) => idsOf([...x.current, ...x.previous])),
            detail: "Net Change",
            value: rest[m],
            amount: signed(rest[m], m),
          });
        if (!recordOnly && (f.band === null || current.below || bridge.outside.n || bridge.outside.cap))
          lines.push({
            name:
              current.eligible && previous?.eligible && !current.stageGap.n && !previous.stageGap.n
                ? "Under $100M"
                : "Outside Recorded Rounds",
            detail: "Aggregate Change",
            value: bridge.outside[m],
            amount: signed(bridge.outside[m], m),
          });
        const first = ranked[0];
        return {
          headline,
          insight: first
            ? first.name +
              " accounted for the largest swing, " +
              signed(first.delta[m], m) +
              " across recorded rounds."
            : "No recorded company changed on this measure.",
          label: "Contributions to Change",
          lines,
          route: recordOnly ? roundsRoute : { v: "explore", chart: "rolling" },
          basis:
            "Each company’s recorded rounds are summed on both sides. The remainder carries any movement outside individual records. All contributions reconcile to the change.",
        };
      }
      const lines: Line[] = [
        {
          name: periodLabel(meta, f),
          amount: fmtMeasure(now.total[m], m),
          value: now.total[m],
          detail: "Selected Period",
          ids: idsOf(now.rows),
        },
      ];
      if (then && before)
        lines.push({
          name: periodLabel(meta, before),
          amount: fmtMeasure(then.total[m], m),
          value: then.total[m],
          detail: "Comparison",
          ids: idsOf(then.rows),
        });
      return {
        headline,
        insight:
          then && delta
            ? measure +
              " " +
              (growth === "No Base" ? "has no percentage base" : "changed by " + growth) +
              ". " +
              (m === "cap"
                ? "Deal count changed by " + signed(delta.n, "n")
                : "Capital changed by " + signed(delta.cap)) +
              "."
            : "There is no complete comparison period in this release.",
        label: measure,
        lines,
        route: recordOnly ? roundsRoute : { v: "overview" },
        basis: recordOnly
          ? "Matching recorded rounds only."
          : "All selected monthly cells are summed in integer cents.",
      };
    }
    if (kind === "industries") {
      if (!previous || !before || !then?.total.cap || !now.total.cap)
        throw new AskError("Choose two complete periods with positive capital to compare share.");
      if (f.leaf || !supported(f, "leaf"))
        throw new AskError(
          "Select a branch or All Industries, with at most one of stage, geography or size.",
        );
      const parts = movement(adjusted, f, current, previous);
      if (!parts) throw new AskError("This market cannot be split by industry.");
      const results = parts
        .map((row) => ({
          ...row,
          points: 100 * (row.now.cap / now.total.cap - row.was.cap / then.total.cap),
        }))
        .filter(
          (row) =>
            plan.share === "all" ||
            (plan.share === "losers"
              ? row.points < 0
              : row.points > 0 && (plan.share === "gainers" || row.delta.n < 0)),
        )
        .sort((a, b) => (plan.share === "losers" ? a.points - b.points : b.points - a.points));
      const points = (n: number) =>
        (n > 0 ? "+" : n < 0 ? "−" : "") +
        (Math.abs(n) < 0.01 && n ? "<0.01" : Math.abs(n).toFixed(2)) +
        " pp";
      return {
        headline: {
          divergent: "Share Gains With Fewer Deals",
          all: "Capital Share by Industry",
          losers: "Industries Losing Capital Share",
          gainers: "Industries Gaining Capital Share",
        }[plan.share],
        insight:
          plan.share === "divergent"
            ? fmtN(results.length) +
              (results.length === 1 ? " industry" : " industries") +
              " gained capital share while deal count fell."
            : "Shares use total selected capital in each period.",
        label: "Share Change",
        lines: results.map((r) => ({
          name: r.name,
          detail:
            fmtCap(r.now.cap) +
            " · " +
            signed(r.delta.n, "n") +
            (Math.abs(r.delta.n) === 1 ? " deal" : " deals"),
          value: r.points,
          amount: points(r.points),
          link: open(f.branch ? { v: "industries", l: r.id } : { v: "industries", b: r.id }),
        })),
        route: { v: "explore", chart: "migration" },
        basis:
          "Change in percentage points of selected capital. The full industry tree reconciles before filtering.",
      };
    }
    if (kind === "investors") {
      const map = investorIndex(now.rows);
      const view = plan.investorView;
      if (view === "comparison" && (!then || !before))
        throw new AskError("A complete earlier period is required for this comparison.");
      const old = view === "comparison" ? investorIndex(oldRows) : undefined;
      const earlier = (name: string) => (leads ? old?.get(name)?.leads : old?.get(name)?.rounds) ?? [];
      const ranked = [...map.values()]
        .map((x) => ({ name: x.name, rows: leads ? x.leads : x.rounds }))
        .filter((x) => x.rows.length >= (view ? 2 : 1))
        .sort((a, b) => b.rows.length - a.rows.length || a.name.localeCompare(b.name));
      const names = now.rows.filter((d) => (leads ? parties(d.leads).length : participants(d).length)).length;
      const route: Record<string, string> = {
        v: "deals",
        desk: "investors",
        role: leads ? "leads" : "rounds",
      };
      if (plan.people && now.rows.length) route.pool = idsOf(now.rows).join(",");
      return {
        headline:
          view === "companies"
            ? "Companies by Repeat Investor"
            : view === "comparison"
              ? "Repeat Investor Activity"
              : view
                ? "Repeat Investors"
                : leads
                  ? "Most Active Lead Investors"
                  : "Most Active Investors",
        insight: view
          ? count(ranked.length, leads ? "repeat lead" : "repeat investor") +
            " across " +
            count(now.rows.length, "selected round") +
            ". " +
            (names === now.rows.length
              ? "All rounds have reported names."
              : fmtN(names) + " with reported names.")
          : count(names, "round") +
            " with " +
            (leads ? "lead" : "participant") +
            " names across " +
            count(now.rows.length, "matching round") +
            ".",
        label:
          view === "comparison"
            ? "Rounds by Investor"
            : view === "companies"
              ? "Companies · Round Count"
              : "Ranked by Round Count",
        lines: ranked.map((x) => ({
          name: x.name,
          detail: view
            ? [...new Set(x.rows.map((d) => d.company))].join(" · ")
            : fmtCap(totalRows(x.rows).cap) + " in full rounds",
          amount: fmtN(x.rows.length) + (old ? " vs " + fmtN(earlier(x.name).length) : ""),
          ...(old ? { priorIds: idsOf(earlier(x.name)) } : {}),
          value: x.rows.length,
          link: open({ ...route, investor: x.name }),
          ids: x.rows.map((d) => d.id),
        })),
        route,
        basis:
          (view
            ? "Two or more distinct rounds in the current selection. Earlier counts use those same names within the comparison selection. "
            : "") +
          "Each reported name counts once per deal. Syndicated rounds overlap. Full round size is not an investor check. Rankings use the names available in this release.",
      };
    }
    if (kind === "companies") {
      const grouped = groupRank(now.rows);
      const missing = grouped.filter((x) => !x.latest.companyId).length;
      return {
        identifiedCompanies: grouped.length - missing,
        headline: similar
          ? "Companies With Related Products"
          : repeat
            ? "Repeat Financings"
            : "Matching Companies",
        insight:
          fmtN(grouped.length - missing) +
          (grouped.length - missing === 1 ? " identified company" : " identified companies") +
          (missing ? " and " + count(missing, "unlinked round") : "") +
          " across " +
          count(now.total.n, "matching financing") +
          ".",
        label: text.size ? "Ranked by Relevance" : "Recorded Capital by Company",
        lines: grouped.map((x) => {
          const best = text.size
            ? x.rounds.slice().sort((a, b) => (text.get(b.id)?.score ?? 0) - (text.get(a.id)?.score ?? 0))[0]
            : x.latest;
          return {
            name: x.latest.company,
            detail: count(x.rounds.length, "round") + " · Latest " + fmtDate(x.latest.date),
            amount: fmtCap(x.total.cap),
            value: x.total.cap,
            link: round(best),
            source: sources(text.get(best.id)),
            evidence: proof(best) ?? best.desc?.slice(0, 160),
            ids: x.rounds.map((d) => d.id),
          };
        }),
        route: roundsRoute,
        basis:
          "Company IDs group matching $100M+ financings. Missing IDs stay separate." +
          (age
            ? " Last raise means the latest recorded $100M+ financing through the release. Smaller follow-ons are unknown."
            : "") +
          (plan.field
            ? " Only explicit " +
              (plan.field === "use"
                ? "use of proceeds in financing summaries."
                : "customer statements in descriptions.")
            : text.size
              ? " Ranked by product evidence. Related candidates are excluded from the totals."
              : ""),
      };
    }
    if (kind === "flags" || kind === "pricing") {
      const flagged = kind === "flags";
      const priced = now.rows.filter((d) => d.post && d.post > 0).sort((a, b) => a.post! - b.post!);
      const pair = priced.filter((d) => pricing(d).gap !== null);
      const rows = flagged
        ? pair
            .filter((d) => pricing(d).mismatch)
            .sort((a, b) => Math.abs(pricing(b).gap!) - Math.abs(pricing(a).gap!))
        : priced.slice().reverse();
      const middle = Math.floor(priced.length / 2);
      const median = priced.length
        ? (priced[middle].post! + priced[Math.floor((priced.length - 1) / 2)].post!) / 2
        : null;
      valuation = {
        median,
        pricedIds: idsOf(priced),
        pairedIds: idsOf(pair),
        middleIds: idsOf(priced.slice(Math.floor((priced.length - 1) / 2), middle + 1)),
        missing: now.rows.length - priced.length,
        flaggedIds: idsOf(pair.filter((d) => pricing(d).mismatch)),
      };
      return {
        headline: flagged ? "Valuation Discrepancies" : "Median Post-Money Valuation",
        insight: flagged
          ? fmtN(rows.length) + " flagged out of " + count(pair.length, "round") + " with paired valuations."
          : median
            ? fmtCap(median) + " across " + count(priced.length, "priced round") + "."
            : "No positive reported post-money valuations.",
        label: flagged ? "Largest Valuation Gaps" : "Highest Post-Money Valuations",
        lines: rows.map((d) => ({
          name: d.company,
          detail: detail(d),
          value: flagged ? pricing(d).gap! : d.post!,
          amount: flagged ? signed(pricing(d).gap!) : fmtCap(d.post!),
          link: round(d),
          ids: [d.id],
        })),
        route: flagged ? { v: "explore", chart: "evidence", queue: "mismatch" } : roundsRoute,
        basis: flagged
          ? "Post-money minus pre-money minus round size. Flags exceed the greater of $1M or 5% of the round. Reported sizes are unchanged."
          : "One observation per positive post-money value. Rounds without a reported value are excluded from the median.",
      };
    }
    const ranked = now.rows.slice().sort(bySize);
    const head = ranked.slice(0, plan.take);
    function rankingSummary() {
      const selected = plan.selected?.by === "rounds" ? plan.selected : undefined;
      if (selected && selected.ids.length > head.length) {
        return (
          count(head.length, "round") +
          " from the original selection " +
          (head.length === 1 ? "remains" : "remain") +
          ". Adjust filters to rank all matches."
        );
      }
      if (selected && matching.length < selected.limit) {
        return (
          "Requested " +
          selected.limit +
          ". " +
          count(matching.length, "recorded round") +
          " of $100M or more " +
          (matching.length === 1 ? "matches" : "match") +
          " these filters."
        );
      }
      if (!head.length) return "No recorded rounds match these filters.";
      const total = totalRows(matching).cap;
      const share = fmtPct(totalRows(head).cap / total, 1);
      if (!selected)
        return (
          count(head.length, "round") +
          (head.length === 1 ? " accounts for " : " account for ") +
          share +
          " of the matching recorded capital."
        );
      const estimates = head.filter((d) => d.est).length;
      return (
        share +
        " of " +
        fmtCap(total) +
        " in matching rounds" +
        (estimates ? " · " + count(estimates, "estimate") : "") +
        "."
      );
    }
    return {
      headline: "Largest Financings",
      insight: rankingSummary(),
      label: "Reported Round Size",
      lines: ranked.map((d) => ({
        name: d.company,
        detail:
          fmtDate(d.date) +
          (plan.series ? " · " + d.series : "") +
          (d.est ? " · Estimated" : "") +
          (parties(d.leads).length ? " · Led by " + parties(d.leads).join(", ") : " · Lead Unreported"),
        amount: fmtCap(d.size),
        value: d.size,
        link: round(d),
        evidence: proof(d) ?? d.synopsis?.slice(0, 145),
        source: sources(text.get(d.id)),
        ids: [d.id],
      })),
      route: roundsRoute,
      basis: "One row per financing. A company may appear more than once.",
    };
  }
  const result = build();
  const coverage = recordOnly ? "$100M+ Records" : f.band !== null ? meta.bands[f.band].name : "All Sizes";
  const hint =
    recordOnly && (current.stageGap.n || previous?.stageGap.n)
      ? " Unmapped stage records are absent from this stage list."
      : "";
  const selection = {
    release: meta.runId,
    ids: idsOf(now.rows),
    priorIds: idsOf(oldRows),
    matchedIds: idsOf(matching),
    priorMatchedIds: idsOf(priorMatching),
    excludedIds: idsOf([...current.removedRows, ...(previous?.removedRows ?? [])]),
    market: current.cur.total,
    priorMarket: previous?.cur.total,
    eligible: current.recorded,
    priorEligible: previous?.recorded,
    cube: current.cur.cube,
    recordOnly,
    stageGap: current.stageGap,
    priorStageGap: previous?.stageGap,
    low: current.low,
    priorLow: previous?.low,
  };
  const facts = [
    ["Release", meta.runId],
    ...(ratio
      ? [
          [ratio.label, ratio.detail],
          ["Denominator", fmtMillions(ratio.denominator) + (m === "n" ? " rounds" : " million USD")],
        ]
      : []),
    ...(plan.selected
      ? [
          ["All Matching Rounds", exact(totalRows(matching))],
          ["Selection", exact(now.total)],
        ]
      : []),
    ["Market", scopeName(meta, plan)],
    ["Source", recordOnly ? "Recorded Deal IDs" : "Cube " + current.cur.cube.toUpperCase()],
    [periodLabel(meta, f), exact(now.total)],
    ...(then && before
      ? [
          [periodLabel(meta, before), exact(then.total)],
          ["Change", exact(minus(now.total, then.total))],
        ]
      : []),
    ...(recordOnly
      ? [
          ["Selected Market", exact(current.cur.total)],
          ["Outside Matches", exact(minus(current.cur.total, now.total))],
        ]
      : []),
    ["Global VC", exact(current.global)],
    ["Outside Market", exact(minus(current.global, current.cur.total))],
    ...(current.removed.n
      ? [
          ["Excluded Globally", exact(current.removed)],
          ["Unadjusted Global VC", exact(current.rawGlobal)],
        ]
      : []),
    ...(drop && !plan.selected
      ? [
          ["Before Exclusions", exact(gross)],
          ...(priorGross ? [["Prior Before Exclusions", exact(priorGross)]] : []),
        ]
      : []),
    ...excluded.map((d) => [
      "Excluded · " + d.date,
      d.company + " · $" + fmtMillions(d.size) + "M · " + d.id,
    ]),
  ];
  const fits = (a: Agg, market: Agg) =>
    a.cap <= market.cap && a.n <= market.n && equal(sum([a, minus(market, a)]), market);
  if (!fits(now.total, current.cur.total) || (then && previous && !fits(then.total, previous.cur.total)))
    throw new AskError("The result failed its control total. Check Methods.");
  const limited = !!(
    plan.people ||
    plan.series ||
    plan.investorView ||
    plan.excludeCode ||
    plan.selected ||
    min ||
    repeat ||
    age ||
    topic ||
    (kind === "industries" && plan.share !== "all") ||
    kind === "pricing" ||
    ((theme || segment) && kind === "flags") ||
    (f.compareFrom !== undefined && f.compareFrom < 0)
  );
  const unadjusted =
    drop && !plan.selected && then && priorGross
      ? "Excluding the largest " +
        drop +
        " in each period changes the " +
        (m === "cap" ? "capital" : "deal count") +
        " difference from " +
        signed(minus(gross, priorGross)[m], m) +
        " to " +
        signed(minus(now.total, then.total)[m], m) +
        ". "
      : "";
  return {
    ...result,
    selection,
    related,
    valuation,
    ratio,
    headline: ratio?.label ?? result.headline,
    insight: ratio?.detail ?? unadjusted + result.insight,
    plan,
    coverage,
    scope: scopeName(meta, plan),
    facts,
    now: now.total,
    then: then?.total,
    title: periodLabel(meta, f),
    comparison: before
      ? comparisonLabel(f, before) + " · " + periodLabel(meta, before)
      : "No Complete Comparison",
    preliminary: meta.months[f.to] >= meta.preliminaryFrom,
    href: open(result.route),
    limited,
    basis:
      result.basis +
      (plan.people && data.leadership
        ? " " +
          (plan.people.cohort === "tracked"
            ? "Membership uses the all-time top 250. "
            : plan.selected || plan.people.companyId
              ? ""
              : "Rank up to 250 companies in each period before screening roles. ") +
          "Only the largest eligible round per company counts. Dates filter financings. Public roles checked " +
          data.leadership.checked +
          " may differ from roles at closing." +
          (plan.people.relation
            ? " Matches require explicit evidence of " +
              (plan.people.relation === "Worked"
                ? "employment"
                : plan.people.relation === "Founded"
                  ? "a prior founding role"
                  : "an internship") +
              "."
            : plan.people.employer
              ? " Affiliations may include prior ventures, internships and unspecified roles."
              : "") +
          (kind === "investors" ? " " + sourcing : "")
        : "") +
      (plan.excludeCode ? " Exclusion uses the exact primary industry code on each deal." : "") +
      (plan.series
        ? " Exact PitchBook Series field only. Other series and unlabeled rounds are excluded. The underlying market includes all series."
        : "") +
      (plan.selected
        ? (plan.selected.by === "companies"
            ? " Companies are ranked by recorded capital or product relevance."
            : " Rounds are ranked independently per period by size, then latest date and ID.") +
          " Follow-ups retain selected IDs until you request all matches."
        : "") +
      hint +
      (noAnchor
        ? " The reference company had no earlier recorded financing. A peer comparison is unavailable."
        : "") +
      (drop
        ? " Exclusions retain the IDs of the original " + drop + " largest matching rounds per period."
        : ""),
    suggestions: plan.people
      ? kind === "rounds"
        ? ["Who led those rounds?", "Who invested in those rounds?"]
        : []
      : plan.investorView
        ? plan.investorView === "repeat" && then
          ? ["Compare their activity with the prior period", "Show me the underlying companies"]
          : ["Who led these rounds?", "Show the largest rounds"]
        : plan.selected
          ? [
              kind === "investors" ? "Show the largest rounds" : "Who led these rounds?",
              kind === "rounds" ? "Which investors appeared multiple times?" : "Show all matches",
            ]
          : kind === "industries"
            ? [
                plan.share !== "all" ? "Show industry share" : "Which sectors gained share with fewer deals?",
                "Show the largest rounds",
              ]
            : kind === "investors"
              ? [
                  leads ? "Show all investors" : "Only lead investors",
                  repeat || age ? "Show companies" : "Show the largest rounds",
                ]
              : kind === "companies"
                ? ["Who led these rounds?", age || repeat ? "Show all investors" : "Show the largest rounds"]
                : [
                    kind === "rounds" ? "Who led the most rounds?" : "Show the largest rounds",
                    ...(drop ? ["Include all rounds"] : ["Exclude the three largest rounds"]),
                  ],
  };
}
export type Answer = ReturnType<typeof answer>;
