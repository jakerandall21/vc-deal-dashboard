import { affiliationLabel, peopleQuery, leadershipMatches, roleDetail } from "./leadership";
import { scopeName, type Answer, type Line } from "./ask";
import { describePlan, validResearchFilters } from "./queryCatalog";
import { excerpt, roleMatch, normalize } from "./askSearch";
import { seedLabel } from "./askPlan";
import type { Announcement } from "./announcements";
import type { Deal, Filters } from "./types";
import {
  type Data,
  rowScope,
  filterRows,
  globalCut,
  prior,
  totalRows,
  minus,
  equal,
  sum,
  zero,
} from "./ledger";
import { type Agg, query, supported } from "./query";
import { comparisonLabel } from "./periods";
import { periodLabel } from "./askPeriod";
import { companyKey, parties, participants } from "./research";
import { pricing } from "./financing";
import { taxonomyVersion } from "./classification";

type Citation = { field: keyof Deal; start: number; end: number; quote: string };
export const sourceLabels: Partial<Record<keyof Deal, string>> = {
  company: "Company",
  desc: "Company Description",
  synopsis: "Financing Summary",
  spaces: "Emerging Space",
  keywords: "Keywords",
  verticals: "Verticals",
  leads: "Lead Investors",
  investors: "Investors",
};

// Character offsets refer to the original field, before presentation or normalization.
export function validQuote(d: Deal, s: Citation) {
  const raw = d[s.field];
  return (
    Object.hasOwn(sourceLabels, s.field) &&
    typeof raw === "string" &&
    Number.isInteger(s.start) &&
    Number.isInteger(s.end) &&
    s.start >= 0 &&
    s.end > s.start &&
    s.end <= raw.length &&
    raw.slice(s.start, s.end) === s.quote &&
    s.quote.trim().length > 0
  );
}

// Existing identity matching must succeed before comparison. A different amount
// flags a difference in reporting. It never replaces the recorded amount.
export function inspectIssuer(d: Deal, source: Announcement) {
  const comparable = !source.currency && !source.component && !source.qualifier;
  const delta = comparable ? source.amount - d.size : null;
  const recorded = source.basis === "post" ? d.post : source.basis === "pre" ? d.pre : null;
  const valuationDelta =
    !source.currency && !source.component && recorded && recorded > 0 && source.valuation
      ? source.valuation - recorded
      : null;
  const status = delta === null ? "separate" : delta === 0 ? "same" : "different";
  return { status, delta, valuationDelta };
}

const check = (ok: unknown) => {
  if (!ok) throw Error("Source mismatch");
};
const idsOf = (rows: Deal[]) => rows.map((d) => d.id);
function pick(index: Map<string, Deal>, ids: string[]) {
  check(new Set(ids).size === ids.length);
  return ids.map((id) => {
    const d = index.get(id);
    if (!d) throw Error("Missing source");
    return d;
  });
}
const indexDeals = (rows: Deal[]) => new Map(rows.map((d) => [d.id, d]));

// A market total may come from TGS while its industry breakdown requires IT,
// IG or IS. Recalculate both denominators and every percentage-point claim.
function industryInputs(data: Data, cut: Filters, omitted: Deal[], market: Agg) {
  const { cubes, meta } = data;
  const slices = query(cubes, meta, cut, "leaf")!;
  const groups = cut.branch ? meta.leaves.filter((d) => d.branch === cut.branch) : meta.branches;
  const key = (i: number) => (cut.branch ? meta.leaves[i].id : meta.leaves[i].branch);
  const totals = groups.map((group) => {
    const gross = sum([...slices.byKey].filter(([i]) => key(i) === group.id).map(([, v]) => v));
    const excluded = totalRows(omitted.filter((d) => key(d.leaf) === group.id));
    const net = minus(gross, excluded);
    check(net.n >= 0 && net.cap >= 0);
    return { ...group, gross, excluded, net, share: net.cap / market.cap, cube: slices.cube };
  });
  check(market.cap > 0 && equal(sum(totals.map((g) => g.net)), market));
  return totals;
}

