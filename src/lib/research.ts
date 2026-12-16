import { equal, sum, totalRows } from "./ledger";
import type { Agg } from "./query";
import { bySize, type Movement } from "./surface";
import type { Deal, Filters, Meta } from "./types";

export function benchmark(value: number, prior: number[]) {
  if (!prior.length) return null;
  const sorted = [...prior].sort((a, b) => a - b),
    n = sorted.length;
  const middle = Math.floor(n / 2);
  return {
    median: n % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    low: sorted[0],
    high: sorted[n - 1],
    percentile:
      (100 * (sorted.filter((x) => x < value).length + sorted.filter((x) => x === value).length / 2)) / n,
  };
}

export function bridge(items: Movement[], start: Agg, end: Agg, measure: keyof Agg) {
  let running = start;
  const steps = [...items]
    .sort((a, b) => b.delta[measure] - a.delta[measure])
    .map((item) => {
      const from = running;
      running = sum([running, item.delta]);
      return { item, from: from[measure], to: running[measure] };
    });
  if (!equal(running, end)) throw Error("Attribution does not reconcile");
  return steps;
}

export function parties(raw: string | null) {
  // Prefer explicit separators when present. Preserve corporate suffixes.
  if (!raw) return [];
  const sep = /[;|\n]/.test(raw) ? /[;|\n]/ : /,\s+(?!(?:Inc|Corp|LLC|L\.?P|LLP|Ltd|L\.?L\.?C|Co)\b)/i;
  return [
    ...new Set(
      raw
        .split(sep)
        .map((x) => x.trim())
        .filter((x) => x && !/^(?:n\/a|unknown|undisclosed|-|none)$/i.test(x)),
    ),
  ];
}
export const participants = (d: Deal) => [...new Set([...parties(d.leads), ...parties(d.investors)])];
export function investorIndex(rows: Deal[]) {
  const map = new Map<string, { name: string; rounds: Deal[]; leads: Deal[] }>();
  for (const d of rows) {
    const leads = parties(d.leads);
    for (const name of participants(d)) {
      const entry = map.get(name) ?? { name, rounds: [], leads: [] };
      entry.rounds.push(d);
      if (leads.includes(name)) entry.leads.push(d);
      map.set(name, entry);
    }
  }
  return map;
}
export function buckets(rows: Deal[], key: (d: Deal) => string) {
  const groups = new Map<string, Deal[]>();
  for (const d of rows) {
    const name = key(d);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(d);
  }
  return [...groups]
    .map(([name, ds]) => ({ name, ...totalRows(ds) }))
    .sort((a, b) => b.n - a.n || b.cap - a.cap);
}
export const companyKey = (d: Deal) => (d.companyId ? "company/" + d.companyId : "deal/" + d.id);
export function companies(rows: Deal[]) {
  const groups = new Map<string, Deal[]>();
  for (const d of rows) {
    const id = companyKey(d);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(d);
  }
  return [...groups]
    .map(([id, ds]) => {
      ds.sort((a, b) => b.date.localeCompare(a.date) || bySize(a, b));
      return {
        id,
        latest: ds[0],
        rounds: ds,
        total: totalRows(ds),
        investors: [...new Set(ds.flatMap(participants))],
      };
    })
    .sort((a, b) => b.total.cap - a.total.cap);
}

export type SavedView = { name: string; query: string; months: number; lag: number | null };
export function saveView(name: string, query: string, meta: Meta, f: Filters, rolling: boolean): SavedView {
  const params = new URLSearchParams(query);
  params.set("from", meta.months[f.from]);
  params.set("to", meta.months[f.to]);
  if (rolling)
    for (const key of ["deal", "origin", "round", "page", "end", "driver", "expand", "asof"])
      params.delete(key);
  else if (meta.runId) params.set("asof", meta.runId);
  return {
    name,
    query: params.toString(),
    months: rolling ? f.to - f.from + 1 : 0,
    lag: f.compareFrom === undefined ? null : f.from - f.compareFrom,
  };
}
export function viewPath(view: SavedView, meta: Meta) {
  const params = new URLSearchParams(view.query);
  if (view.months) {
    const start = meta.months.length - view.months;
    if (start < 0 || (view.lag !== null && start < view.lag)) return null;
    params.set("from", meta.months[start]);
    params.set("to", meta.months.at(-1)!);
    if (view.lag !== null) params.set("compare", meta.months[start - view.lag]);
  }
  return "/?" + params.toString();
}
