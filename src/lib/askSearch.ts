import type { Deal } from "./types";
import { companyKey, participants } from "./research";
import { AskError } from "./askPeriod";
import { denseScore, pairScore } from "./dense";
import { locateEvidence } from "./publicBrief";
import vectors from "./searchVectors.json";

export const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export const retrievalVersion = "atlas-search-3";
export type SearchMode = "lexical" | "fusion" | "rerank";
type Source = { field: keyof Deal; start: number; end: number; quote: string };
export type Match = {
  deal: Deal;
  score: number;
  terms: string[];
  source?: Source;
  missing?: string[];
  reason?: string;
};

const fields = [
  ["desc", "Description", 5],
  ["keywords", "Keyword", 3],
  ["spaces", "Emerging Space", 3],
  ["verticals", "Vertical", 2],
  ["company", "Company", 1],
  ["synopsis", "Financing", 1],
] as const;
type Field = (typeof fields)[number][0];

const noise = new Set(
  (
    "a an about across all also and any are as at be been being by can co companies company corp designed do does " +
    "enable enables enabling for from has have in inc including into is it its limited llc ltd of on or other our " +
    "platform platforms provider provides provide providing services solution solutions that the their these they this " +
    "through to using was which who with help helping helps build builds building make making makes startup startups " +
    "offering offers offer specializing specialized specializes focus focused designed use used working work tools tool " +
    "team teams firms firm business businesses find show me give looking uses technology technologies tech serving " +
    "serves sell selling vendor vendors allow allows allowing products product powered purpose designed like " +
    "easier simplify simplifies simplifying helping aid streamline streamline improving solutions approach dedicated purpose built specialist designed system systems engine engines service organization organizations allow allows allowed help via intended aim aimed cater catering"
  ).split(" "),
);

// Apply phrase aliases to both sides. Longer terms take precedence ("clinical trials" before "clinical").
const phrases = new Map<string, { words: string[]; term: string }[]>();
const concepts = new Map<string, Float32Array>();
const singleton = new Map<string, string>();
const parts = new Map<string, string[][]>();
function initialize() {
  if (concepts.size) return;
  for (const [labels, encoded] of Object.entries(vectors)) {
    const names = labels.split("|");
    const term = names[0];
    const vec = Float32Array.from(atob(encoded), (c) => (c.charCodeAt(0) << 24) >> 24);
    const len = Math.hypot(...vec);
    for (let i = 0; i < vec.length; i++) vec[i] /= len;
    concepts.set(term, vec);
    for (const name of names) {
      const words = name.split(" ");
      if (words.length === 1) {
        singleton.set(name, term);
        continue;
      }
      const list = phrases.get(words[0]) ?? [];
      list.push({ words, term });
      phrases.set(words[0], list);
    }
  }
  for (const list of phrases.values()) {
    list.sort((a, b) => b.words.length - a.words.length);
    for (const { words, term } of list) {
      const meaningful = words.filter((w) => !noise.has(w)).map(canon);
      if (meaningful.length < 2 || meaningful.includes(term)) continue;
      const options = parts.get(term) ?? [];
      options.push(meaningful);
      parts.set(term, options);
    }
  }
}

