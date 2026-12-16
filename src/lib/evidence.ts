import { filingLinks, financingContext, type Filing, priceGroups, evidenceLevels } from "./financing";
export { pricing } from "./financing";
import { announcements, type Announcement } from "./announcements";
import { segmentEvidence, software, tags, themes } from "./classification";
import { equal, minus, sum, totalRows, type Ledger } from "./ledger";
import { participants, parties } from "./research";
import { bySize } from "./surface";
import type { Deal, Meta } from "./types";

const day = 86400000;
const normalize = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
const aliases = new Map([
  ["anysphere", "cursor"],
  ["sambanova", "sambanova systems"],
  ["cerebras", "cerebras systems"],
  ["crusoe energy systems", "crusoe"],
  ["crusoe energy", "crusoe"],
  ["harvey ai", "harvey"],
]);
const us = new Set(["us", "usa", "united states", "united states of america"]);

// Match against the full snapshot before filtering. Neither a shared brand name
// nor two nearby financings can become unambiguous by changing a filter.
export function issuerLinks(history: Deal[], sources: readonly Announcement[] = announcements) {
  const byName = new Map<string, Deal[]>();
  for (const d of history) {
    // Exchange tickers appended after a listing do not change the issuer.
    // Keep other parentheticals and the full-history identity guard.
    const name = normalize((d.company ?? "").replace(/\s+\((?:NAS|NYSE|NASDAQ):\s*[A-Z0-9.-]+\)$/i, ""));
    const key = aliases.get(name) ?? name;
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key)!.push(d);
  }
  const links = new Map<string, Announcement[]>();
  for (const source of sources) {
    const rows = byName.get(normalize(source.issuer));
    if (!rows || !rows[0].companyId || rows.some((d) => d.companyId !== rows[0].companyId)) continue;
    const nearby = rows.filter((d) => Math.abs(Date.parse(source.date) - Date.parse(d.date)) <= 45 * day);
    const sameAmount = nearby.filter(
      (d) =>
        !source.component && !source.currency && !source.qualifier && Math.abs(d.size - source.amount) < 0.01,
    );
    const d = nearby.length === 1 ? nearby[0] : sameAmount.length === 1 ? sameAmount[0] : null;
    if (!d) continue;
    const country = normalize(d.country ?? "");
    if (source.countries ? !source.countries.some((c) => normalize(c) === country) : !us.has(country))
      continue;
    if (!links.has(d.id)) links.set(d.id, []);
    links.get(d.id)!.push(source);
  }
  return links;
}

export const queues = {
  all: "All Records",
  largest: "Largest 50",
  sources: "Issuer Sources",
  filing: "SEC Form D",
  public: "Public Evidence",
  bridge: "Amount Leads",
  structure: "Financing Terms",
  short: "Increase Below Size",
  excess: "Increase Above Size",
  nonpositive: "Flat or Lower Post",
  mismatch: "Valuation Gap",
  unpaired: "Valuation Pair Missing",
  noInvestor: "Investor Names Missing",
  unmapped: "Stage Unmapped",
  below: "Post Below Round Size",
  estimated: "Estimated Size",
  lead: "Lead Missing",
  software: "Software Review",
  ai: "AI in Description Only",
  duplicate: "Same-Day Rounds",
  repeat: "Repeat Financing",
  higher: "Higher Pre-Money",
  lower: "Lower Pre-Money",
  flat: "Unchanged Pre-Money",
  repriced: "Valuation Comparisons",
};
export type Queue = keyof typeof queues;