function buildBook(data: Data, a: Answer) {
  const { meta, cubes } = data,
    history = data.history ?? data.deals;
  const s = a.selection;
  if (!history || s.release !== meta.runId) throw Error("Release mismatch");
  const hasSeedTypes = history.some((d) => d.type === "Seed Round");
  const source = indexDeals(history);
  check(source.size === history.length);
  const exclusions = pick(source, s.excludedIds);
  const removed = new Set(s.excludedIds);
  const f = a.plan.f;
  const before = prior(f);
  const contract = describePlan(a.plan);
  check(
    validResearchFilters(a.plan) &&
      contract.valid &&
      contract.cube === s.cube &&
      contract.recordOnly === s.recordOnly,
  );
  check(a.title === periodLabel(meta, f));
  check(a.scope === scopeName(meta, a.plan));
  check(a.preliminary === meta.months[f.to] >= meta.preliminaryFrom);
  check(
    a.coverage ===
      (s.recordOnly ? "$100M+ Records" : f.band !== null ? meta.bands[f.band].name : "All Sizes"),
  );
  check(
    a.comparison ===
      (before ? comparisonLabel(f, before) + " · " + periodLabel(meta, before) : "No Complete Comparison"),
  );
  check(
    exclusions.every(
      (d) => (d.m >= f.from && d.m <= f.to) || (before && d.m >= before.from && d.m <= before.to),
    ),
  );
  function side(cut: Filters, old: boolean) {
    const control = query(cubes, meta, cut, "m")!;
    const global = query(cubes, meta, globalCut(cut), null)!;
    const omitted = filterRows({ ...data, deals: exclusions }, cut);
    const gross = control.total,
      excluded = totalRows(omitted);
    const market = minus(gross, excluded);
    check(equal(market, old ? s.priorMarket! : s.market));
    check(control.cube === s.cube);
    const eligible = filterRows({ ...data, deals: history }, cut).filter((d) => !removed.has(d.id));
    // Check both directions against the primary field, independently of
    // stage indexes and cube totals. A balanced wrong bucket is still wrong.
    if (cut.stage !== null && seedLabel.test(normalize(meta.stages[cut.stage].name)) && hasSeedTypes) {
      const raw = filterRows({ ...data, deals: history }, { ...cut, stage: null }).filter(
        (d) => d.type === "Seed Round" && !removed.has(d.id),
      );
      check(raw.length === eligible.length && raw.every((d, i) => eligible[i].id === d.id));
    }
    const eligibleTotal = totalRows(eligible);
    check(equal(eligibleTotal, old ? s.priorEligible! : s.eligible));
    const matched = pick(indexDeals(eligible), old ? s.priorMatchedIds : s.matchedIds);
    const selected = pick(indexDeals(matched), old ? s.priorIds : s.ids);
    check(rowScope(matched, a.plan.theme, a.plan.segment).length === matched.length);
    if (a.plan.entityRole) {
      const expected = normalize(a.plan.entity!);
      check(
        matched.every((d) =>
          a.plan.entityRole === "issuer"
            ? normalize(d.company) === expected
            : (a.plan.byLead ? parties(d.leads) : participants(d)).some(
                (name) => normalize(name) === expected,
              ),
        ),
      );
    }
    if (a.plan.excludeCode) check(matched.every((d) => d.code !== a.plan.excludeCode));
    if (a.plan.field) check(matched.every((d) => !!roleMatch(d, a.plan.field!, a.plan.topic)));
    if (a.plan.people) {
      if (!data.leadership || !["rounds", "investors"].includes(a.plan.kind))
        throw Error("Missing leadership sources");
      const candidates = rowScope(eligible, a.plan.theme, a.plan.segment).filter(
        (d) =>
          (!a.plan.series || d.series === a.plan.series) &&
          (!a.plan.excludeCode || d.code !== a.plan.excludeCode) &&
          (a.plan.strictMin ? d.size > a.plan.min : d.size >= a.plan.min),
      );
      const expected = leadershipMatches(
        data.leadership,
        history ?? [],
        candidates,
        a.plan.people,
        old ? a.plan.selected?.priorIds : a.plan.selected?.ids,
      );
      if (!old && selected.length) {
        const destination = new URL(a.href, "https://atlas.local");
        const query = destination.searchParams;
        check(
          destination.origin === "https://atlas.local" && destination.pathname === "/" && !destination.hash,
        );
        check(Array.from(query.keys()).length === new Set(query.keys()).size);
        const key = a.plan.kind === "rounds" ? "deal" : "investor";
        query.sort();
        for (const line of a.lines) {
          if (!line.link) throw Error("Missing leadership result link");
          const href = new URL(line.link, "https://atlas.local");
          check(href.origin === destination.origin && href.pathname === "/" && !href.hash);
          const value = a.plan.kind === "rounds" ? line.ids?.[0] : line.name;
          check(href.searchParams.getAll(key).length === 1 && href.searchParams.get(key) === value);
          href.searchParams.delete(key);
          href.searchParams.sort();
          check(href.search === destination.search);
        }
        check(query.get("cohort") === (a.plan.people.cohort ?? "period"));
        check(query.get("pool") === idsOf(selected).join(",") && query.get("asof") === meta.runId);
        check(
          query.get("v") === "deals" &&
            query.get("from") === meta.months[cut.from] &&
            query.get("to") === meta.months[cut.to],
        );
        check(
          a.plan.kind === "rounds"
            ? query.get("desk") === "leadership" && query.get("find") === peopleQuery(a.plan.people)
            : query.get("desk") === "investors" && query.get("role") === (a.plan.leads ? "leads" : "rounds"),
        );
      }
      check(expected.length === matched.length && expected.every((x, i) => x.d.id === matched[i].id));
      if (!old && a.plan.kind === "rounds") {
        const ref = new Map(expected.map((x) => [x.d.id, x.people]));
        for (const line of a.lines) {
          const people = ref.get(line.ids?.[0] ?? "");
          check(
            !!people &&
              line.detail === roleDetail(people) &&
              JSON.stringify(line.people) === JSON.stringify(people),
          );
        }
      }
    }
    if (a.plan.series) {
      check(s.recordOnly && matched.every((d) => d.series === a.plan.series));
      // Reconstruct the complete cohort on both sides without using the query engine.
      if (!a.plan.people && !a.plan.topic && !a.plan.age && !a.plan.repeat) {
        const expected = rowScope(eligible, a.plan.theme, a.plan.segment).filter(
          (d) =>
            (!a.plan.excludeCode || d.code !== a.plan.excludeCode) &&
            d.series === a.plan.series &&
            (a.plan.strictMin ? d.size > a.plan.min : d.size >= a.plan.min),
        );
        check(expected.length === matched.length);
      }
    }
    check(matched.every((d) => (a.plan.strictMin ? d.size > a.plan.min : d.size >= a.plan.min)));
    const mask = a.plan.selected;
    if (mask) {
      const chosen = old ? mask.priorIds : mask.ids;
      const matches = new Set(idsOf(matched));
      const expectedIds = chosen.filter((id) => matches.has(id));
      check(
        mask.release === meta.runId &&
          expectedIds.length === selected.length &&
          expectedIds.every((id, i) => selected[i].id === id),
      );
    } else check(matched.length === selected.length);
    const selectedTotal = totalRows(selected);
    const other = minus(eligibleTotal, selectedTotal);
    const stageGap = (old ? s.priorStageGap : s.stageGap) ?? zero;
    const outside = minus(market, sum([eligibleTotal, stageGap]));
    const low = old ? s.priorLow : s.low;
    check(Boolean(low) === supported(cut, "band"));
    check(equal(stageGap, zero) || (low && cut.stage !== null && stageGap.n > 0 && stageGap.cap > 0));
    if (low) {
      const split = query(cubes, meta, cut, "band")!;
      const bySize = sum(
        [...split.byKey].filter(([i]) => meta.bands[i].id !== "ge100").map(([, value]) => value),
      );
      check(equal(outside, low) && equal(low, bySize));
    }
    check(outside.n >= 0 && outside.cap >= 0);
    const outsideMarket = minus(global.total, gross);
    const target = old ? a.then! : a.now;
    check(equal(target, s.recordOnly ? selectedTotal : market));
    check(equal(sum([selectedTotal, other, stageGap, outside, excluded, outsideMarket]), global.total));
    const monthly = [...control.byKey]
      .sort(([a], [b]) => a - b)
      .map(([m, total]) => ({ month: meta.months[m], total }));
    check(equal(sum(monthly.map((r) => r.total)), gross));
    const industries = a.plan.kind === "industries" ? industryInputs(data, cut, omitted, market) : [];
    return {
      period: periodLabel(meta, cut),
      cut,
      monthly,
      industries,
      selected,
      eligible,
      selectedTotal,
      matched,
      other,
      market,
      stageGap,
      low,
      outside,
      excluded,
      omitted,
      outsideMarket,
      gross,
      global: global.total,
    };
  }
  const current = side(f, false),
    previous = before ? side(before, true) : undefined;
  if (!previous) check(!a.then && !s.priorIds.length && !s.priorMatchedIds.length);
  const all = indexDeals([...current.selected, ...(previous?.selected ?? [])]);
  const selected = indexDeals(current.selected);
  check(!!a.ratio === !!a.plan.ratio);
  if (a.ratio) {
    const denominator =
      a.plan.ratio === "global" ? current.global.cap : pick(source, a.plan.selected!.ids).length;
    check(
      denominator > 0 &&
        a.ratio.denominator === denominator &&
        a.ratio.fraction === a.now[f.measure] / denominator,
    );
  }
  const valuation = a.valuation;
  check(!!valuation === (a.plan.kind === "pricing" || a.plan.kind === "flags"));
  if (valuation) {
    const priced = current.selected.filter((d) => d.post && d.post > 0).sort((x, y) => x.post! - y.post!);
    const paired = priced.filter((d) => pricing(d).gap !== null);
    const flagged = paired.filter((d) => pricing(d).mismatch);
    const same = (ids: string[], rows: Deal[]) => check(pick(indexDeals(rows), ids).length === rows.length);
    same(valuation.pricedIds, priced);
    same(valuation.pairedIds, paired);
    same(valuation.flaggedIds, flagged);
    check(valuation.missing === current.selected.length - priced.length);
    const n = priced.length;
    const middle = n ? [priced[Math.floor((n - 1) / 2)], ...(n % 2 ? [] : [priced[n / 2]])] : [];
    const refs = pick(indexDeals(priced), valuation.middleIds);
    check(refs.length === middle.length && refs.every((d, i) => d.post === middle[i].post));
    check(valuation.median === (n ? middle.reduce((t, d) => t + d.post!, 0) / middle.length : null));
  }
  const role = (d: Deal) => (a.plan.leads ? parties(d.leads) : participants(d));
  const kind = a.plan.kind;
  if (kind === "industries") {
    const results = current.industries
      .map((g, i) => {
        const old = previous!.industries[i];
        return {
          id: g.id,
          name: g.name,
          points: 100 * (g.share - old.share),
          deals: g.net.n - old.net.n,
          active: g.net.n || old.net.n,
        };
      })
      .filter(
        (t) =>
          t.active &&
          (a.plan.share === "all" ||
            (a.plan.share === "losers"
              ? t.points < 0
              : t.points > 0 && (a.plan.share === "gainers" || t.deals < 0))),
      );
    check(
      results.length === a.lines.length && new Set(a.lines.map((line) => line.name)).size === results.length,
    );
    for (const line of a.lines) {
      const result = results.find((t) => t.name === line.name)!;
      const url = new URLSearchParams(line.link!.split("?")[1]);
      check(url.get(f.branch ? "l" : "b") === result.id && line.value === result.points);
    }
  }
  if (kind === "drivers" && previous) {
    const remaining = a.lines.filter((line) => !line.ids?.length);
    const outside = minus(minus(a.now, current.selectedTotal), minus(a.then!, previous.selectedTotal));
    check(remaining.length <= 1 && (remaining[0]?.value ?? 0) === outside[f.measure]);
    pick(
      all,
      a.lines.flatMap((l) => l.ids ?? []),
    );
    const delta = minus(a.now, a.then!);
    const value = a.lines.reduce(
      (acc, row) => acc + Math.round(row.value * (f.measure === "n" ? 1 : 1e8)),
      0,
    );
    check(value === Math.round(delta[f.measure] * (f.measure === "n" ? 1 : 1e8)));
  }
  if (kind === "market" || (kind === "drivers" && !previous)) {
    check(a.lines.length === (previous ? 2 : 1));
    for (const [i, line] of a.lines.entries()) {
      const side = i === 0 ? current : previous!;
      check(line.name === side.period && line.value === (i === 0 ? a.now : a.then!)[f.measure]);
      check(
        line.ids?.length === side.selected.length && line.ids.every((id, i) => id === side.selected[i].id),
      );
    }
  }
  if (["rounds", "companies", "flags", "pricing"].includes(kind)) {
    const target =
      kind === "flags" ? valuation!.flaggedIds : kind === "pricing" ? valuation!.pricedIds : s.ids;
    const actual = pick(
      selected,
      a.lines.flatMap((line) => line.ids ?? []),
    );
    check(pick(indexDeals(actual), target).length === actual.length);
  }
  if (kind === "companies") {
    check(a.identifiedCompanies === new Set(current.selected.map((d) => d.companyId).filter(Boolean)).size);
  }
  if (kind === "investors") {
    const names = new Set(a.lines.map((l) => l.name));
    const allNames = current.selected.flatMap(role);
    const counts = new Map<string, number>();
    for (const name of allNames) counts.set(name, (counts.get(name) ?? 0) + 1);
    const roles = allNames.filter((n) => !a.plan.investorView || counts.get(n)! >= 2);
    if (a.plan.investorView === "comparison") {
      check(!!previous);
      const byName = new Map<string, string[]>();
      for (const d of previous!.selected)
        for (const name of role(d)) {
          const ids = byName.get(name) ?? [];
          ids.push(d.id);
          byName.set(name, ids);
        }
      for (const line of a.lines) {
        const ids = byName.get(line.name) ?? [];
        check(
          line.priorIds?.length === ids.length &&
            line.priorIds.every((id, i) => id === ids[i]) &&
            line.amount === line.value.toLocaleString("en-US") + " vs " + ids.length.toLocaleString("en-US"),
        );
      }
    } else check(a.lines.every((l) => l.priorIds === undefined));
    check(names.size === a.lines.length && roles.length === a.lines.reduce((n, line) => n + line.value, 0));
    check(roles.every((name) => names.has(name)));
  }
  const cited = (line: Line) => {
    const quote = line.source;
    if (quote) {
      const deal = source.get(quote.id)!;
      check(
        line.ids?.includes(quote.id) &&
          validQuote(deal, quote) &&
          line.evidence === excerpt({ deal, source: quote, terms: [], score: 0 }),
      );
    }
  };
  for (const line of a.lines) {
    cited(line);
    if (!line.ids?.length) {
      check(["industries", "market", "drivers"].includes(kind));
      continue;
    }
    const records = pick(kind === "drivers" || kind === "market" ? all : selected, line.ids);
    if (["flags", "pricing", "companies", "rounds"].includes(kind)) check(records[0].company === line.name);
    switch (kind) {
      case "investors":
        check(line.value === records.length && records.every((d) => role(d).includes(line.name)));
        break;
      case "companies":
        check(
          records.every((d) => companyKey(d) === companyKey(records[0])) &&
            totalRows(records).cap === line.value,
        );
        break;
      case "drivers": {
        if (!previous) break;
        if (line.link)
          check(
            records[0].company === line.name &&
              records.every((d) => companyKey(d) === companyKey(records[0])),
          );
        else check(line.name === "Other Recorded Companies");
        const now = totalRows(records.filter((d) => selected.has(d.id)));
        const then = totalRows(records.filter((d) => !selected.has(d.id)));
        check(minus(now, then)[f.measure] === line.value);
        break;
      }
      case "rounds":
        check(records.length === 1 && line.value === records[0].size);
        break;
      case "pricing":
        check(records.length === 1 && line.value === records[0].post);
        break;
      case "flags":
        check(records.length === 1 && pricing(records[0]).mismatch && line.value === pricing(records[0]).gap);
        break;
    }
  }
  const available = indexDeals(current.eligible);
  for (const line of a.related) {
    cited(line);
    check(
      line.value === 0 &&
        line.ids?.length === 1 &&
        line.ids.every((id) => available.get(id)?.company === line.name && !all.has(id) && !removed.has(id)),
    );
  }
  return { current, previous, exclusions, source, history };
}

