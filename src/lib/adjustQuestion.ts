import type { Plan } from "./askPlan";
import type { Meta } from "./types";
import { askPeriod, AskError } from "./askPeriod";
import { validSeries } from "./roundSeries";
import { describePlan } from "./queryCatalog";

export type Adjustment = {
  period: string;
  stage: number | null;
  geo: number | null;
  series?: string | null;
  limit?: number;
};
export function adjustable(plan: Plan) {
  return (
    !(plan.people && plan.selected) &&
    !plan.removed &&
    !plan.drop &&
    !plan.age &&
    plan.lens !== "custom" &&
    !plan.f.omit &&
    (!plan.selected || plan.selected.by === plan.kind)
  );
}

// A control change is an explicit new query. A conversational refinement
// instead intersects the original IDs and never fills vacancies from below.
export function adjustQuestion(meta: Meta, plan: Plan, edit: Adjustment): Plan {
  if (!adjustable(plan)) throw new AskError("Start a new question to change a fixed selection.");
  const f = edit.period ? askPeriod(meta, edit.period, plan.f) : { ...plan.f };
  f.stage = edit.stage;
  f.geo = edit.geo;
  if (!describePlan({ ...plan, f }).valid)
    throw new AskError("An industry allows one of stage, region or size. Clear a filter first.");
  const next = { ...plan, f };
  if (edit.series === null) delete next.series;
  else if (edit.series !== undefined) {
    if (!validSeries(edit.series) || plan.kind === "industries")
      throw new AskError("Choose a published series for a record-level question.");
    next.series = edit.series;
  }
  if (edit.limit !== undefined) {
    if (
      plan.people ||
      !["rounds", "companies"].includes(plan.kind) ||
      !Number.isInteger(edit.limit) ||
      edit.limit < 1 ||
      edit.limit > 25
    )
      throw new AskError("Choose between 1 and 25 results.");
    delete next.selected;
    next.requestTop = next.take = edit.limit;
    next.selectionKind = plan.kind === "companies" ? "companies" : "rounds";
  } else if (plan.selected) throw new AskError("Choose a new ranking limit.");
  return next;
}
