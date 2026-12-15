import { announcements, type Announcement } from "./announcements";

// Public references only. Never attach deal IDs or change investor rankings from these labels.
export const products: Record<string, string> = {
  OpenAI: "AI models and applications",
  Anthropic: "AI models and safety research",
  xAI: "AI models and applications",
  Databricks: "Data and AI infrastructure",
  Stripe: "Payments infrastructure",
  Waymo: "Autonomous ride services",
  Cursor: "AI coding tools",
  Harvey: "Legal AI software",
  "Figure AI": "Humanoid robotics",
  Abridge: "Clinical documentation",
  "Helion Energy": "Fusion energy",
  "Commonwealth Fusion Systems": "Fusion energy",
  Glean: "Enterprise search",
  Crusoe: "Computing and energy infrastructure",
  "Cerebras Systems": "AI processors",
  "Epic Games": "Games and interactive software",
  SandboxAQ: "AI and quantum technology",
  "SambaNova Systems": "AI computing",
  Mercor: "Talent marketplace",
  "Applied Intuition": "Vehicle software",
  Flexport: "Logistics software and freight",
  "Checkout.com": "Payments infrastructure",
  Celonis: "Process intelligence",
  "Mistral AI": "AI models and applications",
};

export type Line = [label: string, amount: number | null];
export interface Disclosure {
  issuer: string;
  date: string;
  label: string;
  category: "Credit" | "Commitment" | "Liquidity" | "Equity" | "Convertible";
  lines: Line[];
  interpretation: string;
  // Independent reported figures used only to check the specified components in this disclosure.
  control?: { amount: number; indices: number[] };
}