// An explicit mention of the narrower term supplies the broader category, never the reverse.
const implies = new Map<string, string[]>([
  ["saas", ["software"]],
  ["clinical", ["healthcare"]],
  ["cloud costs", ["cloud", "costs"]],
  ["machine learning", ["ai"]],
  ["drug discovery", ["drugs", "discovery"]],
  ["language models", ["ai"]],
  ["foundation models", ["ai"]],
  ["computer vision", ["ai"]],
  ["electric vehicles", ["electric", "vehicles"]],
  ["carbon accounting", ["carbon", "accounting"]],
  ["cybersecurity", ["security"]],
  ["phishing", ["cybersecurity"]],
  ["malware", ["cybersecurity"]],
  ["ransomware", ["malware", "cybersecurity"]],
  ["clean energy", ["energy"]],
  ["drug development", ["drugs", "development"]],
  ["diagnostic test", ["diagnostics", "testing"]],
  ["radiology", ["healthcare"]],
  ["electronic health records", ["healthcare"]],
  ["telemedicine", ["healthcare"]],
  ["clinical trials", ["clinical", "trials"]],
  ["clinicians", ["healthcare"]],
  ["card issuing", ["cards"]],
  ["kyc", ["identity", "verification"]],
  ["health plans", ["insurance", "healthcare"]],
  ["identity and access management", ["identity", "access", "management"]],
  ["network security", ["networks", "security"]],
  ["endpoint detection and response", ["endpoint", "detection", "response"]],
  ["threat detection", ["threats", "detection"]],
  ["electric vehicle batteries", ["electric", "vehicles", "batteries", "electric vehicles"]],
  ["hospital systems", ["hospitals"]],
  ["credit cards", ["cards"]],
  ["debit cards", ["cards"]],
  ["model training", ["model", "training"]],
  ["ai infrastructure", ["ai", "infrastructure"]],
  ["energy storage systems", ["energy", "storage"]],
  ["battery recycling", ["batteries", "recycling"]],
  ["carbon dioxide removal", ["carbon", "removal"]],
  ["charging stations", ["charging", "stations"]],
  ["customer service", ["customer", "support"]],
  ["factory automation", ["automation", "industrial"]],
  ["machine vision systems", ["computer vision"]],
  ["energy management", ["energy", "management"]],
  ["payment processing gateway", ["payments", "gateway"]],
  ["customer support automation", ["customer service", "customer", "support", "automation"]],
]);

// Compositional queries can match intervening words or the same concept in reverse order.
// Keep non-compositional phrases such as "data centers", "machine learning" and "carbon capture" intact.
const compositional = new Set([
  "drug discovery",
  "drug development",
  "clinical trials",
  "diagnostic test",
  "network security",
  "threat detection",
  "cloud costs",
  "charging stations",
  "battery recycling",
  "energy storage systems",
  "electric vehicle batteries",
  "carbon accounting",
  "model training",
  "ai infrastructure",
  "electric vehicles",
  "energy management",
  "customer support automation",
]);
function stem(x: string) {
  if (x.length < 4) return x;
  if (/ies$/.test(x)) return x.slice(0, -3) + "y";
  if (/(?:sh|ch|x|ss)es$/.test(x)) return x.slice(0, -2);
  return /[^siu]s$/.test(x) ? x.slice(0, -1) : x;
}
function canon(word: string) {
  const base = stem(word);
  const exact = singleton.get(word) ?? singleton.get(base);
  if (exact) return exact;
  // Derivational equivalence only against a known glossary form.
  const root = base.replace(/(?:ing|ed|ers?)$/, "");
  if (root.length > 3 && root !== base) return singleton.get(root) ?? singleton.get(root + "e") ?? base;
  return base;
}
type Span = { start: number; end: number };
type Passage = {
  field: Field;
  raw: string;
  offset: number;
  terms: Map<string, Span>;
  denied: Set<string>;
  weight: number;
};
const denied =
  /\b(?:no(?! code\b)|not(?! only\b)|never|without|lack|lacks|lacking|exclude|excludes|excluding|neither|nor|unrelated|unavailable|discontinued|unsupported|plans? to|planning to|intends? to|(?:doesn|don|didn|isn|aren|won|can|hasn|haven|couldn|wouldn) t|cannot|except|instead of|unlike|rather than)\b(?: \w+){0,10}$/;
// Aspirations, retired products and third-party references are not current offerings.
// Limit these tests to company descriptions, so "training" and "investing" remain searchable.
const pastOrFuture =
  /\b(?:formerly|previously|once (?:made|built|developed|offered)|used to (?:sell|make|offer)|ceased|stopped|abandoned|exited|pivoted (?:away )?from|prior to|before founding|sold off|retired (?:its|our|their|the)|sunset|proposed|upcoming|will (?:soon )?(?:develop|offer|launch|start|build|provide|introduce)|(?:hopes?|aims?|expects?|expected|set|scheduled) to (?:introduce|launch|build|develop|offer))\b/;
const thirdParty =
  /\b(?:(?:training|courses?|tutorials?|workshops?|consulting|reports?|news|commentary|statistics|reviews?) (?:for|on|about|of)|(?:venture|angel|equity) (?:capital )?(?:investors?|firms?|funds?)|(?:invests?|investments?|investing|stakes?) in|investors? (?:in|focused on|specializing in)|advises?|advising|compared with|competitors? (?:sell|provide|offer)|(?:purchased|bought) by|outsourc(?:ing|es|ed))\b/;
