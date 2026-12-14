import type { Deal, Meta } from "./types";

// Ordered rules: field priority first, then dictionary order. A deal can have
// multiple themes, but only one home in the software partition.
export const segments = [
  {
    id: "workflow",
    name: "Workflow automation",
    test: /\b(workflow automation|business process management|robotic process automation|low code|no code|workflow management|rpa)\b/,
  },
  {
    id: "sales",
    name: "Sales & service",
    test: /\b(crm|customer relationship management|sales automation|sales enablement|customer support|customer service|marketing automation)\b/,
  },
  {
    id: "finance",
    name: "Finance operations",
    test: /\b(accounting|accounts payable|accounts receivable|expense management|billing|financial management|bookkeeping)\b/,
  },
  {
    id: "workforce",
    name: "Workforce",
    test: /\b(hr tech|hrtech|human resources|human capital management|recruiting|recruitment|payroll|talent management)\b/,
  },
  { id: "other", name: "Other tagged software" },
  { id: "untagged", name: "No usable tags" },
];
export const themes = [
  {
    id: "ai",
    name: "AI",
    test: /\b(ai|artificial intelligence|generative ai|machine learning|deep learning|natural language processing|large language models?)\b/,
  },
  {
    id: "cyber",
    name: "Cybersecurity",
    test: /\b(cyber ?security|network security|information security|endpoint security|cloud security)\b/,
  },
  {
    id: "crypto",
    name: "Crypto",
    test: /\b(crypto|cryptocurrencies|cryptocurrency|blockchain|web3|web 3|digital assets|defi)\b/,
  },
  {
    id: "climate",
    name: "Climate",
    test: /\b(climate|climatetech|clean ?tech|carbon capture|decarbonization|renewable energy)\b/,
  },
];
function normalize(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
export function software(meta: Meta, id: string | null) {
  const leaf = meta.leaves.find((l) => l.id === id);
  return !!leaf && normalize(leaf.name).replace(" and ", " ") === "business productivity software";
}
function evidence(d: Deal) {
  return [d.verticals, d.spaces, d.keywords].flatMap((s) =>
    s
      ? s
          .split(/[,;|\n]/)
          .map(normalize)
          .filter(Boolean)
      : [],
  );
}
export function classify(d: Deal) {
  const terms = evidence(d);
  for (const term of terms) {
    const rule = segments.find((s) => s.test?.test(term));
    if (rule) return { id: rule.id, term };
  }
  return { id: terms.length ? "other" : "untagged", term: null };
}
export function tags(d: Deal) {
  const terms = evidence(d);
  return themes.filter((t) => terms.some((s) => t.test.test(s)));
}
