import type { Deal } from "./types";
import { companyKey, participants } from "./research";
import { AskError } from "./askPeriod";

export const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const stop = new Set(
  "a an about across all also and any are as at be been being by can co companies company corp data designed developer development do does enables for from has have in inc including into is it its limited llc ltd of on or other our platform provider services solution solutions that the their these they this through to using was which who with".split(
    " ",
  ),
);
const concepts: Record<string, string> = {
  insurtech: "insurance",
  insurer: "insurance",
  insurers: "insurance",
  insurance: "insurance",
  policies: "policy",
  payments: "payment",
  fintech: "fintech",
  financial: "finance",
  banking: "bank",
  banks: "bank",
  cybersecurity: "cyber",
  infosec: "cyber",
  attacks: "attack",
  security: "security",
  b2b: "enterprise",
  enterprise: "enterprise",
  mlops: "mlops",
  gpus: "gpu",
  llms: "llm",
  devops: "devops",
  robotic: "robot",
  robotics: "robot",
  robots: "robot",
  pharmaceutical: "pharma",
  medtech: "medical",
  healthcare: "health",
  ecommerce: "commerce",
  batteries: "battery",
  emissions: "emission",
  decarbonization: "decarbonize",
  decarbonisation: "decarbonize",
  saas: "saas",
};
function words(raw: string) {
  const text = normalize(raw)
    .replace(/\bartificial intelligence\b/g, "ai")
    .replace(/\bmachine learning\b/g, "ai")
    .replace(/\bcyber security\b/g, "cyber")
    .replace(/\bsoftware as a service\b/g, "saas")
    .replace(/\blarge language models?\b/g, "llm")
    .replace(/\bhealth care\b/g, "health")
    .replace(/\bfinancial technology\b/g, "fintech")
    .replace(/\bclimate tech\b/g, "climate");
  return text
    .split(" ")
    .filter((x) => x.length > 1 && !stop.has(x))
    .map((x) =>
      Object.hasOwn(concepts, x) ? concepts[x] : x.length > 4 && /[^s]s$/.test(x) ? x.slice(0, -1) : x,
    );
}
const fields = (d: Deal) =>
  [
    ["Company", d.company, 6],
    ["Vertical", d.verticals, 4],
    ["Emerging Space", d.spaces, 4],
    ["Keyword", d.keywords, 4],
    ["Description", d.desc, 2],
    ["Financing", d.synopsis, 1],
  ] as const;
type Document = { freq: Map<string, number>; length: number };
const cache = new WeakMap<Deal, Document>();
function documentFor(d: Deal) {
  const hit = cache.get(d);
  if (hit) return hit;
  const freq = new Map<string, number>();
  let length = 0;
  for (const [, raw, weight] of fields(d)) {
    if (!raw) continue;
    for (const word of words(raw)) {
      freq.set(word, (freq.get(word) ?? 0) + weight);
      length++;
    }
  }
  const result = { freq, length };
  cache.set(d, result);
  return result;
}
const indices = new WeakMap<Deal[], ReturnType<typeof build>>();
function build(corpus: Deal[]) {
  let length = 0;
  const docs = new Map<string, number>();
  for (const d of corpus) {
    const doc = documentFor(d);
    length += doc.length;
    for (const term of doc.freq.keys()) docs.set(term, (docs.get(term) ?? 0) + 1);
  }
  const idf = (term: string) =>
    Math.log(1 + (corpus.length - (docs.get(term) ?? 0) + 0.5) / ((docs.get(term) ?? 0) + 0.5));
  return { idf, avg: length / Math.max(1, corpus.length) || 1 };
}
function index(corpus: Deal[]) {
  if (!indices.has(corpus)) indices.set(corpus, build(corpus));
  return indices.get(corpus)!;
}
export type Match = { deal: Deal; score: number; terms: string[] };
export function excerpt(hit: Match) {
  let best = "",
    quality = 0;
  for (const [name, raw, weight] of fields(hit.deal)) {
    if (!raw) continue;
    const text = raw.replace(/\s+/g, " ").trim();
    const tokens = new Set(words(text));
    const relevant = hit.terms.filter((t) => tokens.has(t));
    const rank = relevant.length * (weight === 2 ? 5 : weight);
    if (rank <= quality) continue;
    const word = text.split(" ").find((x) => words(x).some((t) => relevant.includes(t)));
    const at = word ? Math.max(0, text.indexOf(word) - 40) : 0;
    best = name + " · " + (at ? "…" : "") + text.slice(at, at + 150) + (text.length > at + 150 ? "…" : "");
    quality = rank;
  }
  return best;
}

