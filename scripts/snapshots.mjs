import { isDeepStrictEqual } from "node:util";
import { differences, summarize } from "./refresh.mjs";

export { summarize };

// The encrypted index holds IDs and field-level events, never old descriptions,
// investor lists, or a second copy of the source workbook.
export function versions(current, previous, archive) {
  const now = summarize(current);
  if (!previous) return { runs: [now], added: [] };
  const before = summarize(previous);
  if (archive && !isDeepStrictEqual(archive.runs.at(-1), before))
    throw Error("Archive does not match the previous run");
  const events = [];
  const changes = differences(previous, current, (id, kind, fields, old, row) => {
    const deltas = {};
    for (const key of ["size", "pre", "post"])
      if (fields.includes(key) && Number.isFinite(old?.[key]) && Number.isFinite(row?.[key]))
        deltas[key] = (Math.round(row[key] * 1e8) - Math.round(old[key] * 1e8)) / 1e8;
    events.push({ id, kind, fields, ...(Object.keys(deltas).length ? { deltas } : {}) });
  });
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
    timeline: [
      ...(archive?.timeline ?? []),
      {
        from: before.run,
        to: now.run,
        preliminaryFrom: current.meta.preliminaryFrom,
        previousPreliminaryFrom: previous.meta.preliminaryFrom,
        events,
      },
    ],
    ...changes,
  };
}