const nonProduct = (text: string) => pastOrFuture.test(text) || thirdParty.test(text);
const withdrawn =
  /^(?:\w+ ){0,2}(?:no longer|not (?:yet |currently )?(?:offered|available|supported|provided|supplied|included)|(?:is|are|was|were|been) retired|unsupported|unavailable|discontinued|excluded|coming soon|on (?:the|our) roadmap)\b/;
const buyerConstraint =
  /\b(?:customers?|clients?|teams?|businesses|business|companies|organizations?|users?|firms?|enterprises?) (?:without|lacking|with no)\b/;
function tokens(raw: string) {
  // Original string offsets survive accents, punctuation and line breaks.
  const words: string[] = [],
    positions: number[] = [],
    ends: number[] = [];
  for (const x of raw.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) {
    words.push(normalize(x[0]));
    positions.push(x.index!);
    ends.push(x.index! + x[0].length);
  }
  return { words, positions, ends };
}
function parse(raw: string, field: Field, weight: number, freq?: Map<string, number>, offset = 0): Passage {
  const { words, positions, ends } = tokens(raw);
  const terms = new Map<string, Span>(),
    negatives = new Set<string>();
  let boundary = 0;
  const description = !!freq && field === "desc";
  const normalized = words.join(" ");
  const qualified =
    /\b(?:no|not|without|never|exclude\w*|except|unsupported|plans?|unlike|(?:doesn|don|didn|isn|aren|won|can|hasn|haven|couldn|wouldn) t|cannot|instead|rather|lack\w*|neither|nor|unrelated|unavailable|discontinued|planning|intend\w*|retired|coming soon|roadmap)\b/.test(
      normalized,
    );
  const secondary = description && nonProduct(normalized);
  const buyer = description && buyerConstraint.test(normalized);
  const context = words.includes("policyholder") || words.includes("insurance") || words.includes("claims");
  if (freq)
    for (const x of words)
      if (!noise.has(x)) {
        const word = stem(x);
        freq.set(word, (freq.get(word) ?? 0) + weight);
      }
  for (let i = 0; i < words.length; i++) {
    if (i && /[.;!?\n]/.test(raw.slice(ends[i - 1], positions[i]))) boundary = i;
    const word = words[i];
    // Prefer a financial action over the hardware sense of “processor”.
    const phrase = words.slice(i, i + 7).join(" ");
    const action =
      /^(?:(?:merchant )?payments? process(?:ors?|ing)|process(?:ing|es)? (?:of )?(?:online )?(?:card )?payments?)\b/.exec(
        phrase,
      );
    const handling =
      /^(?:(?:handling|moving|sorting|picking) (?:goods|materials?|inventory)|materials? handling)\b/.exec(
        phrase,
      );
    const facet = action ?? handling;
    const alias =
      facet && !/[.;!?\n]/.test(raw.slice(positions[i], ends[i + facet[0].split(" ").length - 1]))
        ? { words: facet[0].split(" "), term: action ? "process payments" : "handle goods" }
        : word === "no" && words[i + 1] === "code"
          ? { words: ["no", "code"], term: "no code" }
          : phrases
              .get(word)
              ?.find((p) =>
                p.words.every(
                  (w, j) =>
                    words[i + j] === w &&
                    (!j || !/[.;!?\n]/.test(raw.slice(ends[i + j - 1], positions[i + j]))),
                ),
              );
    const len = alias?.words.length ?? 1;
    const canonical = alias?.term ?? (context && /^carriers?$/.test(word) ? "insurance" : canon(word));
    if (!alias && (noise.has(word) || word.length === 1)) continue;
    const span = { start: positions[i], end: ends[i + len - 1] };
    const prefix = qualified || secondary ? words.slice(Math.max(i - 16, boundary), i).join(" ") : "";
    // "Cloud security for customers without security staff" says nothing about a staffing product.
    if (buyer && buyerConstraint.test(prefix)) continue;
    const negative =
      (secondary && nonProduct(prefix)) ||
      (qualified && (denied.test(prefix) || withdrawn.test(words.slice(i + len, i + len + 9).join(" "))));
    function add(term: string) {
      if (negative) negatives.add(term);
      else if (!terms.has(term)) terms.set(term, span);
    }
    if (!freq && compositional.has(canonical)) for (const label of implies.get(canonical)!) add(label);
    else add(canonical);
    // Claims data alone does not imply that a tool handles claims. The glossary
    // groups these phrases for recall, but retain the action for product checks.
    if (canonical === "claims") {
      const nearby = words.slice(Math.max(boundary, i - 1), i + len + 1);
      const action = nearby.some((w) =>
        /^(?:process(?:es|ing)?|handl(?:es?|ing)|manag(?:es?|ing|ement))$/.test(w),
      );
      const stats = /^(?:statistics|metrics|volumes?|trends|benchmarks?)$/.test(words[i + len]);
      if (action && !stats) add("claims processing");
    }
    if (freq && canonical === "process payments") add("payments");
    if (freq && /^(?:picking|unloading|palletizing|depalletizing|loading)$/.test(word)) add("handle goods");
    if (
      freq &&
      /^(?:parcel sorting|order fulfillment|order fulfilment|moving warehouse inventory)\b/.test(phrase)
    )
      add("handle goods");
    if (freq) {
      for (const label of implies.get(canonical) ?? []) add(label);
      if (alias)
        for (let j = i; j < i + len; j++) {
          const part = words[j];
          if (!noise.has(part) && !(action && /^processors?$/.test(part))) add(canon(part));
        }
    }
    i += len - 1;
  }
  return { field, raw, offset, weight, terms, denied: negatives };
}

