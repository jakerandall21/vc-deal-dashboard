import type { Deal } from "./types";
import type { Announcement } from "./announcements";

export interface Filing {
  name: string;
  cik: string;
  number: string;
  accession: string;
  first: string;
  sale: string;
  filed: string;
  city: string;
  amendment: boolean;
  versions: number;
  sold: number | null;
  offered: number | null;
  kind: string[];
}
export interface FilingSet {
  through: string;
  filings: Filing[];
}
export const archiveUrl = (f: Pick<Filing, "cik" | "accession">, id = f.accession) =>
  "https://www.sec.gov/Archives/edgar/data/" +
  f.cik +
  "/" +
  id.replaceAll("-", "") +
  "/" +
  id +
  "-index.html";

export function validateFilings(data: FilingSet) {
  const seen = new Set<string>(),
    families = new Set<string>();
  const id = /^\d{10}-\d{2}-\d{6}$/;
  const validAmount = (n: number | null) => n === null || (Number.isFinite(n) && n >= 0);
  if (!/^\d{4}q[1-4]$/.test(data.through) || !Array.isArray(data.filings) || !data.filings.length)
    throw Error("Invalid Form D index");
  for (const f of data.filings) {
    const family = f.cik + "/" + f.number;
    if (
      !f.name ||
      typeof f.name !== "string" ||
      !f.number ||
      !/^\d+$/.test(f.cik) ||
      !id.test(f.accession) ||
      !id.test(f.first) ||
      seen.has(f.accession) ||
      families.has(family) ||
      !Array.isArray(f.kind) ||
      !Number.isInteger(f.versions) ||
      f.versions < 1 ||
      !(Date.parse(f.sale) <= Date.parse(f.filed)) ||
      !validAmount(f.sold) ||
      !validAmount(f.offered)
    )
      throw Error("Invalid Form D record");
    seen.add(f.accession);
    families.add(family);
  }
  return data;
}
const day = 86400000;
export const clean = (x: string) =>
  x
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
export const nameKey = (x: string) =>
  clean(x.replace(/(?:[\s,]+(?:incorporated|inc|corporation|corp|llc|limited|ltd)\.?)$/i, ""));
export function closeAmount(value: number | null, base: number | null) {
  return (
    value !== null &&
    base !== null &&
    base > 0 &&
    value > 0 &&
    Math.abs(value - base) <= Math.max(0.01, base * 0.01)
  );
}
export function pricing(d: Deal) {
  const pre = d.pre,
    post = d.post;
  const implied = pre && pre > 0 && post && post > 0 ? post - pre : null;
  const gap = implied === null ? null : implied - d.size;
  const threshold = Math.max(1, d.size * 0.05);
  const mismatch = gap !== null && Math.abs(gap) > threshold + 1e-9;
  const group: PriceGroup =
    implied === null
      ? "missing"
      : !mismatch
        ? "within"
        : implied <= 0
          ? "nonpositive"
          : implied < d.size
            ? "short"
            : "excess";
  return { gap, implied, mismatch, group, threshold, below: !!post && post > 0 && post < d.size };
}

export interface FilingLink {
  filing: Filing;
  days: number;
  city: boolean;
  sold: boolean;
  offered: boolean;
  delta: boolean;
  variant: boolean;
}

