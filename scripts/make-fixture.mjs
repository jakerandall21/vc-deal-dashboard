// Synthetic fixture for local work and tests. Writes ./data/{meta,cubes,deals}.json in the
// shape of src/lib/types.ts. Deterministic (seeded PRNG). Every company, investor and figure
// here is invented: no PitchBook data is read or reproduced.
//
//   node scripts/make-fixture.mjs [--seed N] [--out DIR]
//
// Construction: every deal (about 310,000) is sampled individually with a leaf, stage, geo,
// month and size. The four cubes are margins of that one joint table, so they agree on every
// shared margin by construction. Deals of $100M or more become deal rows, except a few left
// out on purpose (about 4% of leaf-month cells with two or more such deals lose their smallest
// one), so rows are at most the ge100 pivot cell and equal to it in most cells.

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_SEED = 20261214;

export const BRANCHES = [
  ["1", "Software"],
  ["2", "Hardware & semiconductors"],
  ["3", "Fintech & financial services"],
  ["4", "Healthcare & life sciences"],
  ["5", "Consumer"],
  ["6", "Industrials, energy & mobility"],
  ["7", "Business services & other"],
  ["U", "Unclassified"],
];

export const LEAVES = [
  ["1.1", "Infrastructure & developer software"],
  ["1.2", "Business & productivity software"],
  ["1.3", "Vertical & education software"],
  ["1.4", "Other software"],
  ["2.1", "Semiconductors"],
  ["2.2", "Computing & electronic hardware"],
  ["2.3", "Communications & networking"],
  ["3.1", "Fintech software & payments"],
  ["3.2", "Banking & lending"],
  ["3.3", "Insurance"],
  ["3.4", "Capital markets & asset management"],
  ["4.1", "Biotech & pharma"],
  ["4.2", "Medical devices & diagnostics"],
  ["4.3", "Healthcare services"],
  ["4.4", "Healthcare IT"],
  ["4.5", "Other healthcare"],
  ["5.1", "Consumer goods"],
  ["5.2", "Retail & marketplaces"],
  ["5.3", "Media, gaming & social"],
  ["5.4", "Consumer services, travel & hospitality"],
  ["6.1", "Aerospace & defense"],
  ["6.2", "Industrial & manufacturing"],
  ["6.3", "Transportation, logistics & mobility"],
  ["6.4", "Energy & utilities"],
  ["6.5", "Materials, chemicals & agriculture"],
  ["6.6", "Construction & real estate"],
  ["7.1", "Business & professional services"],
  ["7.2", "IT services"],
  ["7.3", "Other business & IT"],
  ["U", "Unclassified"],
];

export const STAGES = [
  ["pre", "Pre-seed & angel"],
  ["seed", "Seed"],
  ["early", "Early stage"],
  ["later", "Later stage"],
];
export const GEOS = [
  ["us", "United States"],
  ["europe", "Europe"],
  ["asia", "Asia"],
  ["row", "Rest of world"],
];
export const BANDS = [
  ["u1", "Under $1M"],
  ["s1_5", "$1M to $5M"],
  ["s5_25", "$5M to $25M"],
  ["b25_50", "$25M to $50M"],
  ["b50_100", "$50M to $100M"],
  ["ge100", "$100M and above"],
];

export const AI_VERTICAL = "Artificial Intelligence & Machine Learning";
export const VERTICALS = [
  AI_VERTICAL,
  "SaaS",
  "Mobile",
  "Big Data",
  "FinTech",
  "Manufacturing",
  "CleanTech",
  "Life Sciences",
  "Mobility Tech",
  "Advanced Manufacturing",
  "Climate Tech",
  "E-Commerce",
  "HealthTech",
  "TMT",
  "Robotics and Drones",
  "CloudTech & DevOps",
  "LOHAS & Wellness",
  "Supply Chain Tech",
  "Autonomous cars",
  "Oncology",
  "Cybersecurity",
  "Industrials",
  "Cryptocurrency/Blockchain",
  "Space Technology",
  "FoodTech",
];