// Match all facets inside one statement. Preserve original UTF-16 indices so a
// citation can be verified by slicing the underlying field, including after a line break.
function statements(raw: string, field: Field, weight: number, freq: Map<string, number>) {
  if (field !== "desc") return [parse(raw, field, weight, freq)];
  const result: Passage[] = [];
  let start = 0;
  function append(end: number) {
    const text = raw.slice(start, end);
    const leading = text.search(/\S/);
    if (leading >= 0) result.push(parse(text.trim(), field, weight, freq, start + leading));
    start = end;
  }
  for (const match of raw.matchAll(/[;!?\r\n]+|\.(?=\s)/g)) {
    if (
      match[0] === "." &&
      /\b(?:[A-Z]|e\.g|i\.e|Dr|Inc|Ltd|Corp)$/.test(raw.slice(Math.max(0, match.index - 6), match.index))
    )
      continue;
    append(match.index + match[0].length);
  }
  append(raw.length);
  return result;
}

type Document = {
  passages: Passage[];
  freq: Map<string, number>;
  concepts: string[];
  length: number;
};
const docs = new WeakMap<Deal, Document>();
function documentFor(d: Deal) {
  const cached = docs.get(d);
  if (cached) return cached;
  const freq = new Map<string, number>();
  const passages: Passage[] = [];
  const known = new Set<string>();
  for (const [field, , weight] of fields) {
    const raw = d[field];
    if (!raw) continue;
    for (const passage of statements(raw, field, weight, freq)) {
      passages.push(passage);
      if (weight > 1) for (const term of passage.terms.keys()) if (concepts.has(term)) known.add(term);
    }
  }
  const doc = { passages, freq, concepts: [...known], length: freq.size };
  docs.set(d, doc);
  return doc;
}

// A small proximity window allows “automation of outbound marketing” and
// “marketing automation” to match. Never stitch across fields or sentences.
function sourceSpan(p: Passage, term: string) {
  const direct = p.terms.get(term);
  if (direct || !parts.has(term)) return direct;
  for (const facets of parts.get(term)!) {
    if (!facets.every((t) => p.terms.has(t) && !p.denied.has(t))) continue;
    const spans = facets.map((t) => p.terms.get(t)!);
    const start = Math.min(...spans.map((s) => s.start)),
      end = Math.max(...spans.map((s) => s.end));
    if (end - start > 54) continue;
    const text = p.raw.slice(start, end);
    if (
      !/[.;!?\n]/.test(text) &&
      !denied.test(normalize(text)) &&
      text.split(/\s+/).length <= facets.length + 3
    )
      return { start, end };
  }
}
function quote(p: Passage, words: string[]): Source {
  const spans = words.flatMap((t) => sourceSpan(p, t) ?? []);
  const left = spans.length ? Math.min(...spans.map((s) => s.start)) : 0;
  const right = spans.length ? Math.max(...spans.map((s) => s.end)) : 0;
  const start = Math.max(0, left - 50);
  const end = Math.min(p.raw.length, Math.max(start + 165, right + 30));
  return { field: p.field, start: p.offset + start, end: p.offset + end, quote: p.raw.slice(start, end) };
}
export function excerpt(hit: Match) {
  const source = hit.source;
  if (!source) return "";
  const field = fields.find((row) => row[0] === source.field)!;
  const text = hit.deal[field[0]];
  if (!text || text.slice(source.start, source.end) !== source.quote) return "";
  return field[1] + " · " + (source.start ? "…" : "") + source.quote + (source.end < text.length ? "…" : "");
}

