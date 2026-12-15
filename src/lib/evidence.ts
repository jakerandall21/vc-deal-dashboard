import { announcements, type Announcement } from "./announcements";
import { segmentEvidence, software, tags, themes } from "./classification";
import { equal, minus, sum, totalRows, type Ledger } from "./ledger";
import { participants, parties } from "./research";
import { bySize } from "./surface";
import type { Deal, Meta } from "./types";

const day = 86400000;
const normalize = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
const aliases = new Map([["anysphere", "cursor"]]);
const us = new Set(["us", "usa", "united states", "united states of america"]);

// Match against the full snapshot before filtering. Neither a shared brand name
// nor two nearby financings can become unambiguous by changing a filter.
export function issuerLinks(history: Deal[], sources: readonly Announcement[] = announcements) {
  const byName = new Map<string, Deal[]>();
  for (const d of history) {
    const name = normalize(d.company ?? "");
    const key = aliases.get(name) ?? name;
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key)!.push(d);
  }
  const links = new Map<string, Announcement[]>();
  for (const source of sources) {
    const rows = byName.get(normalize(source.issuer));
    if (!rows || !rows[0].companyId || rows.some((d) => d.companyId !== rows[0].companyId)) continue;
    const nearby = rows.filter((d) => Math.abs(Date.parse(source.date) - Date.parse(d.date)) <= 45 * day);
    if (nearby.length !== 1) continue;
    const d = nearby[0];
    if (!us.has(normalize(d.country ?? ""))) continue;
    if (!links.has(d.id)) links.set(d.id, []);
    links.get(d.id)!.push(source);
  }
  return links;
}

export function pricing(d: Deal) {
  const pre = d.pre,
    post = d.post;
  const gap = pre && pre > 0 && post && post > 0 ? post - pre - d.size : null;
  const mismatch = gap !== null && Math.abs(gap) > Math.max(1, d.size * 0.05) + 1e-9;
  return { gap, mismatch, below: !!post && post > 0 && post < d.size };
}

export const queues = {
  all: "All Records",
  sources: "Issuer Sources",
  mismatch: "Valuation Gap",
  below: "Post Below Round Size",
  estimated: "Estimated Size",
  lead: "Lead Missing",
  software: "Software Review",
  ai: "AI in Description Only",
  duplicate: "Same-Day Rounds",
  repeat: "Repeat Financing",
};
export type Queue = keyof typeof queues;

export function indexHistory(history: Deal[]) {
  const links = issuerLinks(history);
  const prior = new Map<string, { date: string | null; sameDay: boolean; returning: string[] }>();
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
  return { links, prior };
}
export function investigate(d: Deal, meta: Meta, index: ReturnType<typeof indexHistory>) {
  const prior = index.prior.get(d.id);
  const sources = index.links.get(d.id) ?? [];
  const price = pricing(d);
  const seg = software(meta, meta.leaves[d.leaf].id) ? segmentEvidence(d) : null;
  const ai = themes.find((t) => t.id === "ai");
  const flags: Record<Queue, boolean> = {
    all: true,
    sources: !!sources.length,
    mismatch: price.mismatch,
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
  };
  return { d, flags, sources, price, prior };
}

export function evidenceBook(l: Ledger, meta: Meta, index: ReturnType<typeof indexHistory>) {
  const items = [...l.rows].sort(bySize).map((d) => investigate(d, meta, index));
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
    equal(sum([reported, amounts.estimated]), l.recorded) &&
    remainder.n >= 0 &&
    remainder.cap >= -1e-9 &&
    equal(sum([reported, amounts.estimated, l.stageGap, remainder]), l.cur.total);
  return { items, amounts, reported, pairs, remainder, valid };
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