export const disclosures: Disclosure[] = [
  {
    issuer: "Databricks",
    date: "2025-01-22",
    label: "Series J",
    category: "Credit",
    lines: [
      ["Equity", 10000],
      ["Term Loan", 2750],
      ["Unfunded Revolver", 2500],
    ],
    control: { amount: 5250, indices: [1, 2] },
    interpretation:
      "The loan and revolver make up one credit facility. The December target and January close describe the same Series J.",
  },
  {
    issuer: "Databricks",
    date: "2026-02-09",
    label: "Equity Financing",
    category: "Credit",
    lines: [
      ["Approx. Equity", 5000],
      ["Approx. Additional Debt Capacity", 2000],
    ],
    interpretation:
      "Capacity does not establish a draw. Check the December announcement before comparing closes.",
  },
  {
    issuer: "Celonis",
    date: "2022-08-23",
    label: "Series D Extension",
    category: "Credit",
    lines: [
      ["Series D Extension", 400],
      ["Revolver Limit", 600],
    ],
    control: { amount: 1000, indices: [0, 1] },
    interpretation: "The $1B headline includes access to a revolving facility. The draw is undisclosed.",
  },
  {
    issuer: "Crusoe",
    date: "2021-04-26",
    label: "Series B",
    category: "Credit",
    lines: [
      ["Series B Equity", 128],
      ["Project Facility", 40],
    ],
    interpretation: "The project facility sits outside the equity financing.",
  },
  {
    issuer: "Crusoe",
    date: "2022-04-21",
    label: "Series C",
    category: "Credit",
    lines: [
      ["Series C", 350],
      ["Credit Limit", 155],
    ],
    interpretation: "The facilities have a ceiling. Cash drawn is unknown.",
  },
  {
    issuer: "OpenAI",
    date: "2026-02-27",
    label: "Amazon Commitment",
    category: "Commitment",
    lines: [
      ["Initial Investment", 15000],
      ["Conditional Follow-On", 35000],
    ],
    control: { amount: 50000, indices: [0, 1] },
    interpretation:
      "Amazon’s commitment sits inside the February announcement. The second tranche depends on conditions.",
  },
  {
    issuer: "OpenAI",
    date: "2026-03-31",
    label: "Committed Capital",
    category: "Commitment",
    lines: [
      ["Committed Capital", 122000],
      ["Post-Money Valuation", 852000],
    ],
    interpretation:
      "The $730B implied starting valuation equals February’s pre-money figure. Avoid double counting the two announcements.",
  },
  {
    issuer: "Anthropic",
    date: "2026-04-20",
    label: "Amazon Investment",
    category: "Commitment",
    lines: [
      ["Current Investment", 5000],
      ["Future Ceiling", 20000],
    ],
    interpretation: "The $5B is also included in the May Series H. Keep the future ceiling separate.",
  },
  {
    issuer: "Anthropic",
    date: "2026-05-28",
    label: "Series H",
    category: "Commitment",
    lines: [
      ["Round", 65000],
      ["Prior Commitments Included", 15000],
      ["Amazon Within Prior Commitments", 5000],
    ],
    interpretation:
      "These amounts are nested. Subtracting prior commitments leaves $50B outside that group. Cash timing remains unknown.",
  },
  {
    issuer: "Helion Energy",
    date: "2021-11-05",
    label: "Funding",
    category: "Commitment",
    lines: [
      ["Series E Close", 500],
      ["Potential Milestone Funding", 1700],
    ],
    interpretation: "The additional financing depended on performance milestones.",
  },
  {
    issuer: "Applied Intuition",
    date: "2025-06-17",
    label: "Series F and Tender",
    category: "Liquidity",
    lines: [
      ["Combined Headline", 600],
      ["Tender Portion", null],
    ],
    interpretation: "The announcement combines the Series F and a tender. The primary split remains unknown.",
  },
  {
    issuer: "Mercor",
    date: "2026-11-10",
    label: "Series D",
    category: "Liquidity",
    lines: [
      ["Series D Including Tender", 750],
      ["Employee Tender", null],
    ],
    interpretation: "Leave the allocation unresolved until a source separates the tender.",
  },
  {
    issuer: "Stripe",
    date: "2023-03-15",
    label: "Series I Agreements",
    category: "Liquidity",
    lines: [
      ["Lower Bound", 6500],
      ["Employee Liquidity Allocation", null],
    ],
    interpretation:
      "Stripe identified employee liquidity and tax obligations. The stated amount is a lower bound.",
  },
  {
    issuer: "Flexport",
    date: "2024-01-22",
    label: "Convertible Note",
    category: "Convertible",
    lines: [["Uncapped Note", 260]],
    interpretation: "The note does not establish a priced equity valuation.",
  },
  {
    issuer: "Epic Games",
    date: "2022-04-11",
    label: "Equity Investment",
    category: "Equity",
    lines: [
      ["Sony", 1000],
      ["KIRKBI", 1000],
    ],
    control: { amount: 2000, indices: [0, 1] },
    interpretation:
      "Both investor checks are inside the announced round. The announcement disclosed closing conditions.",
  },
];

export function disclosureFor(a: Announcement) {
  return disclosures.find((d) => d.issuer === a.issuer && d.date === a.date && d.label === a.label);
}
export function checkDisclosure(d: Disclosure) {
  const c = d.control;
  if (!c) return null;
  if (!c.indices.length || new Set(c.indices).size !== c.indices.length)
    throw Error("Invalid component selection");
  const sum = c.indices.reduce((n, i) => {
    const amount = d.lines[i]?.[1];
    if (amount == null || !Number.isFinite(amount) || amount < 0) throw Error("Invalid component amount");
    return n + amount;
  }, 0);
  return { sum, valid: sum === c.amount };
}