// Use full history on both sides. Withhold competing matches, even when a filter
// would remove one of them. A single SEC file can never support multiple rounds.
export function filingLinks(history: Deal[], publicRecords: Filing[]) {
  const result = new Map<string, FilingLink>();
  const roots = new Map<string, Deal[]>();
  // For common legal extensions require BOTH same city and amount.
  const root = (x: string) =>
    nameKey(x.replace(/\s*\([^()]*\)\s*$/, "")).replace(
      /(technologies|technology|systems|holdings|labs|global|health|incorporated)$/,
      "",
    );
  const groups = new Map<string, Deal[]>(),
    candidates = new Map<string, FilingLink[]>();
  for (const d of history) {
    const key = nameKey(d.company ?? "");
    if (key.length < 3) continue;
    const base = root(d.company ?? "");
    if (base.length >= 4) {
      if (!roots.has(base)) roots.set(base, []);
      roots.get(base)!.push(d);
    }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(d);
  }
  for (const f of publicRecords) {
    const exact = groups.get(nameKey(f.name));
    const group = exact ?? roots.get(root(f.name));
    const variant = !exact;
    if (!group?.[0].companyId || group.some((d) => d.companyId !== group[0].companyId)) continue;
    const possible = group.flatMap((d) => {
      const days = (Date.parse(f.sale) - Date.parse(d.date)) / day;
      if (!(Math.abs(days) <= 90)) return [];
      const city = !!d.city && clean(d.city).length >= 3 && clean(d.city) === clean(f.city);
      const sold = closeAmount(f.sold, d.size),
        offered = closeAmount(f.offered, d.size);
      const delta = f.kind.includes("Equity") && closeAmount(f.sold, pricing(d).implied);
      if (variant && (!city || !(sold || offered || delta) || Math.abs(days) > 30)) return [];
      // A city alone is weak corroboration, so tighten that window to two weeks.
      if (!(sold || offered || delta || (city && Math.abs(days) <= 14))) return [];
      if (Math.abs(days) > 45 && (!city || !(sold || offered))) return [];
      return [{ id: d.id, link: { filing: f, days, city, sold, offered, delta, variant } }];
    });
    if (possible.length !== 1) continue;
    const { id, link } = possible[0];
    if (!candidates.has(id)) candidates.set(id, []);
    candidates.get(id)!.push(link);
  }
  for (const [id, list] of candidates) if (list.length === 1) result.set(id, list[0]);
  return result;
}

export const priceGroups = {
  short: "Increase Below Size",
  excess: "Increase Above Size",
  nonpositive: "Flat or Lower Post",
  within: "Within Tolerance",
  missing: "Pair Unavailable",
};
export type PriceGroup = keyof typeof priceGroups;
const clues = [
  ["Debt", /\b(?:debt|credit facilit(?:y|ies)|credit line|line of credit|loans?|borrowing)\b/i],
  [
    "Secondary",
    /\b(?:secondary (?:shares?|sales?|transactions?|portion|component|purchase|offering|liquidity)|tender offer|employee (?:tender|liquidity)|share (?:sale|buyback)|existing shares|secondary market)\b/i,
  ],
  [
    "Tranche",
    /\b(?:tranches?|instal+ments?|first clos(?:e|ing)|final clos(?:e|ing)|extension (?:round|of)|series [a-z] extension|additional clos(?:e|ing)|milestone[- ]based)\b/i,
  ],
  [
    "Convertible",
    /\b(?:convertible (?:notes?|debt|loans?|securities)|simple agreement for future equity|SAFE notes?)\b/i,
  ],
  [
    "Commitment",
    /\b(?:commitments?|committed capital|conditional funding|subject to (?:conditions|closing))\b/i,
  ],
] as const;