// ---------------------------------------------------------------------------------------
// Shape parameters (synthetic; tuned so totals land near the brief's rough targets)

const FIRST_YEAR = 2019;
const DATA_END = "2026-11";
const PRELIMINARY_FROM = "2026-09";
const FLOOR = 100;

// Small (under $100M) deals: about 303,000.
const SMALL_TOTAL = 303000;
const SMALL_YEAR_W = { 2019: 1.0, 2020: 0.98, 2021: 1.32, 2022: 1.12, 2023: 0.86, 2024: 0.84, 2025: 0.86, 2026: 0.82 };
// Deals of $100M or more: about 7,250 sampled, about 7,000 kept as rows.
const BIG_TOTAL = 7250;
const BIG_YEAR_W = { 2019: 0.9, 2020: 1.0, 2021: 1.8, 2022: 1.3, 2023: 0.75, 2024: 0.85, 2025: 0.95, 2026: 0.9 };
// Reporting lag in the last three (preliminary) months.
const PRELIM_DAMP = [0.9, 0.8, 0.68];

// Band mix and size range ($M, log-uniform inside the band) for small deals.
const SMALL_BANDS = [
  { band: 0, p: 0.40, lo: 0.05, hi: 1 },
  { band: 1, p: 0.33, lo: 1, hi: 5 },
  { band: 2, p: 0.21, lo: 5, hi: 25 },
  { band: 3, p: 0.046, lo: 25, hi: 50 },
  { band: 4, p: 0.014, lo: 50, hi: 99.99 },
];
// Stage mix per band (pre, seed, early, later).
const STAGE_W = [
  [0.45, 0.45, 0.1, 0],
  [0.15, 0.6, 0.25, 0],
  [0, 0.2, 0.65, 0.15],
  [0, 0, 0.5, 0.5],
  [0, 0, 0.35, 0.65],
  [0, 0.02, 0.25, 0.73],
];
const GEO_W_SMALL = [0.45, 0.2, 0.2, 0.15];
const GEO_W_BIG = [0.6, 0.14, 0.17, 0.09];

const LEAF_W = {
  "1.1": 5, "1.2": 11, "1.3": 4, "1.4": 3,
  "2.1": 1.5, "2.2": 2, "2.3": 1.2,
  "3.1": 5, "3.2": 1.5, "3.3": 1, "3.4": 1.5,
  "4.1": 6, "4.2": 4, "4.3": 3, "4.4": 3, "4.5": 1,
  "5.1": 5, "5.2": 4, "5.3": 4, "5.4": 3,
  "6.1": 1, "6.2": 2.5, "6.3": 3, "6.4": 3, "6.5": 2, "6.6": 2.5,
  "7.1": 4, "7.2": 2, "7.3": 2,
  U: 0.6,
};
// Share of $100M+ deals that land in leaf 1.2, by year (the rest follow LEAF_W).
const BIG_12_SHARE = { 2019: 0.2, 2020: 0.21, 2021: 0.22, 2022: 0.25, 2023: 0.31, 2024: 0.39, 2025: 0.49, 2026: 0.56 };

// Probability that a company carries the AI vertical, by leaf.
const AI_P = { "1.1": 0.55, "1.2": 0.88, "1.3": 0.4, "1.4": 0.35, "2.1": 0.45, "2.2": 0.3, "4.1": 0.25, "4.4": 0.5, "6.1": 0.3, "6.3": 0.35, "3.1": 0.25 };
const AI_P_DEFAULT = 0.15;