// MiniLM is never loaded by this module. Its static concept vectors were computed
// from the public glossary in scripts/build-search-vectors.py. A cosine ranks
// candidates and cannot by itself establish that a company has a product feature.
function semanticScores(query: string[]) {
  const qv = query.flatMap((t) => (concepts.has(t) ? [concepts.get(t)!] : []));
  const scores = qv.map((v) => {
    const matrix = new Map<string, number>();
    for (const [term, vec] of concepts) {
      let score = 0;
      for (let i = 0; i < vec.length; i++) score += vec[i] * v[i];
      matrix.set(term, score);
    }
    return matrix;
  });
  return (labels: string[]) => {
    let total = 0;
    for (const matrix of scores) {
      let best = 0;
      for (const term of labels) best = Math.max(best, matrix.get(term)!);
      total += best;
    }
    return total / Math.max(1, scores.length);
  };
}

type Candidate = {
  deal: Deal;
  lexical: number;
  semantic: number;
  dense?: number;
  fusion: number;
};
function fuse(candidates: Candidate[], key: "lexical" | "semantic" | "dense") {
  const ranked = candidates.filter((r) => (r[key] ?? 0) > 0).sort((a, b) => b[key]! - a[key]!);
  let rank = 0;
  for (const [i, row] of ranked.entries()) {
    if (!i || row[key] !== ranked[i - 1][key]) rank = i + 1;
    row.fusion += 1 / (60 + rank);
  }
}
function peerTerms(corpus: Deal[], query: string, asOf: number) {
  const name = normalize(query);
  const matches = corpus
    .filter((d) => d.m <= asOf && normalize(d.company) === name)
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  if (!matches.length || new Set(matches.map(companyKey)).size !== 1)
    throw new AskError("Choose an exact, unambiguous company name from the recorded rounds.");
  const first = matches[0],
    anchor = documentFor(first);
  const terms = [
    ...new Set(anchor.passages.filter((p) => p.weight > 1).flatMap((p) => [...p.terms.keys()])),
  ].filter((t) => t.length > 1 && !["software", "enterprise", "ai", "saas", "automation"].includes(t));
  return { terms, seed: companyKey(first) };
}

