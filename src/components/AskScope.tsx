import { useState } from "react";
import type { Meta } from "@/lib/types";
import type { Plan } from "@/lib/askPlan";
import type { Answer } from "@/lib/ask";
import { retrievalMode } from "@/lib/answerWithSearch";
import type { Planner } from "@/lib/assisted";
import { AskError } from "@/lib/askPeriod";
import { adjustQuestion, adjustable } from "@/lib/adjustQuestion";
import { publishedSeries } from "@/lib/roundSeries";
import type { Deal } from "@/lib/types";
import { monthLabel } from "@/lib/query";
import s from "./AskScope.module.css";

const labels = {
  rules: "Atlas Rules",
  assisted: "OpenAI + Atlas",
  fallback: "Atlas Rules · AI Unavailable or Unverified",
  controls: "Your Filters",
};
const help = {
  rules: "Atlas interpreted the question and checked the calculation against the source.",
  assisted:
    "OpenAI interpreted this question. Atlas checked the filters and calculated the answer from source data.",
  fallback:
    "Atlas used an exact local interpretation because the model was unavailable or its plan did not match.",
  controls: "Atlas reran the calculation with your chosen filters.",
};

export function AskScope({
  a,
  meta,
  records,
  apply,
  planner,
  disabled,
}: {
  a: Answer;
  meta: Meta;
  records: Deal[];
  apply?: (next: Plan) => void;
  planner?: Planner;
  disabled: boolean;
}) {
  const { plan } = a;
  const retrieval = retrievalMode(a);
  const [open, edit] = useState(false);
  const [error, warn] = useState("");
  const canEdit = !!apply && adjustable(plan);
  const rank = !plan.people && (plan.kind === "rounds" || plan.kind === "companies");
  const series = open && plan.kind !== "industries" ? publishedSeries(records) : [];
  const years = [...new Set(meta.months.map((m) => m.slice(0, 4)))].reverse();
  function close() {
    edit(false);
    warn("");
  }
  return (
    <div className={s.wrap}>
      <div className={s.bar}>
        <div>
          <strong>{a.scope}</strong>
        </div>
        {canEdit && (
          <button
            type="button"
            className="txt"
            aria-expanded={open}
            disabled={disabled}
            onClick={() => (open ? close() : edit(true))}
          >
            {open ? "Cancel" : "Adjust Filters"}
          </button>
        )}
      </div>
      <div className={s.meta}>
        <span>{a.title}</span>
        <span>{a.coverage}</span>
        {a.preliminary && <b>Preliminary</b>}
        {retrieval !== "exact" ? (
          <span className={s.search}>
            {retrieval === "hybrid" ? "Semantic + Keyword Search" : "Keyword + Concept Search"}
          </span>
        ) : (
          planner && (
            <span className={s.planner} title={help[planner]}>
              {labels[planner]}
            </span>
          )
        )}
      </div>
      {open && canEdit && (
        <form
          className={s.editor}
          aria-label="Answer Filters"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const index = (key: string) => (data.get(key) === "" ? null : Number(data.get(key)));
            try {
              const next = adjustQuestion(meta, plan, {
                stage: index("stage"),
                series: series.length ? String(data.get("series") || "") || null : undefined,
                geo: index("geo"),
                period: String(data.get("period")),
                limit: rank ? (index("limit") ?? undefined) : undefined,
              });
              close();
              apply(next);
            } catch (err) {
              warn(err instanceof AskError ? err.message : "Check these filters.");
            }
          }}
        >
          <label>
            Period
            <select name="period" defaultValue="">
              <option value="">{a.title}</option>
              <option value="ltm">Latest 12 Months</option>
              <option value="ytd">Year to Date</option>
              <option value="all time">All History</option>
              <optgroup label="Calendar Year">
                {years.map((y) => (
                  <option value={y} key={y}>
                    {y === years[0] && !meta.dataEnd.endsWith("-12") ? y + " YTD" : y}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Month">
                {meta.months
                  .slice()
                  .reverse()
                  .map((m) => (
                    <option value={m} key={m}>
                      {monthLabel(m)}
                    </option>
                  ))}
              </optgroup>
            </select>
          </label>
          <label>
            Stage
            <select name="stage" defaultValue={plan.f.stage ?? ""}>
              <option value="">All Stages</option>
              {meta.stages.map((v, i) => (
                <option key={v.id} value={i}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Region
            <select name="geo" defaultValue={plan.f.geo ?? ""}>
              <option value="">All Regions</option>
              {meta.geos.map((v, i) => (
                <option key={v.id} value={i}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          {!!series.length && (
            <label>
              Reported Series
              <select name="series" defaultValue={plan.series ?? ""}>
                <option value="">All Series</option>
                {series.map((label) => (
                  <option key={label}>{label}</option>
                ))}
              </select>
            </label>
          )}
          {rank && (
            <label>
              Ranking
              <select name="limit" defaultValue={plan.selected?.limit ?? ""}>
                {!plan.selected && <option value="">All Matches</option>}
                {Array.from({ length: 25 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    Top {i + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div>
            {plan.selected && <small>Re-ranks all matching {plan.kind}.</small>}
            <button type="submit" className="btn primary" disabled={disabled}>
              {plan.selected ? "Update Ranking" : "Apply Filters"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