export type EvidenceBook = ReturnType<typeof buildBook>;
export type EvidenceSide = EvidenceBook["current"];
export function auditAnswer(data: Data, a: Answer) {
  try {
    return { valid: true, book: buildBook(data, a) } as const;
  } catch {
    return {
      valid: false,
      reason: "This result no longer agrees with the release. Run the question again before exporting.",
    } as const;
  }
}

// Reconstruct the exact source coordinates on demand. Keep aggregate cells distinct
// from deal records so that importing a download never creates synthetic deals.
export function sourceCells(data: Data, cut: Filters, byIndustry = false) {
  const { meta, cubes } = data;
  const q = query(cubes, meta, cut, byIndustry ? "leaf" : null)!;
  const c = cubes[q.cube];
  const cells = [];
  for (let i = 0; i < c.m.length; i++) {
    const m = c.m[i];
    if (m < cut.from || m > cut.to) continue;
    const leaf = c.leaf ? meta.leaves[c.leaf[i]] : null;
    if ((cut.branch && leaf?.branch !== cut.branch) || (cut.leaf && leaf?.id !== cut.leaf)) continue;
    if (cut.geo !== null && c.geo?.[i] !== cut.geo) continue;
    if (cut.stage !== null && c.stage?.[i] !== cut.stage) continue;
    if (cut.band !== null && c.band?.[i] !== cut.band) continue;
    const labels = c.dims.map(
      (dim) =>
        dim +
        "=" +
        (dim === "leaf"
          ? leaf!.id
          : meta[dim === "stage" ? "stages" : dim === "geo" ? "geos" : "bands"][c[dim]![i]].id),
    );
    cells.push({
      source: q.cube.toUpperCase(),
      index: i,
      month: meta.months[m],
      dimensions: labels.join(" · "),
      cap: c.cap[i],
      n: c.n[i],
    });
  }
  check(equal(sum(cells), q.total));
  return cells;
}

