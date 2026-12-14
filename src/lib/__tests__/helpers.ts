import type { Cubes, CubeColumns, Deal, Dim, Meta } from "../types";
import { createDataset, type Dataset } from "../dataset";
import { defaultGlobalState, type GlobalState } from "../urlState";
// The fixture generator is plain JS; its return value matches src/lib/types.ts.
import { makeFixture } from "../../../scripts/make-fixture.mjs";

let cached: Dataset | null = null;

/** The generated fixture (same seed and code as `npm run fixture`), built once per test file. */
export function fixture(): Dataset {
  if (!cached) {
    const f = makeFixture() as unknown as { meta: Meta; cubes: Cubes; deals: Deal[] };
    cached = createDataset(f.meta, f.cubes, f.deals);
  }
  return cached;
}

/** Default global state for a dataset with overrides. */
export function st(ds: Dataset, patch: Partial<GlobalState> = {}): GlobalState {
  return { ...defaultGlobalState(ds.meta), ...patch };
}

/** Direct sum over one cube with a row predicate (independent of the library). */
export function cubeSum(c: CubeColumns, pred: (i: number) => boolean): { cap: number; n: number } {
  let cap = 0;
  let n = 0;
  for (let i = 0; i < c.m.length; i++)
    if (pred(i)) {
      cap += c.cap[i];
      n += c.n[i];
    }
  return { cap, n };
}

export const close = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

// ---- tiny hand-built dataset -----------------------------------------------------------

export interface Cell {
  m: number;
  leaf: number;
  stage: number;
  geo: number;
  band: number;
  n: number;
  cap: number;
}

/** Build the four cubes as margins of a list of joint cells. */
export function cubesFrom(cells: Cell[]): Cubes {
  const margin = (dims: Dim[]): CubeColumns => {
    const acc = new Map<string, Cell>();
    for (const c of cells) {
      const k = [c.m, ...dims.map((d) => c[d])].join("|");
      const a = acc.get(k);
      if (a) {
        a.n += c.n;
        a.cap += c.cap;
      } else acc.set(k, { ...c });
    }
    const out: CubeColumns = { dims, m: [], n: [], cap: [] };
    for (const d of dims) out[d] = [];
    for (const a of acc.values()) {
      out.m.push(a.m);
      out.n.push(a.n);
      out.cap.push(a.cap);
      for (const d of dims) out[d]!.push(a[d]);
    }
    return out;
  };
  return { it: margin(["leaf", "stage"]), ig: margin(["leaf", "geo"]), is: margin(["leaf", "band"]), tgs: margin(["stage", "geo", "band"]) };
}