export function discover(
  corpus: Deal[],
  rows: Deal[],
  query: string,
  similar = false,
  asOf = Infinity,
  mode: SearchMode = "rerank",
) {
  initialize();
  const question = parse(query, "desc", 1);
  if (!similar && question.denied.size)
    throw new AskError(
      "Describe the capabilities required for a product match. Exclusions need an explicit screen.",
    );
  const { terms, seed } = similar
    ? peerTerms(corpus, query, asOf)
    : { terms: [...question.terms.keys()], seed: undefined };
  if (!terms.length)
    throw new AskError("Add a company name or a product keyword, such as insurance or payments.");
  const lexicalTerms = similar
    ? terms
    : [
        ...new Set(
          tokens(query)
            .words.filter((x) => !noise.has(x))
            .map(stem),
        ),
      ];
  // Estimate inverse document frequency only within the eligible time and market window.
  const eligible = rows.filter((d) => d.m <= asOf && (!seed || companyKey(d) !== seed));
  const documents = eligible.map(documentFor);
  const avg = documents.reduce((n, d) => n + d.length, 0) / documents.length || 1;
  const idf = lexicalTerms.map((t) => {
    const df = documents.reduce((n, d) => n + Number(d.freq.has(t)), 0);
    return Math.log(1 + (documents.length - df + 0.5) / (df + 0.5));
  });
  const semantic = semanticScores(terms);
  const candidates: Candidate[] = [];
  for (let i = 0; i < eligible.length; i++) {
    const deal = eligible[i],
      doc = documents[i];
    let lexical = 0;
    for (let j = 0; j < lexicalTerms.length; j++) {
      const tf = doc.freq.get(lexicalTerms[j]) ?? 0;
      lexical += (idf[j] * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * doc.length) / avg));
    }
    const score = mode === "lexical" ? 0 : semantic(doc.concepts);
    const dense = similar || mode === "lexical" ? undefined : denseScore(corpus, query, deal);
    if (
      lexical ||
      score >= 0.25 ||
      (dense ?? 0) >= 0.62 ||
      doc.passages.some((p) => terms.some((t) => sourceSpan(p, t)))
    )
      candidates.push({ deal, lexical, semantic: score, dense, fusion: 0 });
  }
  fuse(candidates, "lexical");
  if (mode !== "lexical") {
    fuse(candidates, "semantic");
    fuse(candidates, "dense");
  }
  const matches: Match[] = [],
    related: Match[] = [],
    near: Match[] = [];
  for (const c of candidates) {
    const doc = documentFor(c.deal);
    const ranked = doc.passages
      .map((p) => ({ p, hits: terms.filter((t) => sourceSpan(p, t)) }))
      .sort((a, b) => b.hits.length - a.hits.length || b.p.weight - a.p.weight);
    const best = ranked.find((r) => r.p.weight > 1 && r.hits.length) ?? ranked[0];
    if (!best) continue;
    const { p, hits } = best;
    const missing = terms.filter((t) => !hits.includes(t));
    const negative = doc.passages.some((x) => x.weight > 1 && terms.some((t) => x.denied.has(t)));
    const supported = similar ? hits.length >= Math.min(2, terms.length) : missing.length === 0;
    const direct = supported && p.weight > 1 && !negative;
    const grouped = hits.map((t) => sourceSpan(p, t)!);
    const extent = grouped.length
      ? Math.max(...grouped.map((s) => s.end)) - Math.min(...grouped.map((s) => s.start))
      : 0;
    const proximity = grouped.length < 2 ? 0 : 1 / (1 + extent / 60);
    const score =
      mode === "lexical"
        ? c.lexical
        : mode === "fusion"
          ? c.fusion
          : c.fusion +
            (similar ? 0 : (pairScore(corpus, query, c.deal) ?? 0) * 0.018) +
            (0.1 * hits.length) / terms.length +
            0.005 * p.weight +
            proximity * 0.004;
    const match: Match = {
      deal: c.deal,
      score,
      terms: hits,
      source: quote(p, hits),
      missing: similar && supported ? [] : missing,
    };
    if (mode === "lexical") {
      if (c.lexical && lexicalTerms.every((t) => doc.freq.has(t))) matches.push(match);
    } else if (direct) matches.push(match);
    else if (!negative) {
      const meaningful = hits.some(
        (t) => !["software", "automation", "enterprise", "ai", "saas", "workflow"].includes(t),
      );
      if (meaningful && (hits.length * 3 >= terms.length || c.semantic >= 0.4)) {
        match.reason =
          p.weight === 1 ? "Product Fit Unconfirmed" : "Unconfirmed · " + missing.slice(0, 3).join(", ");
        related.push(match);
      } else if ((c.dense ?? 0) >= 0.62 && c.deal.desc?.trim()) {
        const desc = doc.passages.find((x) => x.field === "desc")!;
        near.push({
          ...match,
          source: quote(desc, []),
          reason: "Semantic Similarity Only · Product Fit Unconfirmed",
        });
      }
    }
  }
  const order = (a: Match, b: Match) =>
    b.score - a.score || b.deal.date.localeCompare(a.deal.date) || a.deal.id.localeCompare(b.deal.id);
  matches.sort(order);
  const seen = new Set(matches.map((m) => companyKey(m.deal)));
  const unique = (m: Match) => {
    const id = companyKey(m.deal);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  };
  return {
    matches,
    related: [...related.sort(order).filter(unique), ...near.sort(order).filter(unique).slice(0, 5)],
  };
}
export function retrieve(
  corpus: Deal[],
  rows: Deal[],
  query: string,
  similar = false,
  asOf?: number,
): Match[] {
  return discover(corpus, rows, query, similar, asOf).matches;
}