export type ExportMode = "results" | "selection" | "matches" | "cells";
export function exportEvidence(data: Data, a: Answer, mode: ExportMode) {
  const checked = auditAnswer(data, a);
  if (!checked.valid) throw Error(checked.reason);
  const { book } = checked;
  const sides = [book.current, ...(book.previous ? [book.previous] : [])];
  const meta = [
    "Release",
    "Taxonomy",
    "Coverage",
    "Market",
    "Period",
    "Comparison",
    "Retrieved",
    "Through",
    "Preliminary From",
  ];
  const values = [
    data.meta.runId,
    taxonomyVersion,
    a.coverage,
    a.scope,
    a.title,
    a.comparison,
    data.meta.pulledOn ?? "",
    data.meta.dataEnd,
    data.meta.preliminaryFrom,
  ];
  if (mode === "cells") {
    return [
      [
        "Input Window",
        "Cube",
        "Column Array Index",
        "Month",
        "Dimensions",
        "Gross USD Millions",
        "Deals",
        ...meta,
      ],
      ...sides.flatMap((side) =>
        sourceCells(data, side.cut, a.plan.kind === "industries").map((c) => [
          side.period,
          c.source,
          c.index,
          c.month,
          c.dimensions,
          c.cap,
          c.n,
          ...values,
        ]),
      ),
    ];
  }
  if (mode === "results") {
    const kind = a.plan.kind,
      measure =
        kind === "investors"
          ? "Rounds"
          : kind === "industries"
            ? "Percentage Points"
            : (kind === "market" || kind === "drivers") && a.plan.f.measure === "n"
              ? "Deals"
              : "USD Millions";
    return [
      [
        "Result",
        "Value",
        "Unit",
        "Measure",
        "Detail",
        "Evidence",
        "Deal IDs",
        ...(a.plan.investorView === "comparison" ? ["Prior Deal IDs"] : []),
        "Field",
        "Excerpt ID",
        "Start",
        "End",
        ...meta,
      ],
      ...a.lines.map((l) => [
        l.name,
        l.value,
        measure,
        a.label,
        l.detail,
        l.people
          ? l.people
              .map((p) =>
                [
                  p.name,
                  (p.founderUrl ? p.role.replace("Founder & ", "") : p.role) + ": " + p.url,
                  ...(p.founderUrl ? ["Founder: " + p.founderUrl] : []),
                  ...(p.wikipedia ? ["Biography: " + p.wikipedia.url] : []),
                  ...p.previous.map((e) => affiliationLabel(e) + " " + e.url),
                ].join(" · "),
              )
              .join(" / ")
          : (l.source?.quote ?? l.evidence ?? ""),
        l.ids?.join(" ") ?? "",
        ...(a.plan.investorView === "comparison" ? [l.priorIds?.join(" ") ?? ""] : []),
        l.source?.field ?? "",
        l.source?.id ?? "",
        l.source?.start ?? "",
        l.source?.end ?? "",
        ...values,
      ]),
    ];
  }
  return [
    [
      "Window",
      "Included in Selection",
      "Deal ID",
      "Company ID",
      "Company",
      "Date",
      "Size USD Millions",
      "Estimated",
      "Pre-Money USD Millions",
      "Post-Money USD Millions",
      "Leads",
      "Investors",
      "Reported Series",
      ...meta,
    ],
    ...sides.flatMap((side) => {
      const ids = new Set(idsOf(side.selected));
      return (mode === "selection" ? side.selected : side.matched).map((d) => [
        side.period,
        ids.has(d.id) ? "Yes" : "No",
        d.id,
        d.companyId,
        d.company,
        d.date,
        d.size,
        d.est ? "Yes" : "No",
        d.pre ?? null,
        d.post ?? null,
        d.leads ?? null,
        d.investors ?? null,
        d.series ?? null,
        ...values,
      ]);
    }),
  ];
}
