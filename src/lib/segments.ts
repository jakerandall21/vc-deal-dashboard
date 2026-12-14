import type { Dataset } from "./dataset";
import { resolve, type Resolution } from "./resolve";
import type { Scope } from "./scope";
import { DEFAULT_EXCLUDE, type GlobalState } from "./urlState";

/**
 * The AI split of a scope: groups "ai", "other" (both $100M+ rows) and "under-floor"
 * (pivot total minus all rows, per month). The three sum to the pivot total in every
 * month (to floating-point precision). A month where the residual is below -0.05 $M or
 * -0.5 deals produces a "negative-residual" warning; values are never clamped. At a leaf
 * this is the leaf's children; at All VC and branches it is the optional "AI split" lens.
 * When the filters rule out the scope's pivot, only "ai" and "other" are returned (rows
 * source) with a note.
 */
export function segmentSplit(ds: Dataset, scope: Scope, state: GlobalState): Resolution {
  return resolve(ds, { scope, state, by: "segments" });
}

/** Segment split for a leaf id; same as segmentSplit(ds, { kind: "leaf", leaf }, state). */
export function leafSegments(ds: Dataset, leaf: string, state: GlobalState): Resolution {
  return segmentSplit(ds, { kind: "leaf", leaf }, state);
}

/** State with the "excluding the N largest deals" lens on (N defaults to 10) or off. */
export function withExclude(state: GlobalState, on: boolean, n: number = DEFAULT_EXCLUDE): GlobalState {
  return { ...state, exclude: on ? Math.max(1, Math.floor(n)) : null };
}
