// Data contract between the pipeline (pipeline/build_app_data.py) and the app.

export type Dim = "leaf" | "stage" | "geo" | "band";
export type Measure = "cap" | "n";

export interface Leaf {
  id: string;
  name: string;
  branch: string;
}
export interface Branch {
  id: string;
  name: string;
}
export interface Label {
  id: string;
  name: string;
}

export interface Check {
  id: string;
  name: string;
  status: "pass" | "flag" | "fail";
  detail: string;
}

export interface CubeColumns {
  dims: Dim[];
  // Column arrays: one entry per stored row. Dim columns hold indexes into meta lists.
  m: number[]; // month index into meta.months
  n: number[];
  cap: number[]; // $M
  leaf?: number[];
  stage?: number[];
  geo?: number[];
  band?: number[];
}

export interface Meta {
  title: string;
  runId: string;
  dataEnd: string; // YYYY-MM
  pulledOn: string; // YYYY-MM-DD
  months: string[]; // YYYY-MM
  preliminaryFrom: string; // YYYY-MM, months at or after are preliminary
  branches: Branch[];
  leaves: Leaf[];
  stages: Label[];
  geos: Label[];
  bands: Label[];
  universe: string;
  checks: Check[];
  codeMap: { code: string; leaf: string; rule: string; deals: number; cap: number }[];
  dealFloor: number; // $M, rows complete at or above
  cubeTotals: Record<string, { n: number; cap: number }>;
  notes: string[];
}

export interface Cubes {
  it: CubeColumns;
  ig: CubeColumns;
  is: CubeColumns;
  tgs: CubeColumns;
}

export interface Deal {
  reviewedSegment?: string; // local to this site, snapshot and taxonomy version
  id: string;
  companyId: string;
  company: string;
  date: string; // YYYY-MM-DD
  m: number; // month index
  size: number; // $M
  est: boolean;
  type: string;
  stage: number | null; // null when PitchBook's primary type is outside the 8 VC types
  series: string | null;
  post: number | null;
  pre: number | null;
  leaf: number;
  code: string;
  geo: number;
  country: string | null;
  city: string | null;
  leads: string | null;
  investors: string | null;
  desc: string | null;
  synopsis: string | null;
  website: string | null;
  founded: number | null;
  verticals: string | null;
  raisedToDate: number | null;
  spaces?: string | null; // PitchBook Emerging Spaces
  keywords?: string | null;
}

export interface Filters {
  omit?: string[]; // Explicit compound IDs. Applied only by the custom lens.
  compareFrom?: number;
  from: number; // month index inclusive
  to: number; // month index inclusive
  gran: "month" | "quarter" | "year";
  measure: Measure;
  branch: string | null;
  leaf: string | null;
  stage: number | null;
  geo: number | null;
  band: number | null;
}