// Preserve whole legal names before the planner interprets e.g. "Capital" as a measure.
// Drop only a trailing exchange and ticker. A shared short name must never
// resolve by row order or silently combine different reporting entities.
export const shortName = (name: string) => name.replace(/\s*\([A-Z0-9]{2,8}:\s*[^()]+\)$/, "");
type NameIndex = Map<string, string | null>;
const entityCache = new WeakMap<Deal[], Record<"issuer" | "investor" | "both", NameIndex>>();
export function entityName(corpus: Deal[], question: string, preferred?: "issuer" | "investor") {
  const q = normalize(question);
  const match = q.match(
    /(?:^| )(?:what does|what is(?! (?:the |total ))|tell me about|(?:who|investors) (?:backed|funded|led|invested in)|(?:was )?invested in|how much (?:(?:money|funding|capital) )?(?:has|did)|raised by|backed by|led by|funded by|(?:companies|rounds|deals|financings) did|(?:rounds|investors|deals|funding|financings?|valuation) (?:at|for|in|by|of)) (.+)$/,
  );
  // The same short name can refer to a listed issuer and a participant.
  // Resolve in the requested role before considering aliases from other roles.
  const role =
    preferred ??
    (/\b(?:backed by|led by|funded by|(?:companies|rounds|deals|financings) did .+ (?:back|fund|invest|lead))\b/.test(
      q,
    )
      ? "investor"
      : /\b(?:(?:who|investors) (?:backed|led|funded|invested in)|(?:did|has) .+ (?:raise|raised)|raised by|was invested in|(?:funding|valuation|investors|rounds) (?:at|for|in|of))\b/.test(
            q,
          )
        ? "issuer"
        : "both");
  const key = match?.[1] ?? q;
  if (
    key.length < 2 ||
    /^(?:the )?(?:most|largest|biggest|top|these|those)\b/.test(key) ||
    /^(?:ai|climate|cybersecurity|crypto|seed|vc|us|europe|asia|companies|investors|software|technology|capital|funding|rounds|deals|the|this|these|those|it|them|most|all|total)$/.test(
      key,
    )
  )
    return;
  let index = entityCache.get(corpus);
  if (!index) {
    const tables = {
      issuer: new Map<string, string | null>(),
      investor: new Map<string, string | null>(),
      both: new Map<string, string | null>(),
    };
    const register = (name: string, field: "issuer" | "investor") => {
      for (const key of new Set([normalize(name), normalize(shortName(name))])) {
        for (const names of [tables[field], tables.both]) {
          const prior = names.get(key);
          names.set(key, prior === undefined || prior === name ? name : null);
        }
      }
    };
    for (const deal of corpus) {
      for (const name of participants(deal)) register(name, "investor");
      if (deal.company) register(deal.company, "issuer");
    }
    index = tables;
    entityCache.set(corpus, tables);
  }
  const names = index.both;
  const lookup = (key: string) => {
    const name = index[role].has(key) ? index[role].get(key) : names.get(key);
    if (name === null) throw new AskError("Several names match. Choose the exact listed name in Search.");
    return name;
  };
  if (names.has(key)) return lookup(key);
  if (!match) return;
  for (const separator of [
    ...key.matchAll(
      / (?:do|raise|raised|invest in|back|lead|fund|participate|in|since|during|last year|this year|ytd|across|over|all time|ever|through|from|20\d\d)\b/g,
    ),
  ].reverse()) {
    const name = lookup(key.slice(0, separator.index));
    if (name) return name;
  }
}

// Buyer and spending intent are relationships, not co-occurrences. Require
// all requested concepts in the same verified role span in the correct field.
export function roleMatch(deal: Deal, kind: "customer" | "use", topic: string): Match | undefined {
  initialize();
  const field = kind === "customer" ? "desc" : "synopsis";
  const raw = deal[field] ?? "";
  const span = locateEvidence(raw, kind);
  if (!span) return;
  const { start, end } = span,
    quote = raw.slice(start, end);
  const query = parse(topic, "desc", 1),
    terms = [...query.terms.keys()];
  if (!terms.length || query.denied.size) return;
  const passage = parse(quote, field, 2, new Map());
  if (terms.every((t) => sourceSpan(passage, t) && !passage.denied.has(t)))
    return { deal, terms, source: { field, start, end, quote }, score: 1 };
}