export function financingContext(d: Deal, announcements: Announcement[], link?: FilingLink) {
  const price = pricing(d);
  const mentions = clues.flatMap(([label, regex]) => {
    const hit = regex.exec(d.synopsis ?? "");
    if (!hit) return [];
    return [{ label, term: hit[0] }];
  });
  const cues = new Set<string>(mentions.map((x) => x.label));
  for (const a of announcements)
    for (const [label, regex] of clues) if (regex.test(a.label + " " + a.note)) cues.add(label);
  if (link?.filing.kind.includes("Debt")) cues.add("Debt");
  // Retain only explicit dollar components. A number that happens to fit a
  // residual is a lead for review, never an inferred correction or allocation.
  const components = Array.from(
    (d.synopsis ?? "").matchAll(
      /(?<![\p{L}\d])(?:US)?\$([\d,]+(?:\.\d+)?)\s*(billion|million|bn|m|b)\s+(?:(?:was |were )?(?:(?:raised |provided |secured |issued )?(?:of|in|as|worth of|through|via) )?(?:the form of )?(?:an? )?)(?:(?:venture|primary|senior|secured|subordinated|convertible|new|additional|preferred) ){0,3}(debt|equity|credit facility|loan|secondary (?:shares|sale|transaction|component))\b/giu,
    ),
    (m) => {
      const amount = Number(m[1].replaceAll(",", "")) * (/^b/i.test(m[2]) ? 1000 : 1);
      const equity = m[3].toLowerCase() === "equity";
      return {
        text: m[0],
        equity,
        amount,
        fits:
          price.mismatch &&
          price.group === "short" &&
          closeAmount(amount, equity ? price.implied : -(price.gap ?? 0)),
      };
    },
  ).filter((c) => Number.isFinite(c.amount) && c.amount > 0);
  // A mixed-security Form D reports total sold, not an equity allocation.
  const equityOnly = link?.filing.kind.length === 1 && link.filing.kind[0] === "Equity";
  const bridge =
    price.group === "short" &&
    ((equityOnly && !!link?.delta && !link.sold) || components.some((c) => c.fits));
  const fitting = components.filter((c) => c.fits);
  const other = fitting.find((c) => !c.equity);
  const equity = fitting.find((c) => c.equity);
  const split =
    other && equity && closeAmount(equity.amount + other.amount, d.size)
      ? { equity: equity.amount, other: other.amount, total: equity.amount + other.amount }
      : null;
  // Keep weaker numeric coincidences separate. The number may instead
  // describe a prior close, cumulative funding, or another instrument.
  const echoes =
    price.group === "short" && !bridge
      ? Array.from(
          (d.synopsis ?? "").matchAll(
            /(?<![\p{L}\d])(?:US)?\$([\d,]+(?:\.\d+)?)\s*(billion|million|bn|m|b)\b/giu,
          ),
          (m) => {
            const amount = Number(m[1].replaceAll(",", "")) * (/^b/i.test(m[2]) ? 1000 : 1);
            return { text: m[0], amount };
          },
        ).filter((c) => closeAmount(c.amount, price.implied) || closeAmount(c.amount, -(price.gap ?? 0)))
      : [];
  const level = bridge
    ? "amount"
    : echoes.length
      ? "numeric"
      : cues.size
        ? "language"
        : link || announcements.length
          ? "source"
          : "none";
  const notes: string[] = [];
  if (price.group === "nonpositive")
    notes.push("Check valuation dates and share classes. Post-money does not exceed pre-money.");
  if (price.below) notes.push("Post-money is below the recorded round. Check the valuation basis and units.");
  if (bridge)
    notes.push(
      "An amount fits the increase or shortfall within 1% or $10,000, whichever is larger. Verify scope and closing date before attributing the difference.",
    );
  if (echoes.length)
    notes.push("The synopsis contains a similar number. Check its purpose and currency before using it.");
  if (price.group === "short" && !bridge)
    notes.push(
      cues.has("Debt") || cues.has("Secondary")
        ? "Separate primary equity from any debt or secondary proceeds."
        : "Check the primary proceeds and which closings the valuations cover.",
    );
  if (price.group === "excess")
    notes.push("Check for a cumulative close, conversion or change in the valuation date.");
  if (price.group === "missing") notes.push("A positive pre- and post-money pair is required.");
  if (d.est) notes.push("Round size is estimated.");
  return {
    price,
    link,
    mentions,
    cues: [...cues],
    components,
    split,
    echoes,
    level: level as EvidenceLevel,
    bridge,
    notes,
  };
}

export const evidenceLevels = {
  amount: "Amount Lead",
  numeric: "Number Only",
  language: "Term Clue",
  source: "Public Source Only",
  none: "No Lead",
};
export type EvidenceLevel = keyof typeof evidenceLevels;
