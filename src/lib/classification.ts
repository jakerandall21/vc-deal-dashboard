import type { Deal, Meta } from "./types";

// Rank by specificity and source. Equally supported products stay unresolved.
export const taxonomyVersion = "4.0";

export const segments = [
  {
    id: "models",
    name: "Foundation Models",
    test: /\b(foundation model development|foundation model provider|frontier models?|training large language models|frontier ai lab|general purpose ai models?|developer of (?:large language models|machine learning systems designed for general purpose|generative artificial intelligence models|foundational ai models)|train(?:s|ing)? (?:its own |proprietary )?(?:foundation|large language) models|artificial intelligence (?:safety and )?research (?:lab|company)|ai safety and research)\b/,
  },
  {
    id: "compute",
    name: "AI Infrastructure",
    test: /\b(accelerated computing|ai inference|ai training infrastructure|gpu (?:cloud|clusters?|infrastructure|compute)|ai infrastructure|ai compute|machine learning infrastructure|mlops|machine learning operations|model deployment|inference infrastructure|ai data cent(?:er|re)s?|data label(?:ing|ling)|model serving)\b/,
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
    test: /\b(developer (?:tools?|productivity|platform|experience)|devops|code generation|coding assistant|software development (?:platform|tools?|kit)|application development platform|source code|software development kits?|software testing|observability platform|version control|continuous integration)\b/,
  },
  {
    id: "data",
    name: "Data Infrastructure",
    test: /\b(data (?:warehouse|lake|management|engineering|integration|pipelines?|infrastructure|observability|governance)|database|data analytics infrastructure|data catalog|data orchestration|vector search|data streaming|cloud storage|distributed computing)\b/,
  },
  {
    id: "payments",
    name: "Financial Infrastructure",
    test: /\b(payments?|banking infrastructure|digital banking|banking as a service|merchant acquiring|financial infrastructure|card issuing|payment processing)\b/,
  },
  {
    id: "vertical",
    name: "Vertical SaaS",
    test: /\b(vertical saas|legal software|construction software|healthcare management|healthcare software|hospital management|real estate software|legal tech|legaltech|construction management|property management|practice management|medical billing|electronic health records?|fleet management|restaurant management|logistics management|supply chain management|insurance software)\b/,
  },
  {
    id: "workflow",
    name: "Workflow Automation",
    test: /\b(workflow automation|automated workflows?|intelligent automation|process mining|business process management|robotic process automation|low code|no code|workflow management|rpa)\b/,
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
    test: /\b(agentic ai|ai copilots?|ai applications?|ai agents?|ai assistant|conversational ai|generative ai|generative artificial intelligence|chatbots?|ai powered|ai enabled|intelligent assistant|natural language processing)\b/,
  },
  {
    id: "enterprise",
    name: "Enterprise Applications",
    test: /\b(enterprise (?:applications?|software|resource planning|collaboration)|business intelligence|business analytics|document management|collaboration software|business communication|team collaboration|project management|productivity (?:platform|software|tools?)|knowledge management|procurement|communications platform)\b/,
  },
  {
    id: "commerce",
    name: "Commerce Platforms",
    test: /\b(e commerce platforms?|ecommerce platforms?|commerce enablement|order management|retail management|point of sale software)\b/,
  },
  {
    id: "cloud",
    name: "Cloud Operations",
    test: /\b(cloud orchestration|cloud management|cloud monitoring|container orchestration|cloud cost optimization|it service management|cloud migration)\b/,
  },
  {
    id: "other",
    name: "Other Software",
    test: /\b(saas|software as a service|b2b software|business software|cloud based software|software platform)\b/,
  },
  { id: "review", name: "Needs Review" },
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
export function reviewKey(d: Deal) {
  return d.companyId ? "company/" + d.companyId : "deal/" + d.id;
}
export function terms(d: Deal, withDescription = false) {
  const fields = [
    ["Vertical", d.verticals],
    ["Emerging Space", d.spaces],
    ["Keyword", d.keywords],
    ["Description", withDescription ? d.desc : null],
  ] as const;
  return fields.flatMap(([source, text]) =>
    text
      ? text.split(/[,;|\n]/).flatMap((s) => {
          const value = normalize(s);
          return value && !["unknown", "n a", "not available", "none", "undisclosed", "na"].includes(value)
            ? [{ source, text: value }]
            : [];
        })
      : [],
  );
}

export function segmentEvidence(d: Deal) {
  const tokens = terms(d, true);
  const matches = segments.flatMap((rule) => {
    if (!rule.test) return [];
    const hits = tokens.flatMap(({ source, text }) => {
      const term = rule.test?.exec(text)?.[0];
      return term ? [{ source, term }] : [];
    });
    return hits.length ? [{ id: rule.id, name: rule.name, hits }] : [];
  });
  const previous = matches[0]?.id ?? "untagged";
  function priority(match: (typeof matches)[number]) {
    if (match.id === "other") return 0;
    const structured = match.hits.some((h) => h.source !== "Description");
    const broad = match.id === "enterprise" || match.id === "agents";
    return (
      (structured ? 10 : 0) +
      (broad ? 1 : 5) +
      (match.hits.some((h) => h.source === "Vertical" || h.source === "Emerging Space") ? 1 : 0)
    );
  }
  const best = Math.max(...matches.map(priority));
  const candidates = matches.filter((x) => priority(x) === best);
  const first = candidates[0];
  const manual = segments.find((s) => s.id === d.reviewedSegment);
  const specific = matches.filter((x) => x.id !== "other");
  const decision = manual
    ? { id: manual.id, term: "Manual Review", source: "Local Review" }
    : candidates.length > 1
      ? { id: "review", term: null, source: "Competing Product Matches" }
      : first
        ? { id: first.id, ...first.hits[0] }
        : { id: "untagged", term: null, source: "No specific evidence" };
  const strength = manual
    ? "Reviewed"
    : !specific.length
      ? "Limited"
      : specific.length > 1
        ? "Mixed"
        : first.hits.some((h) => h.source !== "Description")
          ? "Strong"
          : "Inferred";
  return { decision, matches, strength, previous };
}
export function classify(d: Deal) {
  return segmentEvidence(d).decision;
}
export function tags(d: Deal) {
  const tokens = terms(d);
  return themes.filter((t) => tokens.some((s) => t.test.test(s.text)));
}
export function tagEvidence(d: Deal) {
  const tokens = terms(d);
  return themes.flatMap((t) => {
    const hit = tokens.find((x) => t.test.test(x.text));
    return hit ? [{ ...hit, id: t.id, name: t.name }] : [];
  });
}
