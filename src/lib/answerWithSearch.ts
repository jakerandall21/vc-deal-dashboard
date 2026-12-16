import { describePlan } from "./queryCatalog";
import { answer, answerFromPlan, type Answer } from "./ask";
import { auditAnswer } from "./askEvidence";
import { interpret, type Plan } from "./askPlan";
import { AskError } from "./askPeriod";
import { source, type Gaps } from "./intelligence";
import { entityName } from "./askSearch";
import { attachScores } from "./dense";
import type { Data } from "./ledger";

export type Retrieval = "exact" | "hybrid" | "local";
const modes = new WeakMap<Answer, Retrieval>();
export function retrievalMode(a: Answer) {
  return modes.get(a) ?? "exact";
}

export async function executePlan(data: Data, gaps: Gaps, plan: Plan, expected?: Retrieval) {
  const original = source(data),
    rows = original.deals;
  if (!rows) throw new AskError("Waiting for verified records.");
  let mode: Retrieval = "exact";
  if (describePlan(plan).evidence === "product") {
    mode = "local";
    if (expected !== "local" && data.meta.runId !== "SYNTHETIC") {
      try {
        const res = await fetch("/api/semantic", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          redirect: "error",
          body: JSON.stringify({ release: data.meta.runId, topic: plan.topic }),
          signal: AbortSignal.timeout(4500),
        });
        if (!res.ok) throw Error();
        const { release, ids, scores, ranks } = await res.json();
        if (
          release !== data.meta.runId ||
          !Array.isArray(ids) ||
          !Array.isArray(scores) ||
          scores.length !== rows.length ||
          ids.length !== rows.length ||
          rows.some((r, i) => r.id !== ids[i] || !Number.isFinite(scores[i]) || Math.abs(scores[i]) > 1)
        )
          throw Error();
        if (
          ranks !== undefined &&
          (!Array.isArray(ranks) ||
            ranks.length !== rows.length ||
            ranks.some((x) => x !== null && (!Number.isFinite(x) || x < 0 || x > 1)))
        )
          throw Error();
        original.deals = rows.slice();
        attachScores(
          original.deals,
          plan.topic,
          new Map(rows.map((d, i) => [d.id, scores[i]])),
          ranks
            ? new Map(rows.flatMap((d, i) => (ranks[i] === null ? [] : [[d.id, ranks[i]] as const])))
            : undefined,
        );
        mode = "hybrid";
      } catch {
        if (expected === "hybrid")
          throw new AskError("The saved search index is unavailable. No broader result was substituted.");
      }
    }
  }
  if (expected && mode !== expected) throw new AskError("This search version is unavailable.");
  const result = answerFromPlan(original, gaps, plan);
  const proof = auditAnswer(original, result);
  if (!proof.valid) throw new AskError(proof.reason);
  modes.set(result, mode);
  return result;
}
export async function answerWithSearch(...args: Parameters<typeof answer>) {
  const [data, gaps, base, question, history] = args;
  const rows = source(data).deals;
  if (!rows) throw new AskError(data.rowError ?? "Records are still loading. Try again in a moment.");
  return executePlan(
    data,
    gaps,
    interpret(data.meta, question, base, history, (q) => entityName(rows, q)),
  );
}
