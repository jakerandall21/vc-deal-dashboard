import type { Plan } from "./askPlan";
import { activeDims, pickCube } from "./query";

// Shared by the planner schema, rule compiler, execution and receipt validation.
// Market operations may narrow to recorded rows. Record operations never expand to a pivot.
export const operations = {
  rank_rounds: { kind: "rounds", wording: "deals", grain: "deal", measure: "size" },
  rank_companies: { kind: "companies", wording: "companies", grain: "deal", measure: "company" },
  investors: { kind: "investors", wording: "investors", grain: "deal", measure: "participations" },
  leads: { kind: "investors", wording: "lead investors", grain: "deal", measure: "leads" },
  deal_count: { kind: "market", wording: "how many deals", grain: "month", measure: "n" },
  total_capital: { kind: "market", wording: "how much capital", grain: "month", measure: "cap" },
  median_post: {
    kind: "pricing",
    wording: "median post money valuation",
    grain: "deal",
    measure: "median post",
  },
  drivers: { kind: "drivers", wording: "what drove funding", grain: "month", measure: "change" },
  industries: { kind: "industries", wording: "which industries", grain: "month", measure: "share" },
  flags: { kind: "flags", wording: "valuation discrepancies", grain: "deal", measure: "flags" },
} as const;
export type Operation = keyof typeof operations;
export function describePlan(p: Plan) {
  const operation: Operation =
    p.kind === "market"
      ? p.f.measure === "n"
        ? "deal_count"
        : "total_capital"
      : p.kind === "investors"
        ? p.leads
          ? "leads"
          : "investors"
        : p.kind === "companies"
          ? "rank_companies"
          : p.kind === "rounds"
            ? "rank_rounds"
            : p.kind === "pricing"
              ? "median_post"
              : p.kind;
  const dims = activeDims(p.f);
  const cube = pickCube(dims);
  const definition = operations[operation];
  const recordOnly = !!(
    definition.grain === "deal" ||
    p.series ||
    p.theme ||
    p.segment ||
    p.topic ||
    p.min ||
    p.age ||
    p.repeat ||
    p.selected ||
    p.requestTop ||
    p.excludeCode
  );
  const evidence =
    p.field ??
    (p.entity
      ? "entity"
      : p.similar
        ? "peer"
        : p.topic && p.topic !== "AI Infrastructure"
          ? "product"
          : recordOnly
            ? "records"
            : "cells");
  const valid =
    !!cube &&
    !((p.f.branch || p.f.leaf) && p.min && (p.f.stage !== null || p.f.geo !== null)) &&
    (p.kind !== "industries" || !recordOnly);
  return { operation, measure: definition.measure, recordOnly, evidence, cube, valid };
}
export function validResearchFilters(p: Plan) {
  return (
    (p.ratio === undefined ||
      (p.kind === "market" &&
        ((p.ratio === "global" && p.f.measure === "cap") ||
          (p.ratio === "ranking" && p.selected?.by === "rounds" && p.f.measure === "n")))) &&
    (p.entityRole === undefined || (!!p.entity && ["issuer", "investor"].includes(p.entityRole))) &&
    (p.field === undefined ||
      (["customer", "use"].includes(p.field) && !!p.topic.trim() && !p.similar && !p.entity)) &&
    (p.excludeCode === undefined ||
      (typeof p.excludeCode === "string" &&
        p.excludeCode.length <= 120 &&
        /^[\p{L}\d &/,().'+-]+$/u.test(p.excludeCode))) &&
    (p.investorView === undefined ||
      (p.kind === "investors" && ["repeat", "comparison", "companies"].includes(p.investorView)))
  );
}
