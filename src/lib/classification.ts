import type { Deal, Meta } from "./types";

// Version 2 prioritizes specific products over broad labels such as "AI".
// Each rule searches structured terms first and then the description.
export const taxonomyVersion = "2.0";

export const segments = [
  {
    id: "models",
    name: "Foundation Models",
    test: /\b(foundation model development|frontier ai lab|general purpose ai models?|developer of (?:large language models|machine learning systems designed for general purpose|generative artificial intelligence models|foundational ai models)|train(?:s|ing)? (?:its own |proprietary )?(?:foundation|large language) models|artificial intelligence (?:safety and )?research (?:lab|company)|ai safety and research)\b/,
  },
  {
    id: "compute",
    name: "AI Infrastructure",
    test: /\b(gpu (?:cloud|clusters?|infrastructure|compute)|ai infrastructure|ai compute|machine learning infrastructure|mlops|machine learning operations|model deployment|inference infrastructure|ai data cent(?:er|re)s?|data label(?:ing|ling)|model serving)\b/,
  },
  {
    id: "security",
    name: "Cybersecurity",
    test: /\b(cyber ?security|endpoint (?:protection|security)|cloud security|network security|identity management|threat detection|zero trust|information security|fraud detection)\b/,
  },
  {
    id: "autonomy",
    name: "Robotics & Autonomy",
    test: /\b(robotics?|autonomous (?:systems?|driving|vehicles?|robots?)|self driving|industrial automation|unmanned aerial)\b/,
  },
  {
    id: "developers",
    name: "Developer Tools",
    test: /\b(developer (?:tools?|productivity|platform|experience)|devops|code generation|coding assistant|software development (?:platform|tools?|kit)|application development platform|source code|version control|continuous integration)\b/,
  },
  {
    id: "data",
    name: "Data Infrastructure",
    test: /\b(data (?:warehouse|lake|management|engineering|integration|pipelines?|infrastructure|observability|governance)|database|vector search|data streaming|cloud storage|distributed computing)\b/,
  },
  {
    id: "payments",
    name: "Financial Infrastructure",
    test: /\b(payments?|banking infrastructure|digital banking|banking as a service|merchant acquiring|financial infrastructure|card issuing|payment processing)\b/,
  },
  {
    id: "vertical",
    name: "Vertical SaaS",
    test: /\b(vertical saas|legal tech|legaltech|construction management|property management|practice management|medical billing|electronic health records?|fleet management|restaurant management|logistics management|supply chain management|insurance software)\b/,
  },
  {
    id: "workflow",
    name: "Workflow Automation",
    test: /\b(workflow automation|business process management|robotic process automation|low code|no code|workflow management|rpa)\b/,
  },
  {
    id: "sales",
    name: "Sales & Service",
    test: /\b(crm|customer relationship management|sales automation|sales enablement|customer support|customer service|marketing automation)\b/,
  },
  {
    id: "finance",
    name: "Finance Operations",
    test: /\b(accounting|accounts payable|accounts receivable|expense management|billing|financial management|bookkeeping)\b/,
  },
  {
    id: "workforce",
    name: "Workforce",
    test: /\b(hr tech|hrtech|human resources|human capital management|recruiting|recruitment|payroll|talent management)\b/,
  },
  {
    id: "consumer",
    name: "Consumer Applications",
    test: /\b(consumer apps?|consumer applications?|social networks?|social media platform|dating app|photo editing|video editing|mobile games?|music streaming|personal finance)\b/,
  },
  {
    id: "agents",
    name: "AI Applications",
    test: /\b(ai agents?|ai assistant|conversational ai|generative ai|generative artificial intelligence|chatbots?|ai powered|ai enabled|intelligent assistant|natural language processing)\b/,
  },
  {
    id: "enterprise",
    name: "Enterprise Applications",
    test: /\b(enterprise (?:applications?|software|resource planning|collaboration)|business intelligence|business analytics|document management|collaboration software|project management|productivity (?:platform|software|tools?)|knowledge management|procurement|communications platform)\b/,
  },
  {
    id: "other",
    name: "Other Software",
    test: /\b(saas|software as a service|b2b software|business software|cloud based software|software platform)\b/,
  },
  { id: "untagged", name: "Unclassified Software" },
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
export function reviewKey(d: Deal) {
  return d.companyId ? "company/" + d.companyId : "deal/" + d.id;
}
export function classify(d: Deal) {
  if (d.reviewedSegment && segments.some((s) => s.id === d.reviewedSegment))
    return { id: d.reviewedSegment, term: "Manual Review", source: "This session" };
  const fields = [
    ["Vertical", d.verticals],
    ["Emerging Space", d.spaces],
    ["Keyword", d.keywords],
    ["Description", d.desc],
  ] as const;
  const terms = fields.flatMap(([source, text]) =>
    text ? text.split(/[,;|\n]/).map((t) => ({ source, text: normalize(t) })) : [],
  );
  for (const rule of segments) {
    if (!rule.test) continue;
    for (const { source, text } of terms) {
      const match = rule.test.exec(text);
      if (match) return { id: rule.id, term: match[0], source };
    }
  }
  return { id: "untagged", term: null, source: "No specific evidence" };
}
export function tags(d: Deal) {
  const terms = evidence(d);
  return themes.filter((t) => terms.some((s) => t.test.test(s)));
}