// A handful of very large single rounds ($M). Synthetic values.
const MEGA = [
  { ym: "2025-03", leaf: "1.2", size: 37250.0, ai: true },
  { ym: "2025-06", leaf: "1.2", size: 14320.5, ai: true },
  { ym: "2025-10", leaf: "1.1", size: 10870.25, ai: true },
  { ym: "2026-02", leaf: "1.2", size: 28640.0, ai: true },
  { ym: "2026-05", leaf: "1.2", size: 16180.75, ai: true },
  { ym: "2026-08", leaf: "1.2", size: 12455.0, ai: true },
  { ym: "2026-07", leaf: "6.1", size: 10215.5, ai: false },
];

// Vertical pools by branch (company attributes, besides the AI tag).
const BRANCH_VERTICALS = {
  1: ["SaaS", "CloudTech & DevOps", "Cybersecurity", "Big Data", "Mobile"],
  2: ["TMT", "Advanced Manufacturing", "Robotics and Drones", "Big Data"],
  3: ["FinTech", "Cryptocurrency/Blockchain", "SaaS", "Mobile"],
  4: ["Life Sciences", "HealthTech", "Oncology", "LOHAS & Wellness"],
  5: ["E-Commerce", "LOHAS & Wellness", "FoodTech", "Mobile"],
  6: ["Manufacturing", "CleanTech", "Climate Tech", "Mobility Tech", "Autonomous cars", "Space Technology", "Robotics and Drones", "Supply Chain Tech", "Industrials", "Advanced Manufacturing"],
  7: ["SaaS", "Supply Chain Tech", "TMT", "Big Data"],
  U: ["TMT", "Mobile"],
};

const CODE_NAMES = {
  "1.1": ["Software development applications", "Database software", "Network management software"],
  "1.2": ["Business/productivity software", "Application software"],
  "1.3": ["Vertical market software", "Educational software"],
  "1.4": ["Software (other)", "Multimedia and design software"],
  "2.1": ["Semiconductors"],
  "2.2": ["Computers, parts and peripherals", "Electronic equipment"],
  "2.3": ["Communications and networking", "Wireless communications equipment"],
  "3.1": ["Financial software", "Transaction processing"],
  "3.2": ["Specialized finance", "Consumer finance"],
  "3.3": ["Insurance brokers", "Life and health insurance"],
  "3.4": ["Asset management", "Brokerage"],
  "4.1": ["Biotechnology", "Drug discovery", "Pharmaceuticals"],
  "4.2": ["Diagnostic equipment", "Surgical devices"],
  "4.3": ["Outpatient services", "Clinics/outpatient services"],
  "4.4": ["Healthcare technology systems", "Medical records systems"],
  "4.5": ["Healthcare (other)"],
  "5.1": ["Food products", "Apparel and accessories"],
  "5.2": ["Internet retail", "Specialty retail"],
  "5.3": ["Entertainment software", "Social/platform software"],
  "5.4": ["Hotels and resorts", "Educational and training services (B2C)"],
  "6.1": ["Aerospace and defense"],
  "6.2": ["Industrial supplies and parts", "Machinery (B2B)"],
  "6.3": ["Automotive", "Logistics"],
  "6.4": ["Energy production", "Energy storage"],
  "6.5": ["Chemicals and gases", "Agricultural chemicals"],
  "6.6": ["Construction and engineering", "Real estate services (B2B)"],
  "7.1": ["Consulting services (B2B)", "Human capital services"],
  "7.2": ["IT consulting and outsourcing"],
  "7.3": ["Business products and services (other)"],
  U: ["(no industry code)"],
};

