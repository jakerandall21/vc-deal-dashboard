import reference from "./contextData.json";
import type { Deal } from "./types";
import { clean, nameKey } from "./financing";
import { parties } from "./research";
import { equal, sum, totalRows, zero, type Ledger } from "./ledger";

type Point = { day: string; two: number; ten: number; funds?: number; registrations?: number };
export const sources = reference;
const series: Record<string, Point> = reference.series;
export const secEnd =
  reference.through.slice(0, 4) + "-" + String(Number(reference.through.at(-1)) * 3).padStart(2, "0");
export function market(month: string) {
  const prior = new Date(Date.parse(month + "-01") - 86400000).toISOString().slice(0, 7);
  const point = series[month],
    rates = series[prior];
  return {
    month,
    funds: point?.funds ?? null,
    registrations: point?.registrations ?? null,
    rates: rates
      ? { date: rates.day, two: rates.two / 100, ten: rates.ten / 100, spread: rates.ten - rates.two }
      : null,
  };
}
export function monthly(l: Ledger, months: string[], from: number, to: number) {
  return months.slice(from, to + 1).map((m, i) => ({ ...market(m), vc: l.cur.byKey.get(i + from) ?? zero }));
}
type Identity = [cik: string, name: string, city: string, day: string, accession: string];
type Registration = [day: string, form: "S-1" | "F-1", accession: string];
export type Registry = {
  version: number;
  through: string;
  records: Identity[];
  registrations: Record<string, Registration>;
};
export type Candidate = {
  cik: string;
  name: string;
  city: string;
  day: string;
  accession: string;
  registration?: Registration;
};
const key = (company: string, city: string | null) => {
  const n = nameKey(company ?? ""),
    c = clean(city ?? "");
  return n.length >= 4 &&
    c.length >= 3 &&
    !["unknown", "undisclosed", "none"].includes(n) &&
    !["unknown", "undisclosed", "none"].includes(c)
    ? n + "/" + c
    : null;
};
const acc = /^\d{10}-\d{2}-\d{6}$/;
function validDate(day: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    day >= "2019-01-01" &&
    day.slice(0, 7) <= secEnd &&
    new Date(day).toISOString().startsWith(day)
  );
}
export function registryIndex(input: Registry, strict = true) {
  if (input.version !== 1 || input.through !== reference.through || !input.records.length)
    throw Error("Issuer release mismatch");
  const map = new Map<string, Candidate | null>(),
    ids = new Set<string>(),
    seen = new Set<string>();
  for (const [cik, name, city, day, accession] of input.records) {
    if (
      !/^\d+$/.test(cik) ||
      !name ||
      !city ||
      !acc.test(accession) ||
      seen.has(accession) ||
      !validDate(day)
    )
      throw Error("Invalid SEC identity");
    ids.add(cik);
    seen.add(accession);
    const k = key(name, city);
    if (!k) continue;
    const old = map.get(k);
    if (old === null || (old && old.cik !== cik)) map.set(k, null);
    else if (!old || day < old.day)
      map.set(k, { cik, name, city, day, accession, registration: input.registrations[cik] });
  }
  for (const [cik, [day, form, id]] of Object.entries(input.registrations)) {
    if (!ids.has(cik) || !validDate(day) || !["S-1", "F-1"].includes(form) || !acc.test(id))
      throw Error("Invalid SEC registration");
  }
  if (strict && (ids.size !== reference.issuers || seen.size !== reference.keys))
    throw Error("Incomplete SEC registry");
  return map;
}
type RegistryIndex = ReturnType<typeof registryIndex>;
function add(m: Map<string, Set<string>>, key: string, id: string) {
  if (!m.has(key)) m.set(key, new Set());
  m.get(key)!.add(id);
}
function hostName(value: string | null) {
  if (!value) return null;
  try {
    const u = new URL(value.includes("://") ? value : "https://" + value);
    const host = u.hostname
      .toLowerCase()
      .replace(/^www\./, "")
      .replace(/\.$/, "");
    return /^https?:$/.test(u.protocol) &&
      !u.username &&
      !u.password &&
      /^[a-z\d-]+(\.[a-z\d-]+)*\.[a-z]{2,}$/.test(host)
      ? host
      : null;
  } catch {
    return null;
  }
}
export const fields = {
  issuer: [
    "SEC Issuer Candidate",
    "Exact normalized company and city on an original non-pooled Form D of any size. One Company ID per CIK in both directions. A candidate can use evidence filed later.",
  ],
  registration: [
    "S-1 or F-1 on File",
    "Recorded rounds with a candidate SEC issuer and an S-1 or F-1 under the same CIK. The first registration in the archive can precede or follow the round. This does not establish an IPO.",
  ],
  valuation: [
    "Valuation Pair",
    "Both pre-money and post-money values are positive. Coverage measures availability, not arithmetic agreement.",
  ],
  lead: ["Named Lead", "At least one reported lead or sole investor after excluding placeholders."],
  roster: [
    "Investor List Below Caps",
    "At least one name with fewer than 12 leads and fewer than 40 participants in the source fields. Hitting a cap is a review cue. Shorter lists can also omit names.",
  ],
  tags: [
    "Structured Descriptors",
    "At least one vertical, emerging space or keyword. Free-text descriptions are excluded.",
  ],
  domain: [
    "Distinct Website Host",
    "A usable website host associated with one Company ID in the full release. Shared domains remain unresolved. No live lookup.",
  ],
  prior: [
    "Prior Recorded Round",
    "An earlier $100M+ round with the same Company ID since 2019. Earlier dates only. Smaller financings are outside this history.",
  ],
  rates: [
    "Prior Yield Curve",
    "2-year and 10-year Treasury yields on the final observation of the previous calendar month. No carry-forward across gaps.",
  ],
};
export type Field = keyof typeof fields;
export const fieldKeys = Object.keys(fields) as Field[];
export function enrich(history: Deal[], registry?: RegistryIndex) {
  const owners = new Map<string, Set<string>>(),
    targets = new Map<string, Set<string>>(),
    hosts = new Map<string, Set<string>>(),
    dates = new Map<string, Set<string>>();
  const raw = history.map((d) => {
    const k = key(d.company, d.city),
      host = hostName(d.website),
      hit = k ? registry?.get(k) : undefined;
    const id = d.companyId || "missing/" + d.id;
    if (host) add(hosts, host, id);
    if (hit) {
      add(owners, hit.cik, id);
      add(targets, id, hit.cik);
    }
    if (d.companyId) add(dates, id, d.date);
    return { d, k, host, hit };
  });
  const prior = new Map<string, string>();
  for (const [id, set] of dates) {
    const sorted = [...set].sort();
    for (let i = 1; i < sorted.length; i++) prior.set(id + "/" + sorted[i], sorted[i - 1]);
  }
  const result = new Map<string, ReturnType<typeof describe>>();
  function describe({ d, k, host, hit }: (typeof raw)[number]) {
    const issuer = !registry
      ? "Unavailable"
      : !d.companyId
        ? "No Company ID"
        : !k
          ? "Missing or Short Key"
          : hit === undefined
            ? "No Match"
            : !hit || owners.get(hit.cik)?.size !== 1 || targets.get(d.companyId)?.size !== 1
              ? "Ambiguous"
              : "Candidate";
    const candidate = issuer === "Candidate" ? (hit ?? null) : null;
    const previous = prior.get(d.companyId + "/" + d.date) ?? null;
    const rates = market(d.date.slice(0, 7)).rates;
    const leads = parties(d.leads).length,
      participants = parties(d.investors).length;
    const capped = leads >= 12 || participants >= 40;
    const flags: Record<Field, boolean | null> = {
      issuer: registry ? !!candidate : null,
      registration: registry ? !!candidate?.registration : null,
      valuation: (d.pre ?? 0) > 0 && (d.post ?? 0) > 0,
      lead: leads > 0,
      roster: leads + participants > 0 && !capped,
      tags: [d.keywords, d.spaces, d.verticals].some(
        (x) => !!x?.trim() && !/^(?:n\/a|unknown|none|undisclosed|-)$/i.test(x.trim()),
      ),
      domain: !!host && !!d.companyId && hosts.get(host)?.size === 1,
      prior: !!previous,
      rates: !!rates,
    };
    return { issuer, candidate, host, flags, previous, rates, capped };
  }
  for (const row of raw) result.set(row.d.id, describe(row));
  return result;
}
export function coverage(l: Ledger, index: ReturnType<typeof enrich>) {
  const rows = l.rows.map((d) => {
    const detail = index.get(d.id);
    if (!detail) throw Error("Missing enrichment row");
    return { d, ...detail };
  });
  const stats = fieldKeys.map((field) => {
    const split = (value: boolean | null) =>
      totalRows(rows.filter((r) => r.flags[field] === value).map((r) => r.d));
    const present = split(true),
      missing = split(false),
      unavailable = split(null);
    return {
      field,
      present,
      missing,
      unavailable,
      valid: equal(sum([present, missing, unavailable]), l.recorded),
    };
  });
  return {
    stats,
    rows,
    valid: stats.every((s) => s.valid) && new Set(rows.map((r) => r.d.id)).size === l.recorded.n,
  };
}

export function coverageGroups(
  book: ReturnType<typeof coverage>,
  field: Field,
  axis: "year" | "leaf" | "month",
) {
  const groups = new Map<string, typeof book.rows>();
  for (const r of book.rows) {
    const key = axis === "leaf" ? String(r.d.leaf) : r.d.date.slice(0, axis === "year" ? 4 : 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  const parts = [...groups].map(([key, rows]) => {
    const split = (flag: boolean | null) =>
      totalRows(rows.filter((x) => x.flags[field] === flag).map((x) => x.d));
    return {
      key,
      total: totalRows(rows.map((x) => x.d)),
      covered: split(true),
      outside: split(false),
      unavailable: split(null),
    };
  });
  const expected = book.stats.find((x) => x.field === field)!;
  const valid =
    parts.every((x) => equal(sum([x.covered, x.outside, x.unavailable]), x.total)) &&
    equal(sum(parts.map((x) => x.covered)), expected.present) &&
    equal(sum(parts.map((x) => x.outside)), expected.missing) &&
    equal(sum(parts.map((x) => x.unavailable)), expected.unavailable);
  return { valid, parts };
}
