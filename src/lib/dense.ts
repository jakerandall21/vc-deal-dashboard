import type { Deal } from "./types";
// Bind query similarity to an isolated copy of the release array per question.
// No global mutable active query, no cross-tab cache or transmission of record text.
const active = new WeakMap<
  Deal[],
  { topic: string; scores: Map<string, number>; ranks?: Map<string, number> }
>();
export function attachScores(
  corpus: Deal[],
  topic: string,
  scores: Map<string, number>,
  ranks?: Map<string, number>,
) {
  active.set(corpus, { topic, scores, ranks });
}
export function denseScore(corpus: Deal[], query: string, d: Deal) {
  const state = active.get(corpus);
  return state?.topic === query ? state.scores.get(d.id) : undefined;
}
export function pairScore(corpus: Deal[], query: string, d: Deal) {
  const state = active.get(corpus);
  return state?.topic === query ? state.ranks?.get(d.id) : undefined;
}