const NAME_A = ["Northwind", "Bluefield", "Copperline", "Driftwood", "Eastgate", "Fernway", "Glasshouse", "Halcyon", "Ironbark", "Juniper", "Kestrel", "Lanternfish", "Meridale", "Nightjar", "Oakridge", "Pinecrest", "Quillon", "Redfern", "Saltmarsh", "Tidewater", "Umberly", "Vantor", "Westbrook", "Yarrow", "Zephyrine"];
const NAME_B = ["Labs", "Systems", "Works", "Analytics", "Bio", "Robotics", "Networks", "Health", "Dynamics", "Cloud", "Logic", "Materials", "Energy", "Foods", "Studio"];
const INV_A = ["Granite", "Harbor", "Summit", "Cedar", "Atlas", "Beacon", "Crescent", "Delta", "Ember", "Fjord", "Gable", "Heron"];
const INV_B = ["Ventures", "Partners", "Capital", "Growth", "Fund"];
const CITIES = [
  [["San Francisco", "United States"], ["New York", "United States"], ["Boston", "United States"], ["Austin", "United States"], ["Seattle", "United States"]],
  [["London", "United Kingdom"], ["Berlin", "Germany"], ["Paris", "France"], ["Stockholm", "Sweden"], ["Amsterdam", "Netherlands"]],
  [["Beijing", "China"], ["Shanghai", "China"], ["Bengaluru", "India"], ["Singapore", "Singapore"], ["Tokyo", "Japan"]],
  [["Toronto", "Canada"], ["Sao Paulo", "Brazil"], ["Tel Aviv", "Israel"], ["Sydney", "Australia"], ["Dubai", "United Arab Emirates"]],
];
const KEYWORDS = ["workflow automation", "analytics", "developer tools", "data platform", "payments", "diagnostics", "therapeutics", "marketplace", "logistics", "batteries", "satellites", "robotics", "compliance", "security", "agents", "foundation models", "inference", "design tools", "collaboration", "supply chain"];

// ---------------------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickW(rnd, weights) {
  let s = 0;
  for (const w of weights) s += w;
  let r = rnd() * s;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}

function monthsList() {
  const out = [];
  for (let y = FIRST_YEAR; ; y++) {
    for (let m = 1; m <= 12; m++) {
      const ym = `${y}-${String(m).padStart(2, "0")}`;
      out.push(ym);
      if (ym === DATA_END) return out;
    }
  }
}

const round2 = (x) => Math.round(x * 100) / 100;

