import type { Answer } from "./ask";
import type { Plan } from "./askPlan";
import type { Data } from "./ledger";
import type { Gaps } from "./intelligence";
import type { Planner } from "./assisted";
import { AskError } from "./askPeriod";
import { executePlan } from "./answerWithSearch";
import { MissingEvidence, researchQuestion } from "./researchQuestion";

export type Turn = {
  question: string;
  result?: Answer;
  supported?: string;
  error?: string;
  planner?: Planner;
};
export const latestAnswer = (history: Turn[]) =>
  history
    .slice()
    .reverse()
    .find((t) => t.result)?.result;

// Both interfaces call this boundary. Only an Atlas filter form can pass a Plan.
// A failed turn leaves the last verified selection in force.
export async function runTurn(
  data: Data,
  gaps: Gaps,
  base: Plan,
  history: Turn[],
  question: string,
  assisted: boolean,
  adjustment?: Plan,
): Promise<Turn[]> {
  try {
    if (adjustment)
      return [{ question, planner: "controls", result: await executePlan(data, gaps, adjustment) }];
    return await researchQuestion(data, gaps, base, question, latestAnswer(history)?.plan, assisted);
  } catch (error) {
    return [
      {
        question,
        ...(error instanceof MissingEvidence && error.supported ? { supported: error.supported } : {}),
        error:
          error instanceof AskError
            ? error.message
            : "I couldn’t verify this answer. Try a simpler selection or check Methods.",
      },
    ];
  }
}