const months = (n: number) => Array.from({ length: n }, (_, i) => `${2019 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);

/** Meta for the tiny dataset: 2 branches + U, 3 leaves + U, 24 months (2019-01..2020-12). */
export function tinyMeta(): Meta {
  const ms = months(24);
  return {
    title: "tiny",
    runId: "tiny",
    dataEnd: ms[ms.length - 1],
    pulledOn: "2021-01-05",
    months: ms,
    preliminaryFrom: "2020-11",
    branches: [
      { id: "1", name: "Software" },
      { id: "2", name: "Hardware & semiconductors" },
      { id: "U", name: "Unclassified" },
    ],
    leaves: [
      { id: "1.1", name: "Infrastructure & developer software", branch: "1" },
      { id: "1.2", name: "Business & productivity software", branch: "1" },
      { id: "2.1", name: "Semiconductors", branch: "2" },
      { id: "U", name: "Unclassified", branch: "U" },
    ],
    stages: [
      { id: "pre", name: "Pre-seed & angel" },
      { id: "seed", name: "Seed" },
      { id: "early", name: "Early stage" },
      { id: "later", name: "Later stage" },
    ],
    geos: [
      { id: "us", name: "United States" },
      { id: "europe", name: "Europe" },
      { id: "asia", name: "Asia" },
      { id: "row", name: "Rest of world" },
    ],
    bands: [
      { id: "u1", name: "Under $1M" },
      { id: "s1_5", name: "$1M to $5M" },
      { id: "s5_25", name: "$5M to $25M" },
      { id: "b25_50", name: "$25M to $50M" },
      { id: "b50_100", name: "$50M to $100M" },
      { id: "ge100", name: "$100M and above" },
    ],
    universe: "tiny",
    checks: [],
    codeMap: [],
    dealFloor: 100,
    cubeTotals: {},
    notes: [],
  };
}

const AI = "Artificial Intelligence & Machine Learning";

/** A deal row with defaults. */
export function row(p: Partial<Deal> & Pick<Deal, "id" | "companyId" | "m" | "size" | "leaf">, meta: Meta): Deal {
  return {
    company: `Company ${p.companyId}`,
    date: `${meta.months[p.m]}-15`,
    est: false,
    type: "Later Stage VC",
    stage: 3,
    series: "Series C",
    post: null,
    pre: null,
    code: "code",
    geo: 0,
    country: "United States",
    city: "Austin",
    leads: "Lead Fund 01",
    investors: "Lead Fund 01, Other Fund 02",
    desc: null,
    synopsis: null,
    website: null,
    founded: 2015,
    verticals: "SaaS",
    raisedToDate: null,
    ...p,
  };
}

/**
 * Tiny dataset. Rows (all ge100, later stage):
 *  d1 leaf 1.2 m=14 size 900 AI, us      d2 leaf 1.2 m=14 size 300 other, europe
 *  d3 leaf 1.2 m=20 size 150 AI, us      d4 leaf 1.1 m=3  size 120 AI (company c1, round 1)
 *  d5 leaf 1.1 m=16 size 400 AI (company c1, round 2)
 *  d6 leaf 2.1 m=5  size 250 other, asia, early stage
 * Pivot ge100 cells equal the rows, so rows and pivot agree exactly. Small deals sit in
 * other bands. `negative: true` adds a row in leaf 2.1 month 7 (2019-08) with no pivot cell behind
 * it, so the under-floor residual is negative there.
 */
export function tiny(opts: { negative?: boolean; rows?: boolean } = {}): Dataset {
  const meta = tinyMeta();
  const deals: Deal[] = [
    row({ id: "d1", companyId: "c2", m: 14, size: 900, leaf: 1, verticals: `${AI}, SaaS` }, meta),
    row({ id: "d2", companyId: "c3", m: 14, size: 300, leaf: 1, geo: 1, country: "Germany", city: "Berlin", verticals: "SaaS, FinTech" }, meta),
    row({ id: "d3", companyId: "c4", m: 20, size: 150, leaf: 1, verticals: AI }, meta),
    row({ id: "d4", companyId: "c1", m: 3, size: 120, leaf: 0, verticals: `${AI}, CloudTech & DevOps`, series: "Series B", stage: 2, type: "Early Stage VC" }, meta),
    row({ id: "d5", companyId: "c1", m: 16, size: 400, leaf: 0, verticals: `${AI}, CloudTech & DevOps` }, meta),
    row({ id: "d6", companyId: "c5", m: 5, size: 250, leaf: 2, geo: 2, stage: 2, type: "Early Stage VC", country: "Japan", city: "Tokyo", verticals: "TMT" }, meta),
  ];
  const cells: Cell[] = deals.map((d) => ({ m: d.m, leaf: d.leaf, stage: d.stage!, geo: d.geo, band: 5, n: 1, cap: d.size }));
  // Small deals: each leaf, a few months, several bands.
  for (let m = 0; m < 24; m += 2)
    for (let leaf = 0; leaf < 4; leaf++) {
      cells.push({ m, leaf, stage: 1, geo: (m / 2) % 4, band: 1, n: 3 + leaf, cap: 6 + leaf + m / 10 });
      cells.push({ m, leaf, stage: 2, geo: leaf % 4, band: 3, n: 1, cap: 30 + m });
    }
  if (opts.negative) deals.push(row({ id: "d7", companyId: "c6", m: 7, size: 110, leaf: 2, verticals: "TMT" }, meta));
  const cubes = cubesFrom(cells);
  return createDataset(meta, cubes, opts.rows === false ? null : deals);
}