/** Build the fixture in memory. Returns { meta, cubes, deals }. */
export function makeFixture(seed = DEFAULT_SEED) {
  const rnd = mulberry32(seed);
  const months = monthsList();
  const M = months.length;
  const L = LEAVES.length;
  const S = STAGES.length;
  const G = GEOS.length;
  const B = BANDS.length;
  const prelimIdx = months.indexOf(PRELIMINARY_FROM);
  const leafIds = LEAVES.map((l) => l[0]);
  const leafIdx = (id) => leafIds.indexOf(id);
  const branchOfLeaf = (id) => (id === "U" ? "U" : id.split(".")[0]);
  const yearOf = (m) => Number(months[m].slice(0, 4));
  const damp = (m) => (m >= prelimIdx ? PRELIM_DAMP[m - prelimIdx] ?? 1 : 1);

  // Joint table: month x leaf x stage x geo x band. Capital in integer cents (exact sums).
  const cellCount = M * L * S * G * B;
  const jn = new Int32Array(cellCount);
  const jc = new Float64Array(cellCount);
  const cell = (m, l, s, g, b) => (((m * L + l) * S + s) * G + g) * B + b;

  // Code map accumulators.
  const codeAcc = new Map();
  const addCode = (code, leafId, cents) => {
    const a = codeAcc.get(code) ?? { code, leaf: leafId, deals: 0, cents: 0 };
    a.deals += 1;
    a.cents += cents;
    codeAcc.set(code, a);
  };
  const pickCode = (leafId) => {
    const list = CODE_NAMES[leafId];
    return list[Math.floor(rnd() * list.length)];
  };

  // ---- small deals ----------------------------------------------------------------------
  const leafW = leafIds.map((id) => LEAF_W[id]);
  const smallW = months.map((ym, m) => (SMALL_YEAR_W[yearOf(m)] / 12) * damp(m));
  const smallWSum = smallW.reduce((a, b) => a + b, 0);
  for (let m = 0; m < M; m++) {
    const target = (SMALL_TOTAL * smallW[m]) / smallWSum;
    const count = Math.round(target * (0.94 + rnd() * 0.12));
    for (let k = 0; k < count; k++) {
      const bi = pickW(rnd, SMALL_BANDS.map((x) => x.p));
      const band = SMALL_BANDS[bi];
      const l = pickW(rnd, leafW);
      const s = pickW(rnd, STAGE_W[band.band]);
      const g = pickW(rnd, GEO_W_SMALL);
      const size = round2(Math.exp(Math.log(band.lo) + rnd() * (Math.log(band.hi) - Math.log(band.lo))));
      const cents = Math.round(size * 100);
      const c = cell(m, l, s, g, band.band);
      jn[c] += 1;
      jc[c] += cents;
      addCode(pickCode(leafIds[l]), leafIds[l], cents);
    }
  }

  // ---- companies and $100M+ deals -------------------------------------------------------
  const companies = [];
  const byLeafCompanies = leafIds.map(() => []);
  const nameNums = [];
  for (let i = 1; i <= 9999; i++) nameNums.push(i);
  for (let i = nameNums.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [nameNums[i], nameNums[j]] = [nameNums[j], nameNums[i]];
  }
  let nameCursor = 0;

  function newCompany(l, forceAi) {
    const leafId = leafIds[l];
    const g = pickW(rnd, GEO_W_BIG);
    const [city, country] = CITIES[g][Math.floor(rnd() * CITIES[g].length)];
    const num = String(nameNums[nameCursor++ % nameNums.length]).padStart(4, "0");
    const name = `${NAME_A[Math.floor(rnd() * NAME_A.length)]} ${NAME_B[Math.floor(rnd() * NAME_B.length)]} ${num}`;
    const ai = forceAi ?? rnd() < (AI_P[leafId] ?? AI_P_DEFAULT);
    const pool = BRANCH_VERTICALS[branchOfLeaf(leafId)];
    const vs = new Set();
    if (ai) vs.add(AI_VERTICAL);
    const extra = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < extra; i++) vs.add(pool[Math.floor(rnd() * pool.length)]);
    const kw = new Set();
    const nk = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < nk; i++) kw.add(KEYWORDS[Math.floor(rnd() * KEYWORDS.length)]);
    if (ai) kw.add("machine learning");
    const id = `${10000 + companies.length * 7 + Math.floor(rnd() * 7)}-${String(Math.floor(rnd() * 100)).padStart(2, "0")}`;
    const co = {
      id,
      name,
      leaf: l,
      geo: g,
      city,
      country,
      founded: 2005 + Math.floor(rnd() * 18),
      website: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`,
      verticals: [...vs].join(", "),
      keywords: [...kw].join(", "),
      code: pickCode(leafId),
      desc: `Synthetic company in ${LEAVES[l][1].toLowerCase()}. Works on ${[...kw].slice(0, 2).join(" and ")}.`,
      raisedBefore: round2(5 + rnd() * 120),
      raised: 0,
      lastM: -99,
      lastStage: 0,
    };
    companies.push(co);
    byLeafCompanies[l].push(co);
    return co;
  }

  function investors(n) {
    const out = new Set();
    while (out.size < n) out.add(`${INV_A[Math.floor(rnd() * INV_A.length)]} ${INV_B[Math.floor(rnd() * INV_B.length)]} ${String(1 + Math.floor(rnd() * 40)).padStart(2, "0")}`);
    return [...out];
  }

  const SERIES = { 1: ["Seed"], 2: ["Series A", "Series B"], 3: ["Series C", "Series D", "Series E", "Series F"] };
  const TYPES = { 0: "Angel (individual)", 1: "Seed Round", 2: "Early Stage VC", 3: "Later Stage VC" };
  let dealSeq = 0;
  const bigDeals = [];

  function makeDeal(m, co, size, stage) {
    const day = 1 + Math.floor(rnd() * 28);
    const date = `${months[m]}-${String(day).padStart(2, "0")}`;
    const inv = investors(2 + Math.floor(rnd() * 6));
    const leads = inv.slice(0, 1 + Math.floor(rnd() * 2));
    const post = rnd() < 0.7 ? round2(size * (4 + rnd() * 8)) : null;
    co.raised = round2(co.raised + size);
    dealSeq += 1;
    const sList = SERIES[stage];
    const d = {
      id: `${100000 + dealSeq * 13 + Math.floor(rnd() * 13)}-${String(Math.floor(rnd() * 100)).padStart(2, "0")}T`,
      companyId: co.id,
      company: co.name,
      date,
      m,
      size,
      est: rnd() < 0.04,
      type: TYPES[stage],
      stage,
      series: sList && rnd() < 0.85 ? sList[Math.floor(rnd() * sList.length)] : null,
      post,
      pre: post !== null ? round2(post - size) : null,
      leaf: co.leaf,
      code: co.code,
      geo: co.geo,
      country: co.country,
      city: co.city,
      leads: leads.join(", "),
      investors: inv.join(", "),
      desc: co.desc,
      synopsis: `Synthetic round of ${size.toFixed(0)} million dollars.`,
      website: co.website,
      founded: co.founded,
      verticals: co.verticals,
      raisedToDate: round2(co.raisedBefore + co.raised),
      spaces: null,
      keywords: co.keywords,
    };
    co.lastM = m;
    co.lastStage = stage;
    return d;
  }

  const bigW = months.map((ym, m) => (BIG_YEAR_W[yearOf(m)] / 12) * damp(m));
  const bigWSum = bigW.reduce((a, b) => a + b, 0);
  const otherLeafW = leafIds.map((id) => (id === "1.2" ? 0 : id === "1.1" ? LEAF_W[id] * 1.6 : id === "4.1" ? LEAF_W[id] * 1.3 : LEAF_W[id]));
  const megaByMonth = new Map(MEGA.map((x) => [x.ym, []]));
  for (const x of MEGA) megaByMonth.get(x.ym).push(x);

  for (let m = 0; m < M; m++) {
    const count = Math.round(((BIG_TOTAL * bigW[m]) / bigWSum) * (0.9 + rnd() * 0.2));
    const share12 = BIG_12_SHARE[yearOf(m)];
    const planned = [];
    for (let k = 0; k < count; k++) {
      const l = rnd() < share12 ? leafIdx("1.2") : pickW(rnd, otherLeafW);
      // Truncated Pareto from the floor, alpha 1.4, capped well under $10B.
      let size;
      do size = FLOOR / Math.pow(1 - rnd(), 1 / 1.4);
      while (size > 8500);
      planned.push({ l, size: round2(size), ai: null });
    }
    for (const x of megaByMonth.get(months[m]) ?? []) planned.push({ l: leafIdx(x.leaf), size: x.size, ai: x.ai });
    for (const p of planned) {
      const pool = byLeafCompanies[p.l].filter((c) => c.lastM <= m - 4 && (p.ai === null || p.ai === c.verticals.includes(AI_VERTICAL)));
      let co;
      if (p.ai !== null && p.size > 10000) {
        // Very large rounds go to the existing company with the most raised so far, when there is one.
        co = pool.sort((a, b) => b.raised - a.raised)[0] ?? newCompany(p.l, p.ai);
      } else co = pool.length && rnd() < 0.3 ? pool[Math.floor(rnd() * pool.length)] : newCompany(p.l, p.ai ?? undefined);
      const st = Math.max(co.lastStage, pickW(rnd, STAGE_W[5]));
      bigDeals.push(makeDeal(m, co, p.size, st));
    }
  }

  // ---- joint table from $100M+ deals, then rows (some deliberately left out) -----------
  const ge100 = B - 1;
  for (const d of bigDeals) {
    const cents = Math.round(d.size * 100);
    const c = cell(d.m, d.leaf, d.stage, d.geo, ge100);
    jn[c] += 1;
    jc[c] += cents;
    addCode(d.code, leafIds[d.leaf], cents);
  }
  const byLeafMonth = new Map();
  for (const d of bigDeals) {
    const k = d.leaf * M + d.m;
    const arr = byLeafMonth.get(k) ?? [];
    arr.push(d);
    byLeafMonth.set(k, arr);
  }
  const dropped = new Set();
  for (const k of [...byLeafMonth.keys()].sort((a, b) => a - b)) {
    const arr = byLeafMonth.get(k);
    if (arr.length >= 2 && rnd() < 0.04) {
      const smallest = arr.reduce((a, b) => (b.size < a.size ? b : a));
      if (smallest.size < 1000) dropped.add(smallest.id);
    }
  }
  const deals = bigDeals.filter((d) => !dropped.has(d.id)).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  // ---- cubes ----------------------------------------------------------------------------
  function margin(dims) {
    // dims: subset of ["leaf","stage","geo","band"]
    const sizes = { leaf: L, stage: S, geo: G, band: B };
    const acc = new Map();
    for (let m = 0; m < M; m++)
      for (let l = 0; l < L; l++)
        for (let s = 0; s < S; s++)
          for (let g = 0; g < G; g++)
            for (let b = 0; b < B; b++) {
              const c = cell(m, l, s, g, b);
              if (jn[c] === 0) continue;
              const v = { leaf: l, stage: s, geo: g, band: b };
              let key = m;
              for (const d of dims) key = key * sizes[d] + v[d];
              const a = acc.get(key);
              if (a) {
                a.n += jn[c];
                a.cents += jc[c];
              } else acc.set(key, { m, v, n: jn[c], cents: jc[c] });
            }
    const keys = [...acc.keys()].sort((a, b) => a - b);
    const out = { dims, m: [], n: [], cap: [] };
    for (const d of dims) out[d] = [];
    for (const k of keys) {
      const a = acc.get(k);
      out.m.push(a.m);
      out.n.push(a.n);
      out.cap.push(a.cents / 100);
      for (const d of dims) out[d].push(a.v[d]);
    }
    return out;
  }
  const cubes = {
    it: margin(["leaf", "stage"]),
    ig: margin(["leaf", "geo"]),
    is: margin(["leaf", "band"]),
    tgs: margin(["stage", "geo", "band"]),
  };

  // ---- checks (computed, not asserted) --------------------------------------------------
  const tot = (c) => ({ n: c.n.reduce((a, b) => a + b, 0), cap: round2(c.cap.reduce((a, b) => a + b, 0)) });
  const cubeTotals = Object.fromEntries(Object.entries(cubes).map(([k, c]) => [k, tot(c)]));
  const totalsAgree = Object.values(cubeTotals).every((t) => t.n === cubeTotals.it.n && Math.abs(t.cap - cubeTotals.it.cap) < 0.01);

  // Rows at most the leaf ge100 pivot cell, per leaf and month.
  const isCell = new Map();
  cubes.is.m.forEach((m, i) => {
    if (cubes.is.band[i] === ge100) isCell.set(cubes.is.leaf[i] * M + m, { n: cubes.is.n[i], cap: cubes.is.cap[i] });
  });
  const rowCell = new Map();
  for (const d of deals) {
    const k = d.leaf * M + d.m;
    const a = rowCell.get(k) ?? { n: 0, cents: 0 };
    a.n += 1;
    a.cents += Math.round(d.size * 100);
    rowCell.set(k, a);
  }
  let within = true;
  let equalCells = 0;
  for (const [k, r] of rowCell) {
    const p = isCell.get(k);
    if (!p || r.n > p.n || r.cents > Math.round(p.cap * 100)) within = false;
    else if (r.n === p.n && r.cents === Math.round(p.cap * 100)) equalCells += 1;
  }
  const itCells = new Set(cubes.it.m.map((m, i) => `${m}|${cubes.it.leaf[i]}|${cubes.it.stage[i]}`));
  const igCells = new Set(cubes.ig.m.map((m, i) => `${m}|${cubes.ig.leaf[i]}|${cubes.ig.geo[i]}`));
  const rowsInCells = deals.every((d) => itCells.has(`${d.m}|${d.leaf}|${d.stage}`) && igCells.has(`${d.m}|${d.leaf}|${d.geo}`));

  const codeMap = [...codeAcc.values()]
    .map((c) => ({ code: c.code, leaf: c.leaf, rule: c.leaf === "U" ? "no industry code" : "code lookup", deals: c.deals, cap: c.cents / 100 }))
    .sort((a, b) => b.cap - a.cap);

  const meta = {
    title: "Venture deal activity (synthetic fixture)",
    runId: `fixture-${seed}`,
    dataEnd: DATA_END,
    pulledOn: "2026-12-01",
    months,
    preliminaryFrom: PRELIMINARY_FROM,
    branches: BRANCHES.map(([id, name]) => ({ id, name })),
    leaves: LEAVES.map(([id, name]) => ({ id, name, branch: branchOfLeaf(id) })),
    stages: STAGES.map(([id, name]) => ({ id, name })),
    geos: GEOS.map(([id, name]) => ({ id, name })),
    bands: BANDS.map(([id, name]) => ({ id, name })),
    universe: "Synthetic fixture for development and tests: invented venture deals with a disclosed size, January 2019 to November 2026. Not PitchBook data.",
    checks: [
      { id: "synthetic", name: "Synthetic data", status: "flag", detail: `Generated by scripts/make-fixture.mjs with seed ${seed}. Companies, investors and figures are invented.` },
      { id: "cube-totals", name: "Cube totals agree", status: totalsAgree ? "pass" : "fail", detail: `All four cubes total ${cubeTotals.it.n} deals and ${cubeTotals.it.cap} $M.` },
      { id: "rows-within-pivot", name: "Deal rows within the $100M and above pivot", status: within ? "pass" : "fail", detail: `Rows are at most the leaf pivot cell in every leaf and month; equal in ${equalCells} of ${rowCell.size} cells.` },
      { id: "rows-in-cells", name: "Deal rows match cube cells", status: rowsInCells ? "pass" : "fail", detail: "Every row's leaf, stage, geography and month is a stored cube cell." },
    ],
    codeMap,
    dealFloor: FLOOR,
    cubeTotals,
    notes: [
      "This is a synthetic fixture. Every company, investor and number is invented.",
      `${dropped.size} deals of $100M or more are counted in the cubes but left out of the deal rows on purpose, to exercise the gap between rows and pivots.`,
    ],
  };
  return { meta, cubes, deals };
}

function main() {
  const args = process.argv.slice(2);
  const get = (k) => {
    const i = args.indexOf(k);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const seed = get("--seed") ? Number(get("--seed")) : DEFAULT_SEED;
  const out = path.resolve(get("--out") ?? "data");
  const t0 = Date.now();
  const { meta, cubes, deals } = makeFixture(seed);
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, "meta.json"), JSON.stringify(meta));
  writeFileSync(path.join(out, "cubes.json"), JSON.stringify(cubes));
  writeFileSync(path.join(out, "deals.json"), JSON.stringify(deals));
  const t = meta.cubeTotals.it;
  console.log(`Fixture written to ${out} in ${Date.now() - t0} ms: ${t.n} deals, $${(t.cap / 1000).toFixed(1)}B, ${deals.length} deal rows.`);
  for (const c of meta.checks) console.log(`  ${c.status.padEnd(4)} ${c.name}: ${c.detail}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