// Date and issuer are public keys. Include the label on dates with multiple announcements.
type ObservedRole = [name: string, role: string];
export const participantsBySource: Record<string, ObservedRole[]> = {
  "Databricks/2025-01-22": [
    ["Meta", "Strategic Investor"],
    ["JPMorgan Chase", "Credit Lead"],
  ],
  "Celonis/2022-08-23": [["Qatar Investment Authority", "Lead"]],
  "OpenAI/2026-02-27/Amazon Commitment": [["Amazon", "Conditional Commitment"]],
  "Anthropic/2026-04-20": [["Amazon", "Investor"]],
  "Anthropic/2026-05-28": [
    ["Altimeter Capital", "Lead"],
    ["Dragoneer", "Lead"],
    ["Greenoaks", "Lead"],
    ["Sequoia Capital", "Lead"],
    ["GIC", "Co-Lead"],
    ["Coatue", "Co-Lead"],
    ["ICONIQ", "Co-Lead"],
  ],
  "Anthropic/2026-02-12": [
    ["GIC", "Lead"],
    ["Coatue", "Lead"],
  ],
  "Anthropic/2025-09-02": [["ICONIQ", "Lead"]],
  "Anthropic/2023-05-23": [["Spark Capital", "Lead"]],
  "Stripe/2023-03-15": [
    ["Andreessen Horowitz", "Investor"],
    ["Founders Fund", "Investor"],
    ["General Catalyst", "Investor"],
    ["Thrive Capital", "Investor"],
  ],
  "Waymo/2026-02-02": [
    ["Dragoneer Investment Group", "Lead"],
    ["DST Global", "Lead"],
    ["Sequoia Capital", "Lead"],
  ],
  "Cursor/2025-01-16": [
    ["Andreessen Horowitz", "Investor"],
    ["Benchmark", "Investor"],
    ["Thrive Capital", "Investor"],
  ],
  "Harvey/2025-02-12": [["Sequoia", "Lead"]],
  "Harvey/2025-06-23": [
    ["Kleiner Perkins", "Co-Lead"],
    ["Coatue", "Co-Lead"],
  ],
  "Harvey/2026-03-25": [
    ["GIC", "Co-Lead"],
    ["Sequoia", "Co-Lead"],
  ],
  "Crusoe/2021-04-26": [
    ["Valor Equity Partners", "Lead"],
    ["Upper90", "Facility Provider"],
    ["Founders Fund", "Investor"],
  ],
  "Cerebras Systems/2026-02-03": [
    ["Tiger Global", "Lead"],
    ["Benchmark", "Investor"],
  ],
  "Epic Games/2022-04-11": [
    ["Sony", "Investor"],
    ["KIRKBI", "Investor"],
  ],
  "Applied Intuition/2025-06-17": [
    ["Kleiner Perkins", "Co-Lead"],
    ["BlackRock-managed funds and accounts", "Co-Lead"],
  ],
  "Flexport/2019-02-21": [["SoftBank Vision Fund", "Lead"]],
  "Flexport/2024-01-22": [["Shopify", "Note Investor"]],
  "Mercor/2025-10-27": [["Felicis", "Lead"]],
};
const names = new Map([
  ["Sequoia", "Sequoia Capital"],
  ["Dragoneer", "Dragoneer Investment Group"],
  ["a16z", "Andreessen Horowitz"],
  ["QIA", "Qatar Investment Authority"],
]);
export const publicName = (name: string) => names.get(name) ?? name;
export function roles(a: Announcement) {
  const id = a.issuer + "/" + a.date;
  return (participantsBySource[id + "/" + a.label] ?? participantsBySource[id] ?? []).map(
    ([reported, role]) => ({ reported, role, name: publicName(reported) }),
  );
}
export const milestones = [
  {
    issuer: "Stripe",
    date: "2025-02-04",
    event: "Bridge Acquisition Completed",
    note: "Stripe confirmed the acquisition of the stablecoin infrastructure company.",
    url: "https://stripe.com/newsroom/news/stripe-completes-bridge-acquisition",
  },
  {
    issuer: "OpenAI",
    date: "2025-10-28",
    event: "Recapitalization Completed",
    note: "The OpenAI Foundation retained control and held an equity stake in the for-profit company.",
    url: "https://openai.com/index/built-to-benefit-everyone/",
  },
];
export function publicHistory(issuer: string, investor = "") {
  return announcements
    .filter(
      (a) => a.issuer === issuer && (!investor || roles(a).some((r) => r.name === publicName(investor))),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
}
export const publicInvestors = [...new Set(announcements.flatMap((a) => roles(a).map((r) => r.name)))].sort();
