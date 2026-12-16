import { validSeries } from "./roundSeries";

// Untrusted model output. There are no executable expressions, row IDs,
// tool results, prices or dollar fields in the interface.
const operations = [
  "rank_rounds",
  "rank_companies",
  "investors",
  "leads",
  "deal_count",
  "total_capital",
  "median_post",
  "drivers",
  "industries",
  "flags",
  "unsupported",
] as const;
const stages = [
  "seed",
  "pre_seed",
  "angel",
  "pre_seed_angel",
  "early",
  "late",
  "growth",
  "all",
  null,
] as const;
const regions = ["us", "europe", "asia", "rest", "all", null] as const;
export type QuestionIntent = {
  operation: (typeof operations)[number];
  stage: (typeof stages)[number];
  region: (typeof regions)[number];
  series: string | null;
  period: string | null;
  limit: number | null;
};

export const properties = {
  operation: { type: "string", enum: operations },
  stage: { type: ["string", "null"], enum: stages },
  series: {
    type: ["string", "null"],
    description:
      "Exact named financing series, e.g. Series A, Series B or Series A1, else null. Never infer VC stage.",
  },
  region: { type: ["string", "null"], enum: regions },
  period: {
    type: ["string", "null"],
    description:
      "Exact date phrase from input, e.g. 2026, Q1 2025 or last year. No preposition unless since. Null when unspecified.",
  },
  limit: { type: ["integer", "null"], minimum: 1, maximum: 25 },
} satisfies Record<keyof QuestionIntent, object>;

export function isIntent(value: unknown): value is QuestionIntent {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(properties).length !== Object.keys(value).length ||
    !Object.keys(properties).every((k) => Object.hasOwn(value, k))
  )
    return false;
  const { operation, stage, series, region, period, limit } = value as QuestionIntent;
  return (
    operations.includes(operation) &&
    stages.includes(stage) &&
    regions.includes(region) &&
    (series === null || validSeries(series)) &&
    (period === null || (typeof period === "string" && !!period.trim() && period.length <= 80)) &&
    (limit === null || (Number.isInteger(limit) && limit >= 1 && limit <= 25))
  );
}