// BM25 with field weights and literal, auditable evidence. No remote index or prompt logging.
export function retrieve(corpus: Deal[], rows: Deal[], query: string, similar = false): Match[] {
  const { idf, avg } = index(corpus);
  let terms = [...new Set(words(query))];
  let seed: string | undefined;
  if (similar) {
    const q = normalize(query);
    const matches = corpus
      .filter((d) => normalize(d.company) === q)
      .sort((a, b) => b.date.localeCompare(a.date));
    if (!matches.length || new Set(matches.map(companyKey)).size > 1)
      throw new AskError("Choose an exact, unambiguous company name from the recorded rounds.");
    const leader = matches[0];
    seed = companyKey(leader);
    const freq = documentFor(leader).freq;
    const weight = (term: string) => idf(term) * Math.log(1 + freq.get(term)!);
    const exclude = new Set(words(leader.company));
    terms = [...freq.keys()]
      .filter((k) => !exclude.has(k) && k.length > 2)
      .sort((a, b) => weight(b) - weight(a))
      .slice(0, 24);
  }
  if (!terms.length)
    throw new AskError("Add a company name or a product keyword, such as insurance or payments.");
  const out: Match[] = [];
  for (const deal of rows) {
    if (seed === companyKey(deal)) continue;
    const { freq, length } = documentFor(deal);
    const matched = terms.filter((t) => freq.has(t));
    if (matched.length < (similar ? Math.min(2, terms.length) : terms.length)) continue;
    const score = matched.reduce((n, t) => {
      const tf = freq.get(t)!;
      return n + (idf(t) * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * length) / avg));
    }, 0);
    out.push({ score, deal, terms: matched });
  }
  return out.sort(
    (a, b) => b.score - a.score || b.deal.size - a.deal.size || a.deal.id.localeCompare(b.deal.id),
  );
}

// Keep multi-word legal names intact before interpreting terms such as "Capital"
// as metrics. Only resolve an explicit name, never infer a financing from a snippet.
const entityCache = new WeakMap<Deal[], Map<string, string>>();
export function entityName(corpus: Deal[], question: string) {
  const match = question.match(
    /^(?:(?:what does|what is|tell me about|who (?:backed|funded|led|invested in)|how much (?:capital )?(?:has|did)|show (?:me )?(?:companies |rounds )?(?:backed |led )?by|(?:what|which) (?:companies|rounds|deals) (?:were (?:led|backed) by|did)|(?:largest )?(?:rounds|investors|deals|funding|financings?) (?:at|for|in|by|led by|backed by)) )(.+?)(?: (?:do|raise|raised|invest in|back|lead|in|since|during|last year|this year|ytd|across|over|all time|ever)\b.*)?$/,
  );
  if (!match) return;
  const key = match[1].trim();
  if (
    key.length < 2 ||
    /^(?:the )?(?:most|largest|biggest|top|these|those)\b/.test(key) ||
    /^(?:ai|climate|cybersecurity|crypto|seed|vc|us|europe|asia|companies|investors|software|technology|capital|funding|rounds|deals|the|this|these|those|it|them|most|all|total)$/.test(
      key,
    )
  )
    return;
  let names = entityCache.get(corpus);
  if (!names) {
    names = new Map();
    for (const deal of corpus) {
      for (const name of participants(deal)) names.set(normalize(name), name);
      if (deal.company) names.set(normalize(deal.company), deal.company);
    }
    entityCache.set(corpus, names);
  }
  return names.get(key);
}
