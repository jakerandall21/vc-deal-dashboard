import { isDeepStrictEqual } from "node:util";
import { differences, summarize } from "./refresh.mjs";

export { summarize };

// Only derived monthly totals and the most recent ID changes travel with the
// encrypted dataset. Full prior snapshots remain versioned in Git as ciphertext.
export function versions(current, previous, archive) {
  const now = summarize(current);
  if (!previous) return { runs: [now], added: [] };
  const before = summarize(previous);
  if (archive && !isDeepStrictEqual(archive.runs.at(-1), before))
    throw Error("Archive does not match the previous run");
  const changes = differences(previous, current);
  if (before.run === now.run) {
    if (
      !isDeepStrictEqual(previous.meta, current.meta) ||
      !isDeepStrictEqual(previous.cubes, current.cubes) ||
      changes.added.length ||
      changes.revisions.missing ||
      changes.revisions.changed
    )
      throw Error("A changed snapshot requires a new run ID");
    return archive ?? { runs: [now], added: [] };
  }
  if (now.pulled < before.pulled || archive?.runs.some((r) => r.run === now.run))
    throw Error("Out-of-order source run");
  return {
    runs: [...(archive?.runs ?? [before]), now],
    ...changes,
  };
}