export function indexHistory(history: Deal[], filings: Filing[] = []) {
  const links = issuerLinks(history);
  const prior = new Map<string, { date: string | null; sameDay: boolean; returning: string[] }>();
  // Never skip over an unpriced intervening round or pick between same-day IDs.
  const comparisons = new Map<string, { post: number; pre: number; date: string; multiple: number }>();
  const companies = new Map<string, Deal[]>();
  for (const d of history) {
    if (!d.companyId) continue;
    if (!companies.has(d.companyId)) companies.set(d.companyId, []);
    companies.get(d.companyId)!.push(d);
  }
  for (const rounds of companies.values()) {
    rounds.sort((a, b) => a.date.localeCompare(b.date));
    const seen = new Set<string>();
    for (let i = 0; i < rounds.length; ) {
      let end = i + 1;
      while (end < rounds.length && rounds[end].date === rounds[i].date) end++;
      for (const d of rounds.slice(i, end)) {
        const last = rounds[i - 1];
        if (
          end === i + 1 &&
          last?.post &&
          last.post > 0 &&
          d.pre &&
          d.pre > 0 &&
          last.date !== rounds[i - 2]?.date
        )
          comparisons.set(d.id, {
            post: last.post,
            pre: d.pre,
            date: last.date,
            multiple: d.pre / last.post,
          });
        prior.set(d.id, {
          date: rounds[i - 1]?.date ?? null,
          sameDay: end - i > 1,
          returning: participants(d).filter((name) => seen.has(name)),
        });
      }
      for (const d of rounds.slice(i, end)) for (const name of participants(d)) seen.add(name);
      i = end;
    }
  }
  return { links, prior, comparisons, sec: filingLinks(history, filings) };
}
export function investigate(d: Deal, meta: Meta, index: ReturnType<typeof indexHistory>, rank?: number) {
  const prior = index.prior.get(d.id);
  const comparison = index.comparisons.get(d.id);
  const sources = index.links.get(d.id) ?? [];
  const context = financingContext(d, sources, index.sec.get(d.id));
  const price = context.price;
  const seg = software(meta, meta.leaves[d.leaf].id) ? segmentEvidence(d) : null;
  const ai = themes.find((t) => t.id === "ai");
  const flags: Record<Queue, boolean> = {
    all: true,
    largest: rank !== undefined && rank <= 50,
    sources: !!sources.length,
    filing: !!context.link,
    public: !!sources.length || !!context.link,
    bridge: context.bridge,
    structure: !!context.cues.length,
    short: price.group === "short",
    excess: price.group === "excess",
    nonpositive: price.group === "nonpositive",
    mismatch: price.mismatch,
    unpaired: price.group === "missing",
    noInvestor: !participants(d).length,
    unmapped: d.stage === null,
    below: price.below,
    estimated: !!d.est,
    lead: !parties(d.leads).length,
    software:
      !!seg &&
      !d.reviewedSegment &&
      (seg.strength === "Mixed" || seg.decision.id === "review" || seg.previous !== seg.decision.id),
    ai: !!ai && ai.test.test((d.desc ?? "").toLowerCase()) && !tags(d).some((t) => t.id === ai.id),
    duplicate: !!prior?.sameDay,
    repeat: !!prior?.date,
    repriced: !!comparison,
    higher: !!comparison && comparison.pre > comparison.post,
    lower: !!comparison && comparison.pre < comparison.post,
    flat: !!comparison && comparison.pre === comparison.post,
  };
  return { d, flags, sources, price, prior, context, rank, comparison };
}

export function evidenceBook(l: Ledger, meta: Meta, index: ReturnType<typeof indexHistory>) {
  const ranked =
    !!l.eligible && equal(l.recorded, l.eligible) && !l.stageGap.n && !l.issues.length && !l.below;
  const items = [...l.rows]
    .sort(bySize)
    .map((d, i) => investigate(d, meta, index, ranked ? i + 1 : undefined));
  const pricingGroups = Object.keys(priceGroups).map((key) =>
    totalRows(items.filter((x) => x.price.group === key).map((x) => x.d)),
  );
  const amounts = Object.fromEntries(
    (Object.keys(queues) as Queue[]).map((k) => [
      k,
      totalRows(items.filter((row) => row.flags[k]).map((row) => row.d)),
    ]),
  ) as Record<Queue, ReturnType<typeof totalRows>>;
  const pairs = totalRows(items.filter((row) => row.price.gap !== null).map((row) => row.d));
  const reported = totalRows(items.filter((row) => !row.flags.estimated).map((row) => row.d));
  const remainder = l.low ?? minus(l.cur.total, sum([l.recorded, l.stageGap]));
  const valid =
    !l.issues.length &&
    equal(amounts.all, l.recorded) &&
    equal(sum(pricingGroups), l.recorded) &&
    equal(
      sum(
        Object.keys(evidenceLevels).map((k) =>
          totalRows(items.filter((x) => x.flags.mismatch && x.context.level === k).map((x) => x.d)),
        ),
      ),
      amounts.mismatch,
    ) &&
    equal(sum([amounts.unpaired, pairs]), l.recorded) &&
    equal(sum([amounts.higher, amounts.lower, amounts.flat]), amounts.repriced) &&
    equal(
      sum([
        amounts.repriced,
        totalRows(items.filter((x) => x.flags.repeat && !x.comparison).map((x) => x.d)),
      ]),
      amounts.repeat,
    ) &&
    equal(sum([amounts.short, amounts.excess, amounts.nonpositive]), amounts.mismatch) &&
    equal(
      sum([amounts.public, totalRows(items.filter((x) => !x.flags.public).map((x) => x.d))]),
      l.recorded,
    ) &&
    equal(sum([reported, amounts.estimated]), l.recorded) &&
    remainder.n >= 0 &&
    remainder.cap >= -1e-9 &&
    equal(sum([reported, amounts.estimated, l.stageGap, remainder]), l.cur.total);
  return { items, amounts, reported, pairs, remainder, valid, ranked };
}

// Local sensitivity differs from the existing worldwide exclusion control.
// A month-stage cut without a size control cannot support an exact ranking.
export function sensitivity(l: Ledger, count: number) {
  if (!l.eligible || l.below || l.stageGap.n || l.issues.length || !equal(l.recorded, l.eligible))
    return null;
  const rounds = [...l.rows].sort(bySize).slice(0, count);
  const removed = totalRows(rounds);
  return { rounds, removed, selected: minus(l.cur.total, removed), global: minus(l.global, removed) };
}
